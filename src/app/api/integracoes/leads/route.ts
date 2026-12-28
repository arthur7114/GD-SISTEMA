import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { z } from "zod"

import prisma from "@/lib/prisma"
import {
  chaveCidade,
  dadosDaConversaParaLead,
  extrairAnuncio,
  nomeUtil,
  normalizarTelefone,
  origemInicial,
  tokenValido,
  variantesTelefone,
} from "@/services/leads/leads-captura"
import { operacional } from "@/services/leads/triagem.mjs"
import { codigoDoPedido } from "@/services/leads/formulario"
import { absorverLeadDaEvolution, comTravaDoTelefone, leadDaEvolutionSemConversa } from "@/services/leads/leads-repo"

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
 * Registra a mensagem recebida. Na 1ª mensagem da conversa, liga a conversa ao
 * lead que o fluxo de anúncios já criou para o telefone ou cria um novo; nas
 * seguintes, só completa o anúncio se ele ainda não estiver no lead.
 * Pode ser chamada a cada mensagem: é idempotente por conversa.
 */
export async function POST(req: Request) {
  if (!autorizado(req)) return naoAutorizado()

  const parsed = registrarSchema.safeParse(await lerJson(req))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const input = parsed.data

  const ignorado = operacional({ telefone: input.telefone, nome: input.nome, mensagem: input.mensagem })
  if (ignorado) return NextResponse.json({ ignorado })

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

  const telefones = variantesTelefone(telefone)
  const recebida = input.recebida_em ?? new Date()

  // Mesma trava do fluxo de anúncios: mensagens do mesmo telefone, venham da
  // IA ou da Evolution, passam uma de cada vez.
  const resultado = await comTravaDoTelefone(telefone, async (tx) => {
    // O fluxo de anúncios pode ter criado o lead deste telefone segundos antes.
    const daEvolution = await leadDaEvolutionSemConversa(tx, telefones, codigoDoPedido(input.mensagem))

    const existente = await tx.lead.findUnique({
      where: { chatwoot_conversation_id: input.conversation_id },
      select: { id: true, origem: true, anuncio_post_url: true },
    })

    if (existente) {
      if (anuncio && !existente.anuncio_post_url) {
        await tx.lead.update({
          where: { id: existente.id },
          data: {
            ...dadosAnuncio,
            ...(existente.origem === "NAO_INFORMADA" || existente.origem === "CLIENTE_ANTIGO"
              ? { origem: "ANUNCIO" as const }
              : {}),
          },
        })
      }
      // Contato que voltou numa conversa que já tinha lead.
      if (daEvolution) await absorverLeadDaEvolution(tx, existente.id, daEvolution)
      return { lead_id: existente.id, criado: false }
    }

    const cliente = await tx.cliente.findFirst({
      where: { telefone_e164: { in: telefones } },
      orderBy: { id: "desc" },
      select: { id: true },
    })

    if (daEvolution) {
      await tx.lead.update({
        where: { id: daEvolution.id },
        data: {
          // O pedido da página pode ter vindo com outro número: vale o da conversa.
          ...(telefones.includes(daEvolution.telefone) ? {} : { telefone }),
          ...dadosDaConversaParaLead(daEvolution, {
            conversation_id: input.conversation_id,
            contact_id: input.contact_id,
            nome: input.nome,
            anuncio,
            cliente_id: cliente?.id ?? null,
          }),
        },
      })
      return { lead_id: daEvolution.id, criado: false }
    }

    const jaTeveObra = anuncio
      ? false
      : (await tx.obras.count({ where: { cliente: { telefone_e164: { in: telefones } } } })) > 0

    const lead = await tx.lead.create({
      data: {
        telefone,
        nome: nomeUtil(input.nome),
        origem: origemInicial({ temAnuncio: Boolean(anuncio), jaTeveObra }),
        chatwoot_conversation_id: input.conversation_id,
        chatwoot_contact_id: input.contact_id ?? null,
        cliente_id: cliente?.id ?? null,
        primeiro_contato_em: recebida,
        ...dadosAnuncio,
      },
      select: { id: true },
    })
    return { lead_id: lead.id, criado: true }
  })

  return NextResponse.json(resultado, { status: resultado.criado ? 201 : 200 })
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
