import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { updatePayable, updatePayableSchema } from "@/actions/financeiro/payables/update"
import { prisma } from "@/lib/prisma"
import { OPEN_FINANCIAL_STATUSES } from "@/actions/financeiro/shared/open-status"
import { estornarIntegracaoFinanceiraPedido } from "@/actions/pedido_compra/manage-finance-integration"
import { checkPurchaseOrderReversal } from "@/actions/financeiro/payables/reversal-guard"
import { reverseLancamentosBalance } from "@/actions/financeiro/shared/account-balance"
import { isAdminOrDev } from "@/lib/rbac"
import { ZodError } from "zod"

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const payable = await prisma.contaPagar.findUnique({
        where: { id: Number(id) },
        include: {
            lancamentos: {
                orderBy: { data_lancamento: "asc" },
                select: {
                    id: true,
                    valor: true,
                    valor_juros: true,
                    valor_desconto: true,
                    descricao: true,
                    data_lancamento: true,
                    conferencia_sessoes: { select: { status: true } },
                },
            },
        },
    })

    if (!payable) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 })
    return NextResponse.json(payable)
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    try {
        const { id } = await params
        const body = await req.json()
        const input = updatePayableSchema.parse(body)
        const allowLocked = await isAdminOrDev()
        const userId = Number(session.user.id) || undefined
        const result = await updatePayable(Number(id), input, { allowLocked, userId })
        return NextResponse.json(result)
    } catch (error) {
        if (error instanceof ZodError) {
            return NextResponse.json({ error: "Dados inválidos", issues: error.flatten() }, { status: 400 })
        }
        return NextResponse.json({ error: (error as Error).message }, { status: 400 })
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { id } = await params
    const contaId = Number(id)

    const force = new URL(req.url).searchParams.get("force") === "1"

    const payable = await prisma.contaPagar.findUnique({
        where: { id: contaId },
        select: {
            id: true,
            status: true,
            valor_pago: true,
            pedido_compra_id: true,
            lancamentos: { select: { id: true }, take: 1 },
        },
    })

    if (!payable) return NextResponse.json({ error: "Conta não encontrada" }, { status: 404 })

    // Exclusão forçada (ADMIN/DEV): apaga lançamentos vinculados, desfaz o vínculo
    // de pedido de compra e remove a conta, mesmo paga/parcial/integrada.
    if (force) {
        if (!(await isAdminOrDev())) {
            return NextResponse.json({ error: "Apenas ADMIN/DEV podem forçar a exclusão." }, { status: 403 })
        }
        await prisma.$transaction(async (tx) => {
            // Devolve ao saldo o efeito dos lançamentos antes de apagá-los, senão a
            // despesa fica fora do caixa sem lançamento que a explique.
            const lancamentos = await tx.lancamento.findMany({
                where: { conta_pagar_id: contaId },
                select: { id: true, tipo: true, valor: true, conta_bancaria_id: true },
            })
            await reverseLancamentosBalance(tx, lancamentos)
            await tx.lancamento.deleteMany({ where: { conta_pagar_id: contaId } })

            await tx.auditLog.create({
                data: {
                    action: "CONTA_PAGAR_FORCE_DELETE",
                    entity: "conta_pagar",
                    entity_id: contaId,
                    user_id: Number(session.user.id) || null,
                    detail: {
                        conta: payable,
                        lancamentos_removidos: lancamentos,
                    } as object,
                },
            })

            if (payable.pedido_compra_id !== null) {
                // Libera o pedido para futura reintegração/exclusão
                await tx.pedido_compra.update({
                    where: { id: payable.pedido_compra_id },
                    data: {
                        financeiro_integracao_status: "NAO_INTEGRADO",
                        financeiro_integrado_em: null,
                        financeiro_integrado_por: null,
                    },
                })
            }
            await tx.contaPagar.delete({ where: { id: contaId } })
        })
        return NextResponse.json({ success: true, forced: true })
    }

    if (payable.pedido_compra_id !== null) {
        const guard = checkPurchaseOrderReversal({
            status: payable.status,
            valorPago: Number(payable.valor_pago),
            hasLancamentos: payable.lancamentos.length > 0,
            confirmed: new URL(req.url).searchParams.get("estornar") === "1",
            isAdminOrDev: await isAdminOrDev(),
        })

        if (!guard.allowed) {
            return NextResponse.json({ error: guard.message, code: guard.code }, { status: guard.httpStatus })
        }

        const result = await estornarIntegracaoFinanceiraPedido(payable.pedido_compra_id, Number(session.user.id), {
            // A regra já foi validada acima pelo guard desta rota; a função revalida
            // por conta própria porque também é chamada pelas rotas de pedido.
            confirmedFinancialReversal: true,
            isAdminOrDev: true,
        })
        return NextResponse.json({
            success: true,
            mode: "purchase_order_integration_reversed",
            data: result,
            message: result.message,
        })
    }

    if (!OPEN_FINANCIAL_STATUSES.includes(payable.status as any)) {
        return NextResponse.json({ error: "Apenas contas em aberto podem ser excluídas." }, { status: 400 })
    }

    if (Number(payable.valor_pago) > 0) {
        return NextResponse.json({ error: "Conta com baixa parcial não pode ser excluída. Estorne o pagamento primeiro." }, { status: 400 })
    }

    if (payable.lancamentos.length > 0) {
        return NextResponse.json({ error: "Conta com lançamentos vinculados não pode ser excluída." }, { status: 400 })
    }

    await prisma.contaPagar.delete({ where: { id: contaId } })
    return NextResponse.json({ success: true })
}
