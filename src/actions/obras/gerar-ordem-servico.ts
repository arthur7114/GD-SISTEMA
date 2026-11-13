"use server"

import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

/**
 * A OS é gerada pelo próprio sistema (antes era o n8n com Apps Script): o PDF
 * sai da rota /obras/:id/ordem-servico, sempre com os dados atuais da obra.
 * O "Abrir OS" da tela é um link direto para ela; esta ação roda em segundo
 * plano só para vincular o link na obra, sem montar o PDF.
 */
export async function gerarOrdemServico(obraId: number) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user) {
            throw new Error("Não autenticado")
        }

        const obra = await prisma.obras.findUnique({
            where: { id: obraId },
            select: { id: true, link_ordem_servico: true },
        })
        if (!obra) {
            throw new Error("Obra não encontrada")
        }

        // Só grava quando a obra ainda não tem OS vinculada. A OS antiga (o
        // documento do Google que o n8n gerava, em 85 obras) continua nos Anexos;
        // o "Abrir OS" sempre abre a do sistema.
        const url = `/obras/${obraId}/ordem-servico`
        const mudou = !obra.link_ordem_servico?.trim()
        if (mudou) {
            await prisma.obras.update({ where: { id: obraId }, data: { link_ordem_servico: url } })
        }

        return { success: true as const, url, mudou }
    } catch (error: unknown) {
        console.error("Erro ao vincular a ordem de serviço:", error)
        return { success: false as const, error: error instanceof Error && error.message ? error.message : "Erro desconhecido" }
    }
}
