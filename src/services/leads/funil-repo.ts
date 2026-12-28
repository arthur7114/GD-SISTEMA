import prisma from "@/lib/prisma"
import { etapaDoFunil, ETAPAS_FUNIL, NOME_ETAPA, TIPOS_DO_FUNIL, type EtapaFunil } from "@/services/leads/funil"

export type EtapaDaConversa = {
  conversation_id: number
  lead_id: number
  etapa: EtapaFunil
  coluna: string
  ordem: number
  /** De onde o lead veio, para os atributos da conversa no Chatwoot. */
  canal: "pagina" | "anuncio" | "outro"
  ad_id: string | null
  anuncio: string | null
  pedido: string | null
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
      origem: true,
      meta_ad_id: true,
      anuncio_titulo: true,
      chatwoot_conversation_id: true,
      eventos: {
        where: { tipo: { in: [...TIPOS_DO_FUNIL, "FORMULARIO_ENVIADO"] } },
        select: { tipo: true, ocorrido_em: true, dados: true },
        orderBy: { ocorrido_em: "asc" },
      },
    },
    orderBy: { id: "asc" },
    take: limite,
  })
  const ads = [...new Set(leads.flatMap((l) => l.meta_ad_id ?? []))]
  const nomes = new Map(
    (
      await prisma.meta_gasto_dia.findMany({
        where: { ad_id: { in: ads } },
        distinct: ["ad_id"],
        orderBy: [{ ad_id: "asc" }, { dia: "desc" }],
        select: { ad_id: true, ad_nome: true },
      })
    ).map((a) => [a.ad_id, a.ad_nome]),
  )

  return leads.map((l) => {
    const etapa = etapaDoFunil(l.status, l.eventos)
    const pedido = l.eventos.find((e) => e.tipo === "FORMULARIO_ENVIADO")?.dados as
      | { codigo?: string; utm_content?: string }
      | null
      | undefined
    return {
      conversation_id: l.chatwoot_conversation_id!,
      lead_id: l.id,
      etapa,
      coluna: NOME_ETAPA[etapa],
      ordem: ETAPAS_FUNIL.indexOf(etapa),
      canal: pedido ? ("pagina" as const) : l.meta_ad_id || l.origem === "ANUNCIO" ? ("anuncio" as const) : ("outro" as const),
      ad_id: l.meta_ad_id,
      anuncio: (l.meta_ad_id && nomes.get(l.meta_ad_id)) || pedido?.utm_content || l.anuncio_titulo,
      pedido: pedido?.codigo ?? null,
    }
  })
}
