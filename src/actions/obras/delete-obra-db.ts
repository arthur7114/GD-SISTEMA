"use server"

import { cancelarNoFunil } from "@/services/leads/lead-eventos-repo"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import type { Prisma } from "@prisma/client"

export async function deleteObraDB(id: number) {
    try {
        const session = await getServerSession(authOptions)
        const roles = session?.user?.roles ?? []

        if (!roles.includes("ADMIN") && !roles.includes("DEV")) {
            return { success: false, error: "Permissão negada. Apenas administradores e desenvolvedores podem excluir obras." }
        }

        if (!id) throw new Error("ID da obra não informado")

        // Exclusão em cascata: além do que o Prisma já cascateia
        // (pedido_compra, ordem_servico, obra_imagens, obra_agenda_segmento,
        // obra_documentos, obra_budget_snapshot), também removemos o centro de
        // custo e o financeiro pendente vinculado (contas a pagar/receber).
        // Obra com qualquer pagamento ou recebimento baixado não pode ser
        // excluída: apagar o lançamento tira o dinheiro dos relatórios sem
        // corrigir o saldo da conta, e o caixa deixa de bater.
        await prisma.$transaction(async (tx) => {
            const obra = await tx.obras.findUnique({
                where: { id },
                select: { orcamento_id: true, id: true, titulo: true, cliente_id: true, status: true, valor_obra: true },
            })
            if (!obra) throw new Error("Obra não encontrada")

            const centros = await tx.centroCusto.findMany({ where: { obra_id: id }, select: { id: true } })
            const centroIds = centros.map((c) => c.id)

            const pedidos = await tx.pedido_compra.findMany({ where: { obra_id: id }, select: { id: true } })
            const pedidoIds = pedidos.map((p) => p.id)

            // Contas a pagar vinculadas à obra (direto, por centro de custo ou por pedido de compra)
            const pagarOr: Prisma.ContaPagarWhereInput[] = [{ obra_id: id }]
            if (centroIds.length) pagarOr.push({ centro_custo_id: { in: centroIds } })
            if (pedidoIds.length) pagarOr.push({ pedido_compra_id: { in: pedidoIds } })
            const pagarRows = await tx.contaPagar.findMany({ where: { OR: pagarOr }, select: { id: true } })
            const pagarIds = pagarRows.map((r) => r.id)

            // Contas a receber vinculadas à obra (direto ou por centro de custo)
            const receberOr: Prisma.ContaReceberWhereInput[] = [{ obra_id: id }]
            if (centroIds.length) receberOr.push({ centro_custo_id: { in: centroIds } })
            const receberRows = await tx.contaReceber.findMany({ where: { OR: receberOr }, select: { id: true } })
            const receberIds = receberRows.map((r) => r.id)

            // Lançamentos ligados às contas ou aos centros de custo
            const lancOr: Prisma.LancamentoWhereInput[] = []
            if (pagarIds.length) lancOr.push({ conta_pagar_id: { in: pagarIds } })
            if (receberIds.length) lancOr.push({ conta_receber_id: { in: receberIds } })
            if (centroIds.length) lancOr.push({ centro_custo_id: { in: centroIds } })
            const baixados = lancOr.length
                ? await tx.lancamento.findMany({
                    where: { OR: lancOr },
                    select: { descricao: true, valor: true },
                })
                : []
            if (baixados.length) {
                const lista = baixados
                    .slice(0, 3)
                    .map((l) => `${l.descricao} (R$ ${Number(l.valor).toFixed(2).replace(".", ",")})`)
                    .join("; ")
                const resto = baixados.length > 3 ? ` e mais ${baixados.length - 3}` : ""
                throw new Error(
                    `Esta obra tem ${baixados.length} pagamento(s)/recebimento(s) baixado(s): ${lista}${resto}. ` +
                    "Estorne essas baixas no financeiro antes de excluir, ou edite a obra em vez de criar outra."
                )
            }

            const retiradas = await tx.retirada_item.count({
                where: { obra_id: id, retirada: { conta_pagar: { status: { not: "CANCELADO" } } } },
            })
            if (retiradas > 0) {
                throw new Error(
                    `Esta obra tem ${retiradas} retirada(s) de lucro. Cancele a conta a pagar da retirada antes de excluir a obra.`
                )
            }
            // Retiradas canceladas não valem mais nada: saem junto com a obra.
            await tx.retirada_item.deleteMany({ where: { obra_id: id } })

            if (pagarIds.length) await tx.contaPagar.deleteMany({ where: { id: { in: pagarIds } } })
            if (receberIds.length) await tx.contaReceber.deleteMany({ where: { id: { in: receberIds } } })
            if (centroIds.length) await tx.centroCusto.deleteMany({ where: { id: { in: centroIds } } })

            // O restante (pedidos, imagens, segmentos, documentos, OS, snapshot) cai por Cascade
            await tx.obras.delete({ where: { id } })
            if (obra.orcamento_id) await cancelarNoFunil(tx, id, obra.orcamento_id, Number(session?.user?.id))

            await tx.auditLog.create({
                data: {
                    action: "OBRA_DELETE",
                    entity: "obras",
                    entity_id: id,
                    user_id: Number(session?.user?.id) || null,
                    detail: {
                        obra: { ...obra, valor_obra: Number(obra.valor_obra) },
                        contas_pagar_removidas: pagarIds,
                        contas_receber_removidas: receberIds,
                        centros_custo_removidos: centroIds,
                        pedidos_compra_removidos: pedidoIds,
                    },
                },
            })
        }, { maxWait: 20000, timeout: 60000 })

        revalidatePath("/obras")
        revalidatePath(`/obras/${id}`)

        return { success: true }
    } catch (error: any) {
        console.error("Erro ao excluir obra:", error)
        return { success: false, error: error.message || "Erro ao excluir obra" }
    }
}
