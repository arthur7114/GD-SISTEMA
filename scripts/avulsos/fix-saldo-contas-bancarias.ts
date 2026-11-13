/**
 * Acerta o saldo das contas bancárias que ficaram divergentes das exclusões forçadas.
 *
 * As exclusões forçadas de conta a pagar e de pedido de compra apagavam os lançamentos
 * sem devolver o efeito ao saldo (corrigido em 35ea8ac). O saldo ficou menor que a soma
 * dos lançamentos, e a conferência diária nunca fecha contra o extrato.
 *
 * O livro-razão é a verdade: o saldo passa a ser saldo_inicial + soma dos lançamentos.
 * Não cria lançamento de acerto — isso mudaria o razão junto e a divergência voltaria.
 *
 * Só leia e confira:   npx tsx scripts/fix-saldo-contas-bancarias.ts
 * Aplique de verdade:  npx tsx scripts/fix-saldo-contas-bancarias.ts --apply
 * Pelo túnel SSH:      npx tsx scripts/fix-saldo-contas-bancarias.ts --tunnel
 *
 * Rode depois do deploy de 35ea8ac, senão a divergência volta a crescer.
 */
import { PrismaClient } from "@prisma/client"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { execFileSync } from "node:child_process"

const apply = process.argv.includes("--apply")
const tunnel = process.argv.includes("--tunnel")

/**
 * Em produção a DATABASE_URL vem do ambiente. Rodando local pelo tsx ela não vem:
 * o Next carrega o .env sozinho, o tsx não — e em worktree o .env fica só no
 * checkout principal. Procura nos dois lugares antes de desistir.
 */
function resolveDatabaseUrl() {
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL

    const candidatos = [process.cwd()]
    try {
        const gitCommonDir = execFileSync("git", ["rev-parse", "--git-common-dir"], {
            encoding: "utf8",
        }).trim()
        candidatos.push(dirname(gitCommonDir))
    } catch {
        // fora de um repositório git: segue só com o cwd
    }

    for (const base of candidatos) {
        const envPath = join(base, ".env")
        if (!existsSync(envPath)) continue
        const match = readFileSync(envPath, "utf8").match(/^DATABASE_URL\s*=\s*"?([^"\n]+?)"?\s*$/m)
        if (match) return match[1]
    }

    throw new Error(
        "DATABASE_URL não encontrada. Defina no ambiente ou deixe um .env na raiz do repositório.",
    )
}

/** Aponta para o túnel SSH local (ver docs/operacao/acesso-banco-gd-via-ssh.md). */
function comTunel(databaseUrl: string) {
    const url = new URL(databaseUrl)
    url.hostname = "127.0.0.1"
    url.port = "15432"
    return url.toString()
}

const databaseUrl = resolveDatabaseUrl()
process.env.DATABASE_URL = tunnel ? comTunel(databaseUrl) : databaseUrl

const prisma = new PrismaClient()

type Linha = {
    id: number
    nome: string
    saldo_atual: number
    calculado: number
    divergencia: number
}

function brl(value: number) {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

async function main() {
    const linhas = await prisma.$queryRaw<Linha[]>`
        select cb.id,
               cb.nome,
               cb.saldo_atual::float8 as saldo_atual,
               (cb.saldo_inicial + coalesce((
                   select sum(case when l.tipo = 'Despesa' then -l.valor else l.valor end)
                   from lancamentos l where l.conta_bancaria_id = cb.id
               ), 0))::float8 as calculado,
               ((cb.saldo_inicial + coalesce((
                   select sum(case when l.tipo = 'Despesa' then -l.valor else l.valor end)
                   from lancamentos l where l.conta_bancaria_id = cb.id
               ), 0)) - cb.saldo_atual)::float8 as divergencia
        from contas_bancarias cb
        order by cb.id
    `

    console.log(apply ? "APLICANDO\n" : "SIMULAÇÃO — nada será gravado (use --apply)\n")
    for (const linha of linhas) {
        const marca = Math.abs(linha.divergencia) < 0.005 ? "ok" : "DIVERGE"
        console.log(
            `${linha.nome.padEnd(16)} sistema ${brl(linha.saldo_atual).padStart(14)}` +
            `  razão ${brl(linha.calculado).padStart(14)}` +
            `  ${marca} ${marca === "ok" ? "" : brl(linha.divergencia)}`,
        )
    }

    const aCorrigir = linhas.filter((linha) => Math.abs(linha.divergencia) >= 0.005)
    if (aCorrigir.length === 0) {
        console.log("\nNada a corrigir.")
        return
    }

    const total = aCorrigir.reduce((acc, linha) => acc + linha.divergencia, 0)
    console.log(`\n${aCorrigir.length} conta(s) a corrigir, ${brl(total)} no total.`)

    if (!apply) {
        console.log("Rode de novo com --apply para gravar.")
        return
    }

    await prisma.$transaction(async (tx) => {
        for (const linha of aCorrigir) {
            await tx.contasBancaria.update({
                where: { id: linha.id },
                data: { saldo_atual: linha.calculado },
            })
            await tx.auditLog.create({
                data: {
                    action: "CONTA_BANCARIA_SALDO_AJUSTADO",
                    entity: "conta_bancaria",
                    entity_id: linha.id,
                    detail: {
                        motivo: "Divergência das exclusões forçadas que não devolviam o valor ao saldo",
                        saldo_anterior: linha.saldo_atual,
                        saldo_novo: linha.calculado,
                        diferenca: linha.divergencia,
                    },
                },
            })
        }
    })

    console.log("Saldos corrigidos e registrados no AuditLog.")
}

main()
    .catch((error) => {
        console.error(error?.message ?? error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
