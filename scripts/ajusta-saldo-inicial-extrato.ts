/**
 * Alinha o saldo das contas bancárias ao extrato, ajustando o SALDO INICIAL.
 *
 * O razão perdeu lançamentos antigos (exclusões forçadas que não gravavam auditoria,
 * corrigido em 35ea8ac), então `saldo_inicial + receitas - despesas` dá mais que o
 * extrato. Mexer direto no saldo_atual não resolve: rebuildBankCurrentBalances
 * recalcula pela fórmula e apaga o acerto na primeira edição de saldo inicial.
 *
 * Ajustando o saldo inicial, a fórmula passa a cair no valor do extrato — e o acerto
 * sobrevive ao rebuild. O valor negativo representa as despesas anteriores que
 * sumiram do razão.
 *
 * Só leia e confira:   npx tsx scripts/ajusta-saldo-inicial-extrato.ts [--tunnel]
 * Aplique de verdade:  npx tsx scripts/ajusta-saldo-inicial-extrato.ts --apply [--tunnel]
 */
import { PrismaClient } from "@prisma/client"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { execFileSync } from "node:child_process"

const apply = process.argv.includes("--apply")
const tunnel = process.argv.includes("--tunnel")

/** Saldos conferidos por Arthur em 12/09/2026 contra os extratos. */
const EXTRATO: Record<number, { nome: string; saldo: number }> = {
    1: { nome: "Itaú — Grand Design Reformas (ag 1513 / cc 0099470-5)", saldo: 1186.96 },
    2: { nome: "Bradesco — Leiva Renata (ag 5386 / cc 14853-9)", saldo: 4575.90 },
    3: { nome: "caixinha", saldo: 6188.42 },
}

function resolveDatabaseUrl() {
    if (process.env.DATABASE_URL) return process.env.DATABASE_URL
    const candidatos = [process.cwd()]
    try {
        candidatos.push(dirname(execFileSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" }).trim()))
    } catch {
        // fora de um repositório git: segue só com o cwd
    }
    for (const base of candidatos) {
        const envPath = join(base, ".env")
        if (!existsSync(envPath)) continue
        const match = readFileSync(envPath, "utf8").match(/^DATABASE_URL\s*=\s*"?([^"\n]+?)"?\s*$/m)
        if (match) return match[1]
    }
    throw new Error("DATABASE_URL não encontrada.")
}

const databaseUrl = resolveDatabaseUrl()
if (tunnel) {
    const url = new URL(databaseUrl)
    url.hostname = "127.0.0.1"
    url.port = "15432"
    process.env.DATABASE_URL = url.toString()
} else {
    process.env.DATABASE_URL = databaseUrl
}

const prisma = new PrismaClient()

type Conta = { id: number; nome: string; inicial: number; atual: number; mov: number }

function brl(v: number) {
    return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

async function main() {
    const contas = await prisma.$queryRaw<Conta[]>`
        select cb.id, cb.nome,
               cb.saldo_inicial::float8 as inicial,
               cb.saldo_atual::float8 as atual,
               coalesce((select sum(case when l.tipo = 'Despesa' then -l.valor else l.valor end)
                         from lancamentos l where l.conta_bancaria_id = cb.id), 0)::float8 as mov
        from contas_bancarias cb
        order by cb.id
    `

    console.log(apply ? "APLICANDO\n" : "SIMULAÇÃO — nada será gravado (use --apply)\n")

    const mudancas: Array<{ conta: Conta; novoInicial: number; alvo: number }> = []
    for (const conta of contas) {
        const alvo = EXTRATO[conta.id]
        if (!alvo) {
            console.log(`${conta.nome}: sem saldo de extrato informado, ignorada.`)
            continue
        }
        const novoInicial = Number((alvo.saldo - conta.mov).toFixed(2))
        const jaOk = Math.abs(novoInicial - conta.inicial) < 0.005 && Math.abs(conta.atual - alvo.saldo) < 0.005

        console.log(`${alvo.nome}`)
        console.log(
            `   movimento ${brl(conta.mov)}   extrato ${brl(alvo.saldo)}   ` +
            `saldo inicial ${brl(conta.inicial)} -> ${brl(novoInicial)}   ` +
            `saldo atual ${brl(conta.atual)} -> ${brl(alvo.saldo)}` + (jaOk ? "   (já ok)" : ""),
        )
        if (!jaOk) mudancas.push({ conta, novoInicial, alvo: alvo.saldo })
    }

    if (mudancas.length === 0) {
        console.log("\nNada a ajustar.")
        return
    }
    if (!apply) {
        console.log(`\n${mudancas.length} conta(s) a ajustar. Rode de novo com --apply para gravar.`)
        return
    }

    await prisma.$transaction(async (tx) => {
        for (const m of mudancas) {
            await tx.contasBancaria.update({
                where: { id: m.conta.id },
                // saldo_atual explícito para não depender de um rebuild posterior;
                // o saldo_inicial garante que um rebuild chegue no mesmo número.
                data: { saldo_inicial: m.novoInicial, saldo_atual: m.alvo },
            })
            await tx.auditLog.create({
                data: {
                    action: "CONTA_BANCARIA_ALINHADA_AO_EXTRATO",
                    entity: "conta_bancaria",
                    entity_id: m.conta.id,
                    detail: {
                        motivo: "Razão perdeu lançamentos anteriores a agosto/2026; saldo alinhado ao extrato",
                        saldo_inicial_anterior: m.conta.inicial,
                        saldo_inicial_novo: m.novoInicial,
                        saldo_atual_anterior: m.conta.atual,
                        saldo_atual_novo: m.alvo,
                        movimento_do_razao: m.conta.mov,
                    },
                },
            })
        }
    })

    console.log("\nAjustado e registrado no AuditLog.")
}

main()
    .catch((error) => {
        console.error(error?.message ?? error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
