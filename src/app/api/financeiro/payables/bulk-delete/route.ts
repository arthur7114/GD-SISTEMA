import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { z } from "zod"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { OPEN_FINANCIAL_STATUSES } from "@/actions/financeiro/shared/open-status"

const bulkDeleteSchema = z.object({
    conta_ids: z.array(z.number().int().positive()).min(1),
})

function getRejectedIds(requestedIds: number[], records: { id: number }[]) {
    const foundIds = new Set(records.map((record) => record.id))
    return requestedIds.filter((id) => !foundIds.has(id))
}

export async function DELETE(req: Request) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    try {
        const body = await req.json()
        const input = bulkDeleteSchema.parse(body)
        const payables = await prisma.contaPagar.findMany({
            where: {
                id: { in: input.conta_ids },
                status: { in: [...OPEN_FINANCIAL_STATUSES] },
            },
            select: {
                id: true,
                valor_pago: true,
                pedido_compra_id: true,
                lancamentos: {
                    select: { id: true },
                    take: 1,
                },
            },
        })

        const rejectedIds = getRejectedIds(input.conta_ids, payables)
        if (rejectedIds.length > 0) {
            return NextResponse.json(
                { error: "Algumas contas não podem ser excluídas.", rejectedIds },
                { status: 400 }
            )
        }

        // Um motivo por conta: a mensagem genérica obrigava a abrir uma a uma
        // para descobrir qual era o problema.
        const blocked = payables
            .map((payable) => {
                if (payable.pedido_compra_id !== null) {
                    return { id: payable.id, motivo: "Conta de pedido de compra — use Estornar integração no pedido." }
                }
                if (Number(payable.valor_pago) > 0) {
                    return { id: payable.id, motivo: "Tem pagamento registrado — estorne o pagamento primeiro." }
                }
                if (payable.lancamentos.length > 0) {
                    return { id: payable.id, motivo: "Tem lançamento vinculado." }
                }
                return null
            })
            .filter((item): item is { id: number; motivo: string } => item !== null)

        if (blocked.length > 0) {
            return NextResponse.json(
                {
                    error: `${blocked.length} de ${payables.length} conta(s) não podem ser excluídas.`,
                    rejectedIds: blocked.map((item) => item.id),
                    rejected: blocked,
                },
                { status: 400 }
            )
        }

        const result = await prisma.contaPagar.deleteMany({
            where: { id: { in: input.conta_ids } },
        })

        return NextResponse.json({ success: true, processedCount: result.count })
    } catch (error) {
        const message = error instanceof z.ZodError ? "Dados inválidos para exclusão em lote." : (error as Error).message
        return NextResponse.json({ error: message }, { status: 400 })
    }
}
