/**
 * Desfaz os dois acertos aplicados em 12/09/2026.
 *
 * 1. Saldo das contas bancárias: volta ao valor anterior lido do próprio AuditLog
 *    (CONTA_BANCARIA_SALDO_AJUSTADO). Reversão exata.
 * 2. Resíduo do R$ 1,00: devolve pagamento_quitacao = 1 na obra. A conta a receber
 *    #253 foi apagada e NÃO é recriada aqui — ela volta pelo syncObraReceivables na
 *    próxima gravação da obra, com id novo.
 *
 * Só leia e confira:   npx tsx scripts/revert-acertos-12-09.ts [--tunnel]
 * Reverta de verdade:  npx tsx scripts/revert-acertos-12-09.ts --apply [--tunnel]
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

type AjusteSaldo = { entity_id: number; saldo_anterior: number; saldo_novo: number; nome: string; saldo_hoje: number }
type ResiduoRemovido = { entity_id: number; obra_id: number; quitacao_anterior: number; quitacao_hoje: number }

async function main() {
    const saldos = await prisma.$queryRaw<AjusteSaldo[]>`
        select a.entity_id,
               (a.detail->>'saldo_anterior')::float8 as saldo_anterior,
               (a.detail->>'saldo_novo')::float8 as saldo_novo,
               cb.nome,
               cb.saldo_atual::float8 as saldo_hoje
        from audit_log a
        join contas_bancarias cb on cb.id = a.entity_id
        where a.action = 'CONTA_BANCARIA_SALDO_AJUSTADO'
        order by a.id
    `

    const residuos = await prisma.$queryRaw<ResiduoRemovido[]>`
        select a.entity_id,
               (a.detail->>'obra_id')::int as obra_id,
               (a.detail->>'quitacao_anterior')::float8 as quitacao_anterior,
               o.pagamento_quitacao::float8 as quitacao_hoje
        from audit_log a
        join obras o on o.id = (a.detail->>'obra_id')::int
        where a.action = 'CONTA_RECEBER_QUITACAO_RESIDUAL_REMOVIDA'
        order by a.id
    `

    console.log(apply ? "REVERTENDO\n" : "SIMULAÇÃO — nada será gravado (use --apply)\n")

    for (const s of saldos) {
        const mexido = Math.abs(s.saldo_hoje - s.saldo_novo) < 0.005
        console.log(
            `${s.nome.padEnd(16)} hoje R$ ${s.saldo_hoje}  ->  volta para R$ ${s.saldo_anterior}` +
            (mexido ? "" : "   ATENÇÃO: saldo mudou depois do acerto, reverter vai sobrescrever"),
        )
    }
    for (const r of residuos) {
        console.log(
            `obra ${r.obra_id}  quitação hoje R$ ${r.quitacao_hoje}  ->  volta para R$ ${r.quitacao_anterior}` +
            `   (conta a receber #${r.entity_id} não é recriada; volta pelo sync, com id novo)`,
        )
    }

    if (!apply) {
        console.log("\nRode de novo com --apply para reverter.")
        return
    }

    await prisma.$transaction(async (tx) => {
        for (const s of saldos) {
            await tx.contasBancaria.update({ where: { id: s.entity_id }, data: { saldo_atual: s.saldo_anterior } })
            await tx.auditLog.create({
                data: {
                    action: "CONTA_BANCARIA_SALDO_REVERTIDO",
                    entity: "conta_bancaria",
                    entity_id: s.entity_id,
                    detail: { revertido_de: s.saldo_hoje, revertido_para: s.saldo_anterior },
                },
            })
        }
        for (const r of residuos) {
            await tx.obras.update({ where: { id: r.obra_id }, data: { pagamento_quitacao: r.quitacao_anterior } })
            await tx.auditLog.create({
                data: {
                    action: "OBRA_QUITACAO_RESIDUAL_REVERTIDA",
                    entity: "obras",
                    entity_id: r.obra_id,
                    detail: { quitacao_restaurada: r.quitacao_anterior, conta_receber_original: r.entity_id },
                },
            })
        }
    })

    console.log("\nRevertido e registrado no AuditLog.")
}

main()
    .catch((error) => {
        console.error(error?.message ?? error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
