/**
 * Remove o resíduo da gambiarra do R$ 1,00 de quitação.
 *
 * Enquanto a tela exigia quitação > 0 (corrigido em 3d16a40), o comercial lançava
 * R$ 1,00 para conseguir salvar obras pagas 100% na entrada. Cada uma gerava uma
 * conta a receber de R$ 1,00 que nunca fecha.
 *
 * Corrige nas duas pontas, nesta ordem: zera a quitação na obra (a origem) e só
 * então apaga a conta a receber. Apagar só a conta não resolve — o próximo
 * syncObraReceivables recria na primeira edição da obra.
 *
 * Nunca toca em conta com recebimento registrado ou lançamento vinculado: aí não é
 * lixo, é conciliação, e a decisão é da Renata. Essas saem listadas à parte.
 *
 * Só leia e confira:   npx tsx scripts/fix-quitacao-um-real.ts [--tunnel]
 * Aplique de verdade:  npx tsx scripts/fix-quitacao-um-real.ts --apply [--tunnel]
 */
import { PrismaClient } from "@prisma/client"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { execFileSync } from "node:child_process"

const apply = process.argv.includes("--apply")
const tunnel = process.argv.includes("--tunnel")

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
    throw new Error("DATABASE_URL não encontrada. Defina no ambiente ou deixe um .env na raiz do repositório.")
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

type Candidata = {
    conta_id: number
    obra_id: number
    titulo: string
    valor_obra: number
    entrada: number
    quitacao: number
    recebido: number
    lancamentos: number
}

async function main() {
    const candidatas = await prisma.$queryRaw<Candidata[]>`
        select cr.id as conta_id,
               o.id as obra_id,
               o.titulo,
               o.valor_obra::float8 as valor_obra,
               o.pagamento_entrada::float8 as entrada,
               o.pagamento_quitacao::float8 as quitacao,
               cr.valor_recebido::float8 as recebido,
               (select count(*)::int from lancamentos l where l.conta_receber_id = cr.id) as lancamentos
        from contas_receber cr
        join obras o on o.id = cr.obra_id
        where cr.auto_gerado
          and cr.origem_obra_tipo = 'QUITACAO'
          and cr.valor_total <= 1
          and o.pagamento_entrada >= o.valor_obra - 1
        order by cr.id
    `

    if (candidatas.length === 0) {
        console.log("Nenhum resíduo de R$ 1,00 encontrado.")
        return
    }

    const intocaveis = candidatas.filter((c) => c.recebido > 0 || c.lancamentos > 0)
    const limpaveis = candidatas.filter((c) => c.recebido === 0 && c.lancamentos === 0)

    console.log(apply ? "APLICANDO\n" : "SIMULAÇÃO — nada será gravado (use --apply)\n")
    for (const c of limpaveis) {
        console.log(
            `conta ${c.conta_id}  obra ${c.obra_id}  ${c.titulo}\n` +
            `   obra R$ ${c.valor_obra}  entrada R$ ${c.entrada}  quitação R$ ${c.quitacao}  -> zera e remove`,
        )
    }
    for (const c of intocaveis) {
        console.log(
            `conta ${c.conta_id}  obra ${c.obra_id}  ${c.titulo}\n` +
            `   tem recebimento (R$ ${c.recebido}) ou ${c.lancamentos} lançamento(s) — NÃO tocada, confira na mão`,
        )
    }

    if (limpaveis.length === 0) {
        console.log("\nNada seguro para limpar.")
        return
    }
    console.log(`\n${limpaveis.length} a limpar, ${intocaveis.length} para conferência manual.`)

    if (!apply) {
        console.log("Rode de novo com --apply para gravar.")
        return
    }

    await prisma.$transaction(async (tx) => {
        for (const c of limpaveis) {
            // A origem primeiro: senão o próximo sync recria a conta.
            await tx.obras.update({
                where: { id: c.obra_id },
                // status_pagamento_quitacao não é anulável e não muda nada aqui: o sync de
                // contas a receber só olha para quitação > 0.
                data: { pagamento_quitacao: 0, forma_pagamento_quitacao: null },
            })
            await tx.contaReceber.delete({ where: { id: c.conta_id } })
            await tx.auditLog.create({
                data: {
                    action: "CONTA_RECEBER_QUITACAO_RESIDUAL_REMOVIDA",
                    entity: "conta_receber",
                    entity_id: c.conta_id,
                    detail: {
                        motivo: "Resíduo do R$ 1,00 de quitação em obra paga 100% na entrada",
                        obra_id: c.obra_id,
                        valor_obra: c.valor_obra,
                        entrada: c.entrada,
                        quitacao_anterior: c.quitacao,
                    },
                },
            })
        }
    })

    console.log("Resíduos removidos e registrados no AuditLog.")
}

main()
    .catch((error) => {
        console.error(error?.message ?? error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
