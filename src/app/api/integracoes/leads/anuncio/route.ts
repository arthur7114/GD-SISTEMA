import { NextResponse } from "next/server"
import { z } from "zod"

import {
  chaveTelefone,
  dadosDoAnuncioParaLead,
  tokenValido,
  variantesTelefone,
} from "@/services/leads/leads-captura"
import { gravarEvento } from "@/services/leads/lead-eventos-repo"
import { comTravaDoTelefone, janelaDoContato } from "@/services/leads/leads-repo"

// Anúncio de clique para WhatsApp que a Evolution entrega (id do anúncio e
// ctwa_clid), chamado pelo fluxo "[GD] Registro de anúncios (Evolution)" do n8n.
// Chega junto com a IA do Chatwoot, em qualquer ordem: se o lead do telefone
// ainda não existe, nasce aqui; se já existe, ganha o anúncio.
export const dynamic = "force-dynamic"

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max * 4)
    .optional()
    .nullable()
    .transform((v) => (v ? v.slice(0, max) : undefined))

const anuncioSchema = z.object({
  telefone: z.string().min(8).max(60),
  meta_ad_id: z.string().trim().regex(/^\d{5,40}$/),
  ctwa_clid: textoOpcional(255),
  titulo: textoOpcional(255),
  post_url: textoOpcional(500),
  recebido_em: z.coerce.date().optional().nullable(),
})

export async function POST(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    body = null
  }
  const parsed = anuncioSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const input = parsed.data

  const telefones = variantesTelefone(input.telefone)
  const telefone = chaveTelefone(input.telefone)
  if (!telefone) return NextResponse.json({ error: "telefone inválido" }, { status: 422 })

  const recebido = input.recebido_em ?? new Date()
  const anuncio = {
    meta_ad_id: input.meta_ad_id,
    ctwa_clid: input.ctwa_clid,
    titulo: input.titulo,
    post_url: input.post_url,
  }

  // Clique no anúncio na linha do tempo do lead. A mesma mensagem reenviada
  // pela Evolution grava uma vez só.
  const eventoDoClique = (lead_id: number) => ({
    lead_id,
    tipo: "ANUNCIO_CLICADO" as const,
    origem: "evolution" as const,
    ocorrido_em: recebido,
    chave_externa: `evolution:anuncio:${input.ctwa_clid ?? `${telefone}:${recebido.getTime()}`}`.slice(0, 120),
    dados: { meta_ad_id: input.meta_ad_id, titulo: input.titulo ?? null },
  })

  const resultado = await comTravaDoTelefone(telefone, async (tx) => {
    const lead = await tx.lead.findFirst({
      // Pela data do 1º contato ou pela de criação: o lead de um contato que
      // voltou nasce hoje com a data antiga da conversa do Chatwoot.
      where: {
        telefone: { in: telefones },
        OR: [{ primeiro_contato_em: janelaDoContato(recebido) }, { created_at: janelaDoContato(recebido) }],
      },
      orderBy: { created_at: "desc" },
      select: { id: true, meta_ad_id: true, anuncio_titulo: true, anuncio_post_url: true, origem: true },
    })

    if (lead) {
      const data = dadosDoAnuncioParaLead(lead, anuncio)
      if (data) await tx.lead.update({ where: { id: lead.id }, data })
      await gravarEvento(tx, eventoDoClique(lead.id))
      return { lead_id: lead.id, criado: false, atualizado: data ? Object.keys(data) : [] }
    }

    const cliente = await tx.cliente.findFirst({
      where: { telefone_e164: { in: telefones } },
      orderBy: { id: "desc" },
      select: { id: true },
    })
    const novo = await tx.lead.create({
      data: {
        telefone,
        origem: "ANUNCIO",
        meta_ad_id: anuncio.meta_ad_id,
        ctwa_clid: anuncio.ctwa_clid ?? null,
        anuncio_titulo: anuncio.titulo ?? null,
        anuncio_post_url: anuncio.post_url ?? null,
        cliente_id: cliente?.id ?? null,
        primeiro_contato_em: recebido,
      },
      select: { id: true },
    })
    await gravarEvento(tx, eventoDoClique(novo.id))
    return { lead_id: novo.id, criado: true, atualizado: [] as string[] }
  })

  return NextResponse.json(resultado, { status: resultado.criado ? 201 : 200 })
}
