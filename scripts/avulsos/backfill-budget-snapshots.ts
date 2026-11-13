/**
 * Põe os dados existentes no modelo novo do previsto.
 * Nenhum campo nasce manual: na história só houve um ajuste à mão (obra 107,
 * 27/08/2026), já apagado pelos salvamentos seguintes.
 *
 * 1. cria o previsto das obras que ainda não têm (sem mexer em contas);
 * 2. ressincroniza as contas a pagar só das obras pedidas em --contas.
 *
 * Simula por padrão. Grava só com --aplicar.
 *   DATABASE_URL=... RESEND_API_KEY= npx tsx scripts/avulsos/backfill-budget-snapshots.ts --contas=139 [--aplicar]
 */
import { prisma, withAuditUser } from "@/lib/prisma"
import { syncObraPayables } from "@/actions/financeiro/payables/sync-obra-payables"
import { ensureBudgetSnapshot } from "@/services/budget-snapshot-baseline"

const ARTHUR = 3
const aplicar = process.argv.includes("--aplicar")
const contas = (process.argv.find((a) => a.startsWith("--contas="))?.split("=")[1] ?? "")
    .split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0)

async function main() {
    console.log(aplicar ? "MODO: aplicar" : "MODO: simulação (nada é gravado)")

    // 1. Obras sem previsto
    const semPrevisto = (await prisma.obras.findMany({
        where: { budget_snapshot: null },
        select: { id: true },
        orderBy: { id: "asc" },
    })).map((o) => o.id)
    console.log(`\n1. Obras sem previsto: ${semPrevisto.length} [${semPrevisto.join(", ")}]`)
    if (aplicar) for (const id of semPrevisto) await ensureBudgetSnapshot(prisma, id)

    // 2. Contas a pagar das obras pedidas
    console.log(`\n2. Ressincronizar contas a pagar: [${contas.join(", ") || "nenhuma"}]`)
    for (const id of contas) {
        const antes = await prisma.contaPagar.findMany({
            where: { obra_id: id, auto_gerado: true },
            select: { origem_obra_tipo: true, valor_total: true, status: true },
            orderBy: { id: "asc" },
        })
        console.log(`   obra ${id} antes: ${antes.map((c) => `${c.origem_obra_tipo} ${c.valor_total} ${c.status}`).join(" · ")}`)
        if (!aplicar) continue
        await prisma.$transaction((tx) => syncObraPayables(tx, id, ARTHUR), { maxWait: 20000, timeout: 120000 })
        const depois = await prisma.contaPagar.findMany({
            where: { obra_id: id, auto_gerado: true },
            select: { origem_obra_tipo: true, valor_total: true, status: true },
            orderBy: { id: "asc" },
        })
        console.log(`   obra ${id} depois: ${depois.map((c) => `${c.origem_obra_tipo} ${c.valor_total} ${c.status}`).join(" · ")}`)
    }
}

withAuditUser(ARTHUR, main)
    .catch((err) => {
        console.error(err)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
