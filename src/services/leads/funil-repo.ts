import prisma from "@/lib/prisma"
import { anuncioDoPedido } from "@/services/leads/formulario"
import { etapaDoFunil, proximaAcao, ETAPAS_FUNIL, NOME_ETAPA, TIPOS_DO_FUNIL, type EtapaFunil } from "@/services/leads/funil"

export type EtapaDaConversa = {
  conversation_id: number
  lead_id: number
  etapa: EtapaFunil
  coluna: string
  ordem: number
  responsavel: string
  proximo: string
  reativado: boolean
  obra_cancelada: boolean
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
export async function etapasDesde(desde: Date, limite = 2500): Promise<EtapaDaConversa[]> {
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
        select: { tipo: true, ocorrido_em: true, dados: true, orcamento_id: true },
        orderBy: [{ ocorrido_em: "asc" }, { id: "asc" }],
      },
    },
    orderBy: { id: "asc" },
    take: limite,
  })
  // Quem pediu na página conta para o anúncio do pedido, como em dados.funil_lead.
  const origens = new Map(
    leads.map((l) => {
      const e = l.eventos.find((x) => x.tipo === "FORMULARIO_ENVIADO")
      const pedido = e && ((e.dados ?? {}) as { codigo?: string; utm_content?: string; ad_id?: string })
      return [l.id, { pedido, ad_id: pedido ? anuncioDoPedido({ ad_id: pedido.ad_id }) : l.meta_ad_id }]
    }),
  )
  const ads = [...new Set([...origens.values()].flatMap((o) => o.ad_id ?? []))]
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
    const { pedido, ad_id } = origens.get(l.id)!
    return {
      conversation_id: l.chatwoot_conversation_id!,
      lead_id: l.id,
      etapa,
      ...proximaAcao(l.status, l.eventos),
      reativado: l.eventos.some((e) => e.tipo === "REATIVADO"),
      obra_cancelada: l.eventos.some((e) => e.tipo === "OBRA_CANCELADA"),
      coluna: NOME_ETAPA[etapa],
      ordem: ETAPAS_FUNIL.indexOf(etapa),
      canal: pedido ? ("pagina" as const) : l.meta_ad_id || l.origem === "ANUNCIO" ? ("anuncio" as const) : ("outro" as const),
      ad_id,
      anuncio: (ad_id && nomes.get(ad_id)) || (pedido ? pedido.utm_content ?? null : l.anuncio_titulo),
      pedido: pedido?.codigo ?? null,
    }
  })
}
