import { Prisma } from "@prisma/client"

import prisma from "@/lib/prisma"
import { variantesTelefone } from "@/services/leads/leads-captura"
import {
  chaveDoGd,
  JANELA_ORCAMENTO_DIAS,
  proximoStatus,
  type EventoInput,
  type OrigemEvento,
  type TipoEvento,
} from "@/services/leads/lead-eventos"

type Tx = Prisma.TransactionClient

type NovoEvento = {
  lead_id: number
  tipo: TipoEvento
  origem: OrigemEvento
  ocorrido_em: Date
  chave_externa?: string | null
  orcamento_id?: number | null
  dados?: Record<string, unknown> | null
}

/**
 * Grava o evento e avança o status do lead. Devolve false quando a chave
 * externa já existe (o mesmo fato chegou de novo): nada muda.
 */
export async function gravarEvento(tx: Tx, e: NovoEvento): Promise<boolean> {
  const { count } = await tx.lead_evento.createMany({
    data: [
      {
        lead_id: e.lead_id,
        tipo: e.tipo,
        origem: e.origem,
        ocorrido_em: e.ocorrido_em,
        chave_externa: e.chave_externa ?? null,
        orcamento_id: e.orcamento_id ?? null,
        dados: (e.dados ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    ],
    skipDuplicates: true,
  })
  if (count === 0) return false

  const lead = await tx.lead.findUnique({ where: { id: e.lead_id }, select: { status: true } })
  const novo = lead ? proximoStatus(lead.status, e.tipo) : null
  if (novo) {
    await tx.lead.update({
      where: { id: e.lead_id },
      data: { status: novo, ...(novo === "PERDIDO" ? await dadosDaPerda(tx, e) : {}) },
    })
  }
  return true
}

/**
 * Data e motivo da perda. O motivo vem pelo nome em `dados.motivo` (lista em
 * `motivo_perda`); nome que não existe na lista grava a perda sem motivo.
 */
async function dadosDaPerda(tx: Tx, e: NovoEvento): Promise<Prisma.leadUncheckedUpdateInput> {
  const nome = typeof e.dados?.motivo === "string" ? e.dados.motivo.trim() : ""
  const detalhe = typeof e.dados?.detalhe === "string" ? e.dados.detalhe.trim() : ""
  const motivo = nome
    ? await tx.motivo_perda.findFirst({ where: { nome, ativo: true }, select: { id: true } })
    : null
  return {
    perdido_em: e.ocorrido_em,
    ...(motivo ? { motivo_perda_id: motivo.id } : {}),
    ...(detalhe ? { motivo_perda_detalhe: detalhe } : {}),
  }
}

export type ResultadoEvento =
  | { ok: true; lead_id: number; gravado: boolean }
  | { ok: false; erro: "lead não encontrado" | "orçamento não é deste lead" }

/** Evento vindo do n8n. Acha o lead pela conversa do Chatwoot ou pelo id. */
export async function registrarEventoDeIntegracao(e: EventoInput): Promise<ResultadoEvento> {
  const lead = e.lead_id
    ? await prisma.lead.findUnique({ where: { id: e.lead_id }, select: { id: true } })
    : await prisma.lead.findUnique({ where: { chatwoot_conversation_id: e.conversation_id! }, select: { id: true } })
  if (!lead) return { ok: false, erro: "lead não encontrado" }

  if (e.orcamento_id) {
    const orc = await prisma.orcamento.findUnique({ where: { id: e.orcamento_id }, select: { lead_id: true } })
    if (!orc || (orc.lead_id !== null && orc.lead_id !== lead.id)) return { ok: false, erro: "orçamento não é deste lead" }
  }

  const gravado = await prisma.$transaction((tx) =>
    gravarEvento(tx, {
      lead_id: lead.id,
      tipo: e.tipo,
      origem: e.origem,
      ocorrido_em: e.ocorrido_em ?? new Date(),
      chave_externa: e.chave_externa,
      orcamento_id: e.orcamento_id,
      dados: e.dados,
    })
  )
  return { ok: true, lead_id: lead.id, gravado }
}

/**
 * `orcamento.data_criacao` é gravada como hora de São Paulo sem fuso, e o
 * Prisma a lê como se fosse UTC. São Paulo está em UTC-3 o ano todo.
 */
function horaSpParaUtc(d: Date | null): Date {
  return d ? new Date(d.getTime() + 3 * 60 * 60 * 1000) : new Date()
}

/**
 * Lead do orçamento: o mais recente do mesmo cliente ou do mesmo telefone,
 * aberto nos 180 dias antes do orçamento (com 1 dia de folga para depois).
 */
async function leadDoOrcamento(tx: Tx, orcamento: { cliente_id: number; criado_em: Date }) {
  const cliente = await tx.cliente.findUnique({
    where: { id: orcamento.cliente_id },
    select: { telefone_e164: true },
  })
  const telefones = variantesTelefone(cliente?.telefone_e164)
  const desde = new Date(orcamento.criado_em.getTime() - JANELA_ORCAMENTO_DIAS * 24 * 60 * 60 * 1000)

  return tx.lead.findFirst({
    where: {
      OR: [{ cliente_id: orcamento.cliente_id }, ...(telefones.length ? [{ telefone: { in: telefones } }] : [])],
      primeiro_contato_em: { gte: desde, lte: new Date(orcamento.criado_em.getTime() + 24 * 60 * 60 * 1000) },
    },
    orderBy: { primeiro_contato_em: "desc" },
    select: { id: true, cliente_id: true },
  })
}

/**
 * Liga o orçamento ao lead e grava ORCAMENTO_CRIADO. Roda depois que o
 * orçamento foi salvo: se falhar, o orçamento continua salvo.
 */
export async function ligarOrcamentoAoLead(orcamentoId: number): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    const orc = await tx.orcamento.findUnique({
      where: { id: orcamentoId },
      select: { cliente_id: true, lead_id: true, data_criacao: true },
    })
    if (!orc) return null

    const criadoEm = horaSpParaUtc(orc.data_criacao)
    let leadId = orc.lead_id
    if (!leadId) {
      const lead = await leadDoOrcamento(tx, { cliente_id: orc.cliente_id, criado_em: criadoEm })
      if (!lead) return null
      leadId = lead.id
      await tx.orcamento.update({ where: { id: orcamentoId }, data: { lead_id: leadId } })
      if (!lead.cliente_id) await tx.lead.update({ where: { id: leadId }, data: { cliente_id: orc.cliente_id } })
    }

    await gravarEvento(tx, {
      lead_id: leadId,
      tipo: "ORCAMENTO_CRIADO",
      origem: "gd",
      ocorrido_em: criadoEm,
      chave_externa: chaveDoGd.orcamentoCriado(orcamentoId),
      orcamento_id: orcamentoId,
    })
    return leadId
  })
}

/** Obra lançada: orçamento vira GANHO e o lead recebe OBRA_FECHADA. */
export async function registrarObraFechada(obraId: number, orcamentoId: number): Promise<number | null> {
  await prisma.orcamento.updateMany({
    where: { id: orcamentoId, status: { not: "GANHO" } },
    data: { status: "GANHO" },
  })

  const leadId = await ligarOrcamentoAoLead(orcamentoId)
  if (!leadId) return null

  await prisma.$transaction((tx) =>
    gravarEvento(tx, {
      lead_id: leadId,
      tipo: "OBRA_FECHADA",
      origem: "gd",
      ocorrido_em: new Date(),
      chave_externa: chaveDoGd.obraFechada(obraId),
      orcamento_id: orcamentoId,
    })
  )
  return leadId
}

/** Para chamar depois de salvar: registra o erro e nunca derruba quem chamou. */
export async function semDerrubar<T>(contexto: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    console.error(`[lead-eventos] ${contexto}`, err instanceof Error ? err.message : err)
    return null
  }
}
