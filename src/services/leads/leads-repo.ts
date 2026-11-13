import type { Prisma } from "@prisma/client"

import prisma from "@/lib/prisma"
import { chaveTelefone, dadosDoAnuncioParaLead } from "@/services/leads/leads-captura"

// Um lead por telefone e por contato. A IA do Chatwoot e o fluxo de anúncios
// da Evolution chegam juntos para a mesma mensagem, em qualquer ordem; quem
// chegar primeiro cria o lead e o outro completa.

/** Janela do mesmo contato: cobre atraso do n8n sem pegar um lead antigo da pessoa. */
export const JANELA_LEAD_MS = 24 * 60 * 60 * 1000

export function janelaDoContato(quando: Date) {
  return {
    gte: new Date(quando.getTime() - JANELA_LEAD_MS),
    lte: new Date(quando.getTime() + JANELA_LEAD_MS),
  }
}

/**
 * Transação com trava por telefone (advisory lock do Postgres): as duas
 * chamadas para o mesmo número rodam uma depois da outra, nunca juntas.
 */
export function comTravaDoTelefone<T>(telefone: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  const chave = `lead:${chaveTelefone(telefone) ?? telefone}`
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${chave}))::text`
    return fn(tx)
  })
}

/**
 * Lead que o fluxo de anúncios criou e que ainda não tem conversa. Vale pela
 * data de criação, não pelo 1º contato: a IA manda a data de início da
 * conversa do Chatwoot, que pode ser antiga quando o contato volta.
 */
export function leadDaEvolutionSemConversa(tx: Prisma.TransactionClient, telefones: string[]) {
  return tx.lead.findFirst({
    where: {
      telefone: { in: telefones },
      chatwoot_conversation_id: null,
      created_at: { gte: new Date(Date.now() - JANELA_LEAD_MS) },
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      nome: true,
      cliente_id: true,
      meta_ad_id: true,
      ctwa_clid: true,
      anuncio_titulo: true,
      anuncio_post_url: true,
      origem: true,
      _count: { select: { orcamentos: true } },
    },
  })
}

/**
 * A conversa já tinha lead (contato que voltou) e o fluxo de anúncios criou
 * outro segundos antes: o anúncio passa para o lead da conversa e o lead
 * avulso sai. Lead avulso com orçamento fica como está.
 */
export async function absorverLeadDaEvolution(
  tx: Prisma.TransactionClient,
  leadId: number,
  avulso: NonNullable<Awaited<ReturnType<typeof leadDaEvolutionSemConversa>>>,
) {
  if (avulso.id === leadId || avulso._count.orcamentos > 0 || !avulso.meta_ad_id) return
  const lead = await tx.lead.findUniqueOrThrow({
    where: { id: leadId },
    select: { meta_ad_id: true, anuncio_titulo: true, anuncio_post_url: true, origem: true },
  })
  const data = dadosDoAnuncioParaLead(lead, {
    meta_ad_id: avulso.meta_ad_id,
    ctwa_clid: avulso.ctwa_clid,
    titulo: avulso.anuncio_titulo,
    post_url: avulso.anuncio_post_url,
  })
  await tx.lead.delete({ where: { id: avulso.id } })
  if (data) await tx.lead.update({ where: { id: leadId }, data })
}
