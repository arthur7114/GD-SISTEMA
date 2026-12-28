import type { Prisma } from "@prisma/client"

import prisma from "@/lib/prisma"
import { chaveCidade, variantesTelefone } from "@/services/leads/leads-captura"
import {
  anuncioDoPedido,
  dadosDoPedido,
  JANELA_FORMULARIO_DIAS,
  veioDeAnuncio,
  type Formulario,
} from "@/services/leads/formulario"
import { chaveDoGd } from "@/services/leads/lead-eventos"
import { gravarEvento } from "@/services/leads/lead-eventos-repo"
import { comTravaDoTelefone } from "@/services/leads/leads-repo"

const DIA = 24 * 3600e3

async function idDaCidade(tx: Prisma.TransactionClient, nome: string): Promise<number | null> {
  const alvo = chaveCidade(nome)
  const cidades = await tx.cidades.findMany({ select: { id: true, nome: true } })
  return cidades.find((c) => chaveCidade(c.nome) === alvo)?.id ?? null
}

/**
 * Guarda o pedido da página. Completa o atendimento aberto do telefone (até 30
 * dias) ou cria um lead. O mesmo event_id enviado de novo não grava nada.
 */
export async function registrarFormulario(f: Formulario, agora = new Date()) {
  const chave = chaveDoGd.formulario(f.event_id)
  const telefones = variantesTelefone(f.whatsapp)
  const meta_ad_id = anuncioDoPedido(f)
  const deAnuncio = veioDeAnuncio(f)

  return comTravaDoTelefone(f.whatsapp, async (tx) => {
    const repetido = await tx.lead_evento.findUnique({ where: { chave_externa: chave }, select: { lead_id: true } })
    if (repetido) return { lead_id: repetido.lead_id, criado: false, gravado: false }

    const desde = new Date(agora.getTime() - JANELA_FORMULARIO_DIAS * DIA)
    const aberto = await tx.lead.findFirst({
      where: {
        telefone: { in: telefones },
        status: { notIn: ["GANHO", "PERDIDO"] },
        OR: [{ created_at: { gte: desde } }, { primeiro_contato_em: { gte: desde } }],
      },
      orderBy: { created_at: "desc" },
      select: { id: true, nome: true, cidade_id: true, meta_ad_id: true, origem: true },
    })
    const cidade_id = await idDaCidade(tx, f.cidade)

    let lead_id: number
    if (aberto) {
      lead_id = aberto.id
      const semOrigem = aberto.origem === "NAO_INFORMADA" || aberto.origem === "CLIENTE_ANTIGO"
      await tx.lead.update({
        where: { id: lead_id },
        data: {
          ...(aberto.nome ? {} : { nome: f.nome }),
          ...(!aberto.cidade_id && cidade_id ? { cidade_id } : {}),
          ...(!aberto.meta_ad_id && meta_ad_id ? { meta_ad_id } : {}),
          ...(deAnuncio && semOrigem ? { origem: "ANUNCIO" as const } : {}),
        },
      })
    } else {
      const cliente = await tx.cliente.findFirst({
        where: { telefone_e164: { in: telefones } },
        orderBy: { id: "desc" },
        select: { id: true },
      })
      const novo = await tx.lead.create({
        data: {
          telefone: f.whatsapp,
          nome: f.nome,
          cidade_id,
          origem: deAnuncio ? "ANUNCIO" : "NAO_INFORMADA",
          origem_detalhe: "Página de orçamento",
          meta_ad_id,
          cliente_id: cliente?.id ?? null,
          primeiro_contato_em: agora,
        },
        select: { id: true },
      })
      lead_id = novo.id
    }

    await gravarEvento(tx, {
      lead_id,
      tipo: "FORMULARIO_ENVIADO",
      origem: "lp",
      ocorrido_em: agora,
      chave_externa: chave,
      dados: dadosDoPedido(f),
    })
    return { lead_id, criado: !aberto, gravado: true }
  })
}

/**
 * Pedidos que esperam a primeira mensagem: feitos entre `minutos` e `horas`
 * atrás, de quem não abriu conversa. Quem lê é o n8n, com o time de reserva.
 */
export async function formulariosSemConversa(op: { minutos: number; horas: number }, agora = new Date()) {
  const eventos = await prisma.lead_evento.findMany({
    where: {
      tipo: "FORMULARIO_ENVIADO",
      ocorrido_em: {
        gte: new Date(agora.getTime() - op.horas * 3600e3),
        lte: new Date(agora.getTime() - op.minutos * 60e3),
      },
      lead: { chatwoot_conversation_id: null, status: { notIn: ["GANHO", "PERDIDO"] } },
    },
    orderBy: { ocorrido_em: "asc" },
    select: {
      ocorrido_em: true,
      dados: true,
      lead: { select: { id: true, nome: true, telefone: true } },
    },
  })
  // Um por pessoa: vale o pedido mais novo.
  const porLead = new Map(eventos.map((e) => [e.lead.id, e]))
  return [...porLead.values()].map((e) => ({
    lead_id: e.lead.id,
    nome: e.lead.nome,
    telefone: e.lead.telefone,
    enviado_em: e.ocorrido_em,
    pedido: e.dados,
  }))
}
