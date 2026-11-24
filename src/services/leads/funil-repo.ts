import prisma from "@/lib/prisma"
import { etapaDoFunil, ETAPAS_FUNIL, NOME_ETAPA, TIPOS_DO_FUNIL, type EtapaFunil } from "@/services/leads/funil"

export type EtapaDaConversa = {
  conversation_id: number
  lead_id: number
  etapa: EtapaFunil
  coluna: string
  ordem: number
}

/**
 * Etapa de cada lead com conversa no Chatwoot que mudou desde `desde`
 * (evento novo ou lead alterado). O n8n move o card com isso.
 */
export async function etapasDesde(desde: Date, limite = 500): Promise<EtapaDaConversa[]> {
  const leads = await prisma.lead.findMany({
    where: {
      chatwoot_conversation_id: { not: null },
      OR: [{ updated_at: { gte: desde } }, { eventos: { some: { created_at: { gte: desde } } } }],
    },
    select: {
      id: true,
      status: true,
      chatwoot_conversation_id: true,
      eventos: {
        where: { tipo: { in: [...TIPOS_DO_FUNIL] } },
        select: { tipo: true, ocorrido_em: true },
      },
    },
    orderBy: { id: "asc" },
    take: limite,
  })

  return leads.map((l) => {
    const etapa = etapaDoFunil(l.status, l.eventos)
    return {
      conversation_id: l.chatwoot_conversation_id!,
      lead_id: l.id,
      etapa,
      coluna: NOME_ETAPA[etapa],
      ordem: ETAPAS_FUNIL.indexOf(etapa),
    }
  })
}
