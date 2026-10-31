"use server"

import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { gerarPdfOrdemServico } from "@/services/ordem-servico/carregar-ordem-servico"

/**
 * A OS é gerada pelo próprio sistema (antes era o n8n com Apps Script): o PDF
 * sai da rota /obras/:id/ordem-servico, sempre com os dados atuais da obra.
 * Aqui só confere que ele monta e vincula o link na obra.
 */
export async function gerarOrdemServico(obraId: number) {
    try {
        const session = await getServerSession(authOptions)
        if (!session?.user) {
            throw new Error("Não autenticado")
        }

        const gerada = await gerarPdfOrdemServico(obraId, session.user.name ?? session.user.email ?? "")
        if (!gerada) {
            throw new Error("Obra não encontrada")
        }

        // Só grava quando muda, para não encher a auditoria com a mesma linha.
        const url = `/obras/${obraId}/ordem-servico`
        await prisma.obras.updateMany({
            where: { id: obraId, OR: [{ link_ordem_servico: null }, { link_ordem_servico: { not: url } }] },
            data: { link_ordem_servico: url },
        })

        return { success: true, url }
    } catch (error: unknown) {
        console.error("Erro ao gerar ordem de serviço:", error)
        return { success: false, error: error instanceof Error && error.message ? error.message : "Erro desconhecido" }
    }
}
