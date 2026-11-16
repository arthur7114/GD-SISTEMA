import type { TipoEvento } from "@/services/leads/lead-eventos"

// Funil padrão da GD. A etapa é calculada da linha do tempo do lead
// (lead_evento) e espelhada no kanban do Chatwoot pelo n8n.

export const ETAPAS_FUNIL = [
  "LEAD",
  "AGUARDANDO_ORCAMENTO",
  "PROPOSTA_RECEBIDA",
  "NEGOCIACAO",
  "FECHADO",
  "PERDIDO",
] as const
export type EtapaFunil = (typeof ETAPAS_FUNIL)[number]

/** Nome da coluna no kanban do Chatwoot. O n8n acha a coluna por esse nome. */
export const NOME_ETAPA: Record<EtapaFunil, string> = {
  LEAD: "Lead / medidas",
  AGUARDANDO_ORCAMENTO: "Aguardando orçamento",
  PROPOSTA_RECEBIDA: "Proposta recebida",
  NEGOCIACAO: "Negociação",
  FECHADO: "Fechado",
  PERDIDO: "Perdido",
}

/** Eventos que mudam a etapa. Os outros não precisam ser lidos. */
export const TIPOS_DO_FUNIL: readonly TipoEvento[] = [
  "DADOS_COLETADOS",
  "IA_PAUSADA",
  "ORCAMENTO_CRIADO",
  "PROPOSTA_ENVIADA",
  "CLIENTE_RESPONDEU",
  "OBRA_FECHADA",
  "PERDIDO",
]

type StatusLead = "NOVO" | "EM_ATENDIMENTO" | "ORCAMENTO" | "GANHO" | "PERDIDO"
type Evento = { tipo: string; ocorrido_em: Date }

/**
 * Etapa atual do lead:
 * fechou (obra) > perdido > cliente respondeu depois da proposta (negociação)
 * > proposta ou orçamento criado > IA coletou os dados ou passou para a equipe
 * > lead capturando medidas.
 */
export function etapaDoFunil(status: StatusLead, eventos: Evento[]): EtapaFunil {
  const tem = (tipo: TipoEvento) => eventos.some((e) => e.tipo === tipo)

  if (status === "GANHO" || tem("OBRA_FECHADA")) return "FECHADO"
  if (status === "PERDIDO") return "PERDIDO"

  const propostas = eventos
    .filter((e) => e.tipo === "PROPOSTA_ENVIADA" || e.tipo === "ORCAMENTO_CRIADO")
    .map((e) => e.ocorrido_em.getTime())
  if (propostas.length) {
    const primeira = Math.min(...propostas)
    const respondeu = eventos.some((e) => e.tipo === "CLIENTE_RESPONDEU" && e.ocorrido_em.getTime() > primeira)
    return respondeu ? "NEGOCIACAO" : "PROPOSTA_RECEBIDA"
  }

  if (tem("DADOS_COLETADOS") || tem("IA_PAUSADA")) return "AGUARDANDO_ORCAMENTO"
  return "LEAD"
}
