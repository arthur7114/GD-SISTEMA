import { prisma } from "@/lib/prisma"
import { PedidoCategoria, Prisma } from "@prisma/client"
import { syncObraPayables } from "@/actions/financeiro/payables/sync-obra-payables"
import { notifyContaPagarCriadaById } from "@/lib/email/notifications"
import {
    asDecimal,
    BUDGET_FIELDS,
    calculateBaselineData,
    ensureBudgetSnapshot,
    lockObra,
    OBRA_MIRROR_FIELDS,
    type BudgetField,
    type BudgetSnapshotClient,
    type Decimalish,
} from "@/services/budget-snapshot-baseline"

export { cardFeeForPayment } from "@/services/budget-snapshot-baseline"

/**
 * Previsto (snapshot de orçamento) da obra.
 *
 * Ciclo de vida:
 * - nasce junto com a obra, na mesma transação (via `syncObraPayables`);
 * - salvar a obra recalcula pelo orçamento só os campos que ninguém ajustou à mão;
 * - ajustar à mão marca o campo em `campos_manuais` e ressincroniza as contas a pagar;
 * - "recalcular pelo orçamento" sobrescreve tudo e limpa os campos manuais.
 * Abrir a tela só lê; se a obra ainda não tiver previsto, ele é criado sem disputa.
 */

/** Transação interativa que mexe no previsto e nas contas: o túnel/produção é lento. */
const TX_OPTIONS = { maxWait: 20000, timeout: 60000 }

export type BudgetSnapshotUpdateInput = Partial<Record<BudgetField, Decimalish>>

function normalizeSnapshotInput(input: BudgetSnapshotUpdateInput) {
    const data: Partial<Record<BudgetField, Prisma.Decimal>> = {}
    for (const field of BUDGET_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(input, field)) {
            data[field] = asDecimal(input[field])
        }
    }
    return data
}

async function notifyCreated(ids: number[]) {
    for (const id of ids) await notifyContaPagarCriadaById(id)
}

export const BudgetSnapshotService = {
    async hasSnapshot(obraId: number) {
        const count = await prisma.obra_budget_snapshot.count({ where: { obra_id: obraId } })
        return count > 0
    },

    /**
     * Devolve o previsto gravado. Não recalcula nem corrige nada na leitura:
     * um zero gravado é um zero de verdade (pode ter sido ajustado à mão).
     */
    async getOrGenerateBaseline(obraId: number) {
        return ensureBudgetSnapshot(prisma, obraId)
    },

    /**
     * "Recalcular pelo orçamento": sobrescreve todos os campos, inclusive os
     * ajustados à mão, e ressincroniza as contas a pagar da obra.
     */
    async regenerateBaseline(obraId: number, userId?: number) {
        const { snapshot, createdPayableIds } = await prisma.$transaction(async (tx) => {
            await lockObra(tx, obraId)
            const data = await calculateBaselineData(obraId, tx)

            const snapshot = await tx.obra_budget_snapshot.upsert({
                where: { obra_id: obraId },
                create: { obra_id: obraId, ...data },
                update: { ...data, campos_manuais: [] },
            })

            if (userId) {
                await tx.auditLog.create({
                    data: {
                        action: "BUDGET_SNAPSHOT_RECALCULATED",
                        entity: "obra_budget_snapshot",
                        entity_id: snapshot.id,
                        user_id: userId,
                        detail: { obra_id: obraId, new_values: data },
                    },
                })
            }

            const createdPayableIds = await syncObraPayables(tx, obraId, userId)
            return { snapshot, createdPayableIds }
        }, TX_OPTIONS)

        await notifyCreated(createdPayableIds)
        return snapshot
    },

    /**
     * Recalcula pelo orçamento o que não foi ajustado à mão. Roda dentro da
     * transação de quem salvou a obra; quem chama ressincroniza as contas.
     */
    async syncDerivedValues(obraId: number, userId?: number, client: BudgetSnapshotClient = prisma) {
        const current = await ensureBudgetSnapshot(client, obraId)
        const baseline = await calculateBaselineData(obraId, client)
        const manuais = new Set(current.campos_manuais)

        const data: Partial<Record<BudgetField, Prisma.Decimal>> = {}
        for (const field of BUDGET_FIELDS) {
            if (!manuais.has(field)) data[field] = baseline[field]
        }

        const snapshot = await client.obra_budget_snapshot.update({
            where: { obra_id: obraId },
            data,
        })

        if (userId) {
            await client.auditLog.create({
                data: {
                    action: "BUDGET_SNAPSHOT_SYNCED",
                    entity: "obra_budget_snapshot",
                    entity_id: snapshot.id,
                    user_id: userId,
                    detail: { obra_id: obraId, synced_values: data, campos_manuais: [...manuais] },
                },
            })
        }

        return snapshot
    },

    /**
     * Ajuste manual do previsto. Só o que mudou de fato vira manual (a tela manda
     * todos os campos de uma vez). Receita e mão de obra gravam na obra.
     */
    async updateManualValues(obraId: number, input: BudgetSnapshotUpdateInput, userId?: number) {
        const incoming = normalizeSnapshotInput(input)

        const { snapshot, createdPayableIds } = await prisma.$transaction(async (tx) => {
            await lockObra(tx, obraId)
            const current = await ensureBudgetSnapshot(tx, obraId)

            const changed: Partial<Record<BudgetField, Prisma.Decimal>> = {}
            for (const field of BUDGET_FIELDS) {
                const value = incoming[field]
                if (value != null && !asDecimal(current[field]).eq(value)) changed[field] = value
            }

            const obraData: Prisma.obrasUpdateInput = {}
            if (changed.receita_orcada != null) obraData.valor_obra = changed.receita_orcada
            if (changed.mao_de_obra_orcada != null) obraData.valor_mao_de_obra = changed.mao_de_obra_orcada
            if (Object.keys(obraData).length > 0) {
                await tx.obras.update({ where: { id: obraId }, data: obraData })
            }

            const manuais = new Set(current.campos_manuais)
            for (const field of Object.keys(changed) as BudgetField[]) {
                if (!OBRA_MIRROR_FIELDS.includes(field)) manuais.add(field)
            }

            const snapshot = await tx.obra_budget_snapshot.update({
                where: { obra_id: obraId },
                data: { ...changed, campos_manuais: [...manuais] },
            })

            if (userId && Object.keys(changed).length > 0) {
                await tx.auditLog.create({
                    data: {
                        action: "BUDGET_SNAPSHOT_UPDATED",
                        entity: "obra_budget_snapshot",
                        entity_id: snapshot.id,
                        user_id: userId,
                        detail: { obra_id: obraId, updated_values: changed },
                    },
                })
            }

            // Comissão e mão de obra viram contas a pagar: o ajuste tem que chegar nelas.
            const createdPayableIds = await syncObraPayables(tx, obraId, userId)
            return { snapshot, createdPayableIds }
        }, TX_OPTIONS)

        await notifyCreated(createdPayableIds)
        return snapshot
    },

    calculateBaselineData,

    /**
     * Calculates "Extras" (Unplanned Purchases) dynamically.
     * Logic: Pedidos where nao_previsto = TRUE.
     */
    async getExtras(obraId: number) {
        const pedidosExtras = await prisma.pedido_compra.findMany({
            where: {
                obra_id: obraId,
                nao_previsto: true,
                status: { notIn: ["RASCUNHO", "CANCELADO"] },
            },
            select: {
                categoria: true,
                frete: true,
                valor_fechado: true,
                itens: { select: { total: true } },
            },
        })

        const sumByCategory = (cat: PedidoCategoria) =>
            pedidosExtras
                .filter((p) => p.categoria === cat)
                .reduce((acc, curr) => acc + Number(calculatePedidoAmount(curr).toString()), 0)

        return {
            MADEIRAS: sumByCategory(PedidoCategoria.MADEIRA),
            TELHAS: sumByCategory(PedidoCategoria.TELHA),
            MATERIAIS_GERAIS: sumByCategory(PedidoCategoria.MATERIAIS),
            ANDAIMES: sumByCategory(PedidoCategoria.ANDAIMES),
        }
    },
}

/** Espelha `calculatePedidoAmount` da integração financeira: valor fechado manda. */
function calculatePedidoAmount(pedido: {
    frete?: Decimalish
    valor_fechado?: Decimalish
    itens?: Array<{ total: Decimalish }>
}) {
    if (pedido.valor_fechado != null) return asDecimal(pedido.valor_fechado)

    const itensTotal = (pedido.itens ?? []).reduce(
        (sum, item) => sum.plus(asDecimal(item.total)),
        new Prisma.Decimal(0)
    )

    return itensTotal.plus(asDecimal(pedido.frete))
}
