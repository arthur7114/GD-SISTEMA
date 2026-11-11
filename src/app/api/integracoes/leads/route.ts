import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { z } from "zod"

import prisma from "@/lib/prisma"
import {
  chaveCidade,
  extrairAnuncio,
  nomeUtil,
  normalizarTelefone,
  origemInicial,
  tokenValido,
} from "@/services/leads/leads-captura"

// Integração com o n8n (WhatsApp → Chatwoot → n8n). Autenticação por token
// próprio (LEADS_API_TOKEN), sem sessão de usuário; o middleware libera
// /api/integracoes/ e a checagem é feita aqui.
export const dynamic = "force-dynamic"

const naoAutorizado = () => NextResponse.json({ error: "unauthorized" }, { status: 401 })

function autorizado(req: Request) {
  return tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)
}

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max * 4)
    .optional()
    .nullable()
    .transform((v) => (v ? v.slice(0, max) : undefined))

const registrarSchema = z.object({
  conversation_id: z.coerce.number().int().positive(),
  contact_id: z.coerce.number().int().positive().optional().nullable(),
  telefone: z.string().min(8).max(60),
  nome: textoOpcional(150),
  mensagem: z.string().max(20000).optional().nullable(),
  recebida_em: z.coerce.date().optional().nullable(),
  meta_ad_id: textoOpcional(40),
  ctwa_clid: textoOpcional(255),
})

const ORIGENS = ["ANUNCIO", "ORGANICO", "INDICACAO", "CLIENTE_ANTIGO", "OUTRO"] as const

const atualizarSchema = z.object({
  conversation_id: z.coerce.number().int().positive(),
  nome: textoOpcional(150),
  cidade: textoOpcional(100),
  bairro: textoOpcional(100),
  origem: z.enum(ORIGENS).optional().nullable(),
  origem_detalhe: textoOpcional(255),
})

async function lerJson(req: Request) {
  try {
    return await req.json()
  } catch {
    return null
  }
}

/**
 * Registra a mensagem recebida. Cria o lead na 1ª mensagem da conversa e,
 * nas seguintes, só completa o anúncio se ele ainda não estiver no lead.
 * Pode ser chamada a cada mensagem: é idempotente por conversa.
 */
export async function POST(req: Request) {
  if (!autorizado(req)) return naoAutorizado()

  const parsed = registrarSchema.safeParse(await lerJson(req))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const input = parsed.data

  const telefone = normalizarTelefone(input.telefone)
  if (!telefone) return NextResponse.json({ error: "telefone inválido" }, { status: 422 })

  const anuncio = extrairAnuncio(input.mensagem)
  const dadosAnuncio = anuncio
    ? {
        anuncio_titulo: anuncio.titulo,
        anuncio_post_url: anuncio.postUrl,
        ...(input.meta_ad_id ? { meta_ad_id: input.meta_ad_id } : {}),
        ...(input.ctwa_clid ? { ctwa_clid: input.ctwa_clid } : {}),
      }
    : {}

  const existente = await prisma.lead.findUnique({
    where: { chatwoot_conversation_id: input.conversation_id },
    select: { id: true, origem: true, anuncio_post_url: true },
  })

  if (existente) {
    if (anuncio && !existente.anuncio_post_url) {
      await prisma.lead.update({
        where: { id: existente.id },
        data: {
          ...dadosAnuncio,
          ...(existente.origem === "NAO_INFORMADA" || existente.origem === "CLIENTE_ANTIGO"
            ? { origem: "ANUNCIO" as const }
            : {}),
        },
      })
    }
    return NextResponse.json({ lead_id: existente.id, criado: false })
  }

  const cliente = await prisma.cliente.findFirst({
    where: { telefone_e164: telefone },
    orderBy: { id: "desc" },
    select: { id: true },
  })

  try {
    const lead = await prisma.lead.create({
      data: {
        telefone,
        nome: nomeUtil(input.nome),
        origem: origemInicial({ temAnuncio: Boolean(anuncio), jaECliente: Boolean(cliente) }),
        chatwoot_conversation_id: input.conversation_id,
        chatwoot_contact_id: input.contact_id ?? null,
        cliente_id: cliente?.id ?? null,
        primeiro_contato_em: input.recebida_em ?? new Date(),
        ...dadosAnuncio,
      },
      select: { id: true },
    })
    return NextResponse.json({ lead_id: lead.id, criado: true }, { status: 201 })
  } catch (error) {
    // Duas mensagens da mesma conversa chegando juntas: a outra já criou.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const lead = await prisma.lead.findUnique({
        where: { chatwoot_conversation_id: input.conversation_id },
        select: { id: true },
      })
      if (lead) return NextResponse.json({ lead_id: lead.id, criado: false })
    }
    throw error
  }
}

/** Completa o lead com o que a IA ou o time coletou na conversa. */
export async function PATCH(req: Request) {
  if (!autorizado(req)) return naoAutorizado()

  const parsed = atualizarSchema.safeParse(await lerJson(req))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const input = parsed.data

  const lead = await prisma.lead.findUnique({
    where: { chatwoot_conversation_id: input.conversation_id },
    select: { id: true },
  })
  if (!lead) return NextResponse.json({ error: "lead não encontrado" }, { status: 404 })

  const avisos: string[] = []
  let cidade_id: number | undefined
  if (input.cidade) {
    const alvo = chaveCidade(input.cidade)
    const cidades = await prisma.cidades.findMany({ select: { id: true, nome: true } })
    const achada = cidades.find((c) => chaveCidade(c.nome) === alvo)
    if (achada) cidade_id = achada.id
    else avisos.push(`cidade não cadastrada: ${input.cidade}`)
  }

  const nome = input.nome ? nomeUtil(input.nome) : null
  const data: Prisma.leadUncheckedUpdateInput = {
    ...(nome ? { nome } : {}),
    ...(cidade_id ? { cidade_id } : {}),
    ...(input.bairro ? { bairro: input.bairro } : {}),
    ...(input.origem ? { origem: input.origem } : {}),
    ...(input.origem_detalhe ? { origem_detalhe: input.origem_detalhe } : {}),
  }

  if (Object.keys(data).length > 0) {
    await prisma.lead.update({ where: { id: lead.id }, data })
  }

  return NextResponse.json({ lead_id: lead.id, atualizado: Object.keys(data), avisos })
}
