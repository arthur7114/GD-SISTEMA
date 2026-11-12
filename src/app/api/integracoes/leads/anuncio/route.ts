import { NextResponse } from "next/server"
import { z } from "zod"

import prisma from "@/lib/prisma"
import { dadosDoAnuncioParaLead, tokenValido, variantesTelefone } from "@/services/leads/leads-captura"

// Anúncio de clique para WhatsApp que a Evolution entrega (id do anúncio e
// ctwa_clid), chamado pelo fluxo "[GD] Registro de anúncios (Evolution)" do n8n.
// O Chatwoot não traz o id do anúncio, então o lead é achado pelo telefone.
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

// O lead nasce da mesma conversa, segundos depois; uma janela de 1 dia cobre
// atraso do n8n sem pegar um lead antigo da mesma pessoa.
const JANELA_MS = 24 * 60 * 60 * 1000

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
  if (telefones.length === 0) return NextResponse.json({ error: "telefone inválido" }, { status: 422 })

  const recebido = input.recebido_em ?? new Date()
  const lead = await prisma.lead.findFirst({
    where: {
      telefone: { in: telefones },
      primeiro_contato_em: {
        gte: new Date(recebido.getTime() - JANELA_MS),
        lte: new Date(recebido.getTime() + JANELA_MS),
      },
    },
    orderBy: { primeiro_contato_em: "desc" },
    select: { id: true, meta_ad_id: true, anuncio_titulo: true, anuncio_post_url: true, origem: true },
  })
  if (!lead) return NextResponse.json({ error: "lead não encontrado" }, { status: 404 })

  const data = dadosDoAnuncioParaLead(lead, {
    meta_ad_id: input.meta_ad_id,
    ctwa_clid: input.ctwa_clid,
    titulo: input.titulo,
    post_url: input.post_url,
  })
  if (!data) return NextResponse.json({ lead_id: lead.id, atualizado: [] })

  await prisma.lead.update({ where: { id: lead.id }, data })
  return NextResponse.json({ lead_id: lead.id, atualizado: Object.keys(data) })
}
