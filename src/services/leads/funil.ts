// O GD calcula a etapa. O Chatwoot espelha e mantém a coluna manual Visita Edson.
export const ETAPAS_FUNIL = [
  "LEAD", "EM_ATENDIMENTO", "AGUARDANDO_CLIENTE", "AGUARDANDO_ORCAMENTO",
  "ORCAMENTO_PRONTO", "PROPOSTA_ENVIADA", "NEGOCIACAO", "VISITA_TECNICA",
  "AGUARDANDO_FECHAMENTO", "FECHADO", "PERDIDO",
] as const
export type EtapaFunil = (typeof ETAPAS_FUNIL)[number]

export const NOME_ETAPA: Record<EtapaFunil, string> = {
  LEAD: "Novo lead",
  EM_ATENDIMENTO: "Em atendimento",
  AGUARDANDO_CLIENTE: "Aguardando cliente",
  AGUARDANDO_ORCAMENTO: "Aguardando orçamento",
  ORCAMENTO_PRONTO: "Orçamento pronto",
  PROPOSTA_ENVIADA: "Proposta enviada",
  NEGOCIACAO: "Negociação",
  VISITA_TECNICA: "Visita técnica",
  AGUARDANDO_FECHAMENTO: "Aguardando fechamento",
  FECHADO: "Fechado",
  PERDIDO: "Perdido",
}

export const TIPOS_DO_FUNIL = [
  "DADOS_COLETADOS", "IA_PAUSADA", "ORCAMENTO_CRIADO", "PROPOSTA_ENVIADA",
  "CLIENTE_RESPONDEU", "OBRA_FECHADA", "PERDIDO", "ATENDIMENTO_INICIADO",
  "AGUARDANDO_CLIENTE", "AGUARDANDO_FECHAMENTO", "VISITA_AGENDADA", "REATIVADO",
  "OBRA_CANCELADA", "PROXIMA_ACAO", "CONTRATO_ENVIADO", "CONTRATO_ASSINADO",
  "ENTRADA_RECEBIDA", "LEMBRETE_ENVIADO",
] as const

type StatusLead = "NOVO" | "EM_ATENDIMENTO" | "ORCAMENTO" | "GANHO" | "PERDIDO"
type Evento = { tipo: string; ocorrido_em: Date; orcamento_id?: number | null; dados?: unknown }

const acoes: Record<EtapaFunil, [string, string]> = {
  LEAD: ["Equipe", "Fazer o primeiro atendimento"],
  EM_ATENDIMENTO: ["Equipe", "Conferir os dados do pedido"],
  AGUARDANDO_CLIENTE: ["Cliente", "Enviar as informações solicitadas"],
  AGUARDANDO_ORCAMENTO: ["Equipe", "Elaborar orçamento"],
  ORCAMENTO_PRONTO: ["Equipe", "Conferir e enviar proposta"],
  PROPOSTA_ENVIADA: ["Cliente", "Avaliar proposta"],
  NEGOCIACAO: ["Equipe", "Responder à negociação"],
  VISITA_TECNICA: ["Equipe", "Realizar visita técnica"],
  AGUARDANDO_FECHAMENTO: ["Edson", "Confirmar fechamento"],
  FECHADO: ["Equipe", "Acompanhar obra"],
  PERDIDO: ["Equipe", "Sem ação comercial"],
}

function calcular(status: StatusLead, eventos: Evento[], visitadas?: Set<EtapaFunil>) {
  const obras = new Set<number | null>()
  let etapa: EtapaFunil = "LEAD"
  let proposta = -Infinity
  let manual: { responsavel: string; proximo: string } | undefined
  for (const e of [...eventos].sort((a, b) => a.ocorrido_em.getTime() - b.ocorrido_em.getTime())) {
    const dados = e.dados as Record<string, unknown> | null
    const anterior: string = etapa
    switch (e.tipo) {
      case "OBRA_FECHADA": obras.add(e.orcamento_id ?? null); break
      case "OBRA_CANCELADA": obras.delete(e.orcamento_id ?? null); break
      case "REATIVADO":
        etapa = "EM_ATENDIMENTO"
        proposta = -Infinity
        manual = undefined
        break
      case "ATENDIMENTO_INICIADO":
        if (etapa === "LEAD" || etapa === "AGUARDANDO_CLIENTE") etapa = "EM_ATENDIMENTO"
        break
      case "IA_PAUSADA":
        // Intervenção humana por si só não indica que o orçamento está pronto para elaborar.
        if (etapa === "LEAD") etapa = "EM_ATENDIMENTO"
        break
      case "AGUARDANDO_CLIENTE": etapa = "AGUARDANDO_CLIENTE"; break
      case "LEMBRETE_ENVIADO":
        if (dados?.motivo === "medidas" && ["LEAD", "EM_ATENDIMENTO"].includes(etapa)) etapa = "AGUARDANDO_CLIENTE"
        break
      case "DADOS_COLETADOS":
        if (["LEAD", "EM_ATENDIMENTO", "AGUARDANDO_CLIENTE"].includes(etapa)) etapa = "AGUARDANDO_ORCAMENTO"
        break
      case "ORCAMENTO_CRIADO":
        etapa = "ORCAMENTO_PRONTO"
        proposta = -Infinity
        break
      case "PROPOSTA_ENVIADA":
        etapa = "PROPOSTA_ENVIADA"
        proposta = e.ocorrido_em.getTime()
        break
      case "CLIENTE_RESPONDEU":
        if (Number.isFinite(proposta) && e.ocorrido_em.getTime() > proposta &&
          ["PROPOSTA_ENVIADA", "AGUARDANDO_CLIENTE"].includes(etapa)) etapa = "NEGOCIACAO"
        else if (etapa === "AGUARDANDO_CLIENTE") etapa = "EM_ATENDIMENTO"
        break
      case "VISITA_AGENDADA": etapa = "VISITA_TECNICA"; break
      case "AGUARDANDO_FECHAMENTO":
      case "CONTRATO_ENVIADO":
      case "CONTRATO_ASSINADO":
      case "ENTRADA_RECEBIDA": etapa = "AGUARDANDO_FECHAMENTO"; break
      case "PROXIMA_ACAO":
        if (typeof dados?.responsavel === "string" && typeof dados.proximo === "string" && dados.proximo.trim())
          manual = { responsavel: dados.responsavel, proximo: dados.proximo }
        break
    }
    visitadas?.add(etapa)
    if (etapa !== anterior) manual = undefined
  }
  if (status === "GANHO" || obras.size) etapa = "FECHADO"
  else if (status === "PERDIDO") etapa = "PERDIDO"
  else if (etapa === "LEAD" && status === "EM_ATENDIMENTO") etapa = "EM_ATENDIMENTO"
  const [responsavel, proximo] = acoes[etapa]
  const acao = manual && etapa !== "FECHADO" && etapa !== "PERDIDO" ? manual : { responsavel, proximo }
  return { etapa, acao }
}

export function etapaDoFunil(status: StatusLead, eventos: Evento[]): EtapaFunil {
  return calcular(status, eventos).etapa
}

export function proximaAcao(status: StatusLead, eventos: Evento[]) {
  return calcular(status, eventos).acao
}

// Conta uma passagem por etapa, inclusive quando a negociação volta ao orçamento.
export function percurso(status: StatusLead, eventos: Evento[], fechou: boolean) {
  const etapas = new Set<EtapaFunil>(["LEAD"])
  const semObra = eventos.filter(e => e.tipo !== "OBRA_FECHADA" && e.tipo !== "OBRA_CANCELADA")
  const atual = calcular(fechou ? "GANHO" : status === "GANHO" ? "ORCAMENTO" : status, semObra, etapas).etapa
  etapas.add(atual)
  if (eventos.some(e => e.tipo === "PERDIDO")) etapas.add("PERDIDO")
  return { atual, etapas }
}
