import { Prisma, LeadOrigem } from "@prisma/client"

import { sugestaoPerda } from "./comercial"
import prisma from "@/lib/prisma"
import { variantesTelefone, chaveTelefone } from "@/services/leads/leads-captura"
import {
  chaveDoGd,
  entradaIdempotente,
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
      data: { status: novo, ...(novo === "PERDIDO" ? await dadosDaPerda(tx, e) : { perdido_em: null, motivo_perda_id: null, motivo_perda_detalhe: null }) },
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
  if (e.conversation_id && e.lead_id && !await prisma.lead.count({ where: { id: lead.id, chatwoot_conversation_id: e.conversation_id } })) {
    return { ok: false, erro: "lead não encontrado" }
  }

  if (e.orcamento_id) {
    const orc = await prisma.orcamento.findUnique({ where: { id: e.orcamento_id }, select: { lead_id: true } })
    if (!orc || orc.lead_id !== lead.id) return { ok: false, erro: "orçamento não é deste lead" }
  }

  // Abertura e resposta não precisam bloquear o lead nem reler o status.
  // A chave única torna segura a nova tentativa após timeout do transporte.
  if (entradaIdempotente(e)) {
    const { count } = await prisma.lead_evento.createMany({
      data: [{
        lead_id: lead.id, tipo: e.tipo, origem: e.origem,
        ocorrido_em: e.ocorrido_em ?? new Date(), chave_externa: e.chave_externa,
        dados: (e.dados ?? {}) as Prisma.InputJsonValue,
      }],
      skipDuplicates: true,
    })
    return { ok: true, lead_id: lead.id, gravado: count === 1 }
  }

  const gravado = await prisma.$transaction(async tx => {
    const lead_id = lead.id
    await tx.$queryRaw`SELECT id FROM lead WHERE id = ${lead_id} FOR UPDATE`
    const ocorrido_em = e.ocorrido_em ?? new Date()
    const dados = { ...e.dados }
    let tipo = e.tipo
    let orcamento_id = e.orcamento_id
    if (tipo === "PROPOSTA_ENVIADA") {
      const local = new Date(+ocorrido_em - 10800000)
      const opcoes = await tx.orcamento.findMany({
        where: { lead_id, excluido: false, status: "ABERTO", ...(orcamento_id ? { id: orcamento_id } : {
          data_criacao: { lte: local, gte: new Date(+local - 14 * 86400000) },
        }) }, take: 2, select: { id: true },
      })
      if (opcoes.length === 1 && (orcamento_id || dados.pdf_confirmado === true)) {
        orcamento_id = opcoes[0].id
        dados.revisao = 1 + await tx.lead_evento.count({ where: { lead_id, orcamento_id, tipo } })
      } else {
        tipo = "PROPOSTA_PENDENTE"
        orcamento_id = undefined
      }
    }
    const ok = await gravarEvento(tx, { lead_id, tipo, origem: e.origem, ocorrido_em,
      chave_externa: e.chave_externa, orcamento_id, dados })
    if (ok && tipo === "FOLLOWUP_PULADO" && dados.decisao === "pular") {
      const motivo = sugestaoPerda(dados.razao)
      if (motivo) await gravarEvento(tx, { lead_id, tipo: "SUGESTAO_PERDA", origem: "gd",
        ocorrido_em, dados: { motivo, detalhe: dados.razao },
        chave_externa: `sugestao:${lead_id}:${+ocorrido_em}` })
    }
    return ok
  })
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
 * Lead do orçamento: apenas um candidato do mesmo cliente ou do mesmo telefone,
 * aberto nos 180 dias antes do orçamento (com 1 dia de folga para depois).
 */
export async function leadDoOrcamento(tx: Tx, orcamento: { cliente_id: number; criado_em: Date }) {
  const cliente = await tx.cliente.findUnique({
    where: { id: orcamento.cliente_id },
    select: { telefone_e164: true },
  })
  const telefones = variantesTelefone(cliente?.telefone_e164)
  const desde = new Date(orcamento.criado_em.getTime() - JANELA_ORCAMENTO_DIAS * 24 * 60 * 60 * 1000)

  const candidatos = await tx.lead.findMany({
    where: {
      OR: [{ cliente_id: orcamento.cliente_id }, ...(telefones.length ? [{ telefone: { in: telefones } }] : [])],
      primeiro_contato_em: { gte: desde, lte: new Date(orcamento.criado_em.getTime() + 24 * 60 * 60 * 1000) },
    },
    take: 2,
    select: { id: true, cliente_id: true },
  })
  const [unico] = candidatos
  return candidatos.length === 1 && (!unico.cliente_id || unico.cliente_id === orcamento.cliente_id) ? unico : null
}

/**
 * Liga o orçamento ao lead e grava ORCAMENTO_CRIADO. Roda depois que o
 * orçamento foi salvo: se falhar, o orçamento continua salvo.
 */
export async function ligarOrcamentoAoLead(orcamentoId: number): Promise<number | null> {
  return prisma.$transaction(tx => vincular(tx, orcamentoId))
}

async function vincular(tx: Tx, orcamentoId: number, dados?: Record<string, unknown>): Promise<number | null> {
    await tx.$queryRaw`SELECT id FROM orcamento WHERE id = ${orcamentoId} FOR UPDATE`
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
      dados,
      orcamento_id: orcamentoId,
    })
    return leadId
}

export const perfisComerciais = ["VENDEDOR", "GERENTE", "ADMIN"]

export async function vendedorAtivo(tx: Tx, vendedorId: unknown) {
  if (typeof vendedorId !== "number" || !Number.isSafeInteger(vendedorId) || vendedorId < 1 || vendedorId > 2147483647) return null
  return tx.user.findFirst({
    where: { id: vendedorId, is_active: true, roles: { some: { role: { name: { in: perfisComerciais } } } } },
    select: { name: true, id: true },
  })
}

export async function registrarComercial(tx: Tx, orcamentoId: number, origem: unknown, vendedorId: unknown, usuario_id: number) {
  const vendedor = await vendedorAtivo(tx, vendedorId)
  if (!vendedor) throw new OrigemInvalida("Escolha um vendedor ativo.")
  if (typeof origem !== "string" || !Object.values(LeadOrigem).some(v => v === origem && v !== "NAO_INFORMADA"))
    throw new OrigemInvalida("Selecione a origem do cliente.")
  await tx.$queryRaw`SELECT id FROM orcamento WHERE id = ${orcamentoId} FOR UPDATE`
  const o = await tx.orcamento.findUniqueOrThrow({ where: { id: orcamentoId },
    select: { lead_id: true, cliente_id: true, data_criacao: true, cliente: { select: { telefone_e164: true, nome: true } } } })
  let leadId = o.lead_id
  if (!leadId) {
    const telefone = chaveTelefone(o.cliente.telefone_e164)
    if (!telefone) throw new OrigemInvalida("Confira o telefone do cliente antes de registrar a venda.")
    const criado = horaSpParaUtc(o.data_criacao)
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"lead:" + telefone}))::text`
    const candidato = await leadDoOrcamento(tx, { cliente_id: o.cliente_id, criado_em: criado })
    if (candidato) {
      leadId = candidato.id
      if (!candidato.cliente_id) await tx.lead.update({ where: { id: leadId }, data: { cliente_id: o.cliente_id } })
    } else {
      const outros = await tx.lead.count({ where: { OR: [{cliente_id:o.cliente_id},{telefone: { in: variantesTelefone(telefone) }}], primeiro_contato_em: { gte: new Date(criado.getTime() - JANELA_ORCAMENTO_DIAS * 86400000) } } })
      if (outros) throw new OrigemInvalida("Há mais de um atendimento possível. Confira o vínculo no Comercial.")
      leadId = (await tx.lead.create({ data: { telefone, nome: o.cliente.nome, cliente_id: o.cliente_id, origem: origem as LeadOrigem, primeiro_contato_em: criado } })).id
    }
    await tx.orcamento.update({ where: { id: orcamentoId, lead_id: null }, data: { lead_id: leadId } })
  }
  await tx.$queryRaw`SELECT id FROM lead WHERE id = ${leadId} FOR UPDATE`
  const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select:{origem:true,meta_ad_id:true,cliente_id:true} })
  if (lead.cliente_id && lead.cliente_id !== o.cliente_id) throw new OrigemInvalida("Confira o cliente vinculado no Comercial.")
  const conhecida = lead.meta_ad_id ? "ANUNCIO" : lead.origem
  if (conhecida !== "NAO_INFORMADA" && conhecida !== origem) throw new OrigemInvalida("A origem já está registrada. Reabra o formulário ou confira o Comercial.")
  const dados = { vendedor_id:vendedor.id, vendedor:vendedor.name, usuario_id, origem }
  if (lead.origem === "NAO_INFORMADA") {
    await tx.lead.update({where:{id:leadId},data:{origem:origem as LeadOrigem}})
    await gravarEvento(tx,{lead_id:leadId,tipo:"ORIGEM_CORRIGIDA",origem:"gd",ocorrido_em:new Date(),orcamento_id:orcamentoId,
      dados:{...dados, anterior:lead.origem, detalhe:"Origem confirmada no registro comercial."}})
  }
  await vincular(tx, orcamentoId, dados)
  return { leadId, dados }
}

/** O fechamento e o histórico são parte da mesma transação que cria a obra. */
export async function fecharNoFunil(tx: Tx, obraId: number, orcamentoId: number, origem: string | undefined, usuario_id: number, vendedorId?: number) {
  const {leadId,dados} = await registrarComercial(tx, orcamentoId, origem, vendedorId, usuario_id)
  await tx.orcamento.update({ where: { id: orcamentoId }, data: { status: "GANHO", perdido_em: null, motivo_perda_id: null, motivo_perda_detalhe: null } })
  await gravarEvento(tx, { lead_id: leadId, tipo: "OBRA_FECHADA", origem: "gd", ocorrido_em: new Date(),
    chave_externa: chaveDoGd.obraFechada(obraId), orcamento_id: orcamentoId, dados: { ...dados, obra_id: obraId } })
  return leadId
}

export class OrigemInvalida extends Error {}

export async function registrarObraFechada(obraId: number, orcamentoId: number, origem: string, usuario: number, vendedor: number) {
  return prisma.$transaction(tx => fecharNoFunil(tx, obraId, orcamentoId, origem, usuario, vendedor))
}

export async function cancelarNoFunil(tx: Tx, obraId: number, orcamentoId: number, usuario_id: number) {
  const o = await tx.orcamento.update({ where: { id: orcamentoId },
    data: { status: "ABERTO", lancado_obra: false, lancado_obra_em: null }, select: { lead_id: true } })
  if (!o.lead_id) return
  const lead_id = o.lead_id
  await tx.$queryRaw`SELECT id FROM lead WHERE id = ${lead_id} FOR UPDATE`
  await gravarEvento(tx, { lead_id, orcamento_id: orcamentoId, tipo: "OBRA_CANCELADA", origem: "gd",
    ocorrido_em: new Date(), chave_externa: `gd:obra:${obraId}:cancelada`, dados: { obra_id: obraId, usuario_id } })
  const ativa = await tx.orcamento.count({ where: { lead_id, obra: { isNot: null } } })
  await tx.lead.update({ where: { id: lead_id }, data: { status: ativa ? "GANHO" : "ORCAMENTO" } })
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
