import { z } from "zod"

// Linha do tempo do lead (tabela lead_evento). Cada fato de negócio vira uma
// linha na hora em que acontece; o status do lead é só o resumo.
// Desenho em docs/arquitetura/README.md.

const internos = [
  "VISITA_AGENDADA",
  "AGUARDANDO_CLIENTE",
  "AGUARDANDO_FECHAMENTO",
  "REATIVADO",
  "OBRA_CANCELADA",
  "ATENDIMENTO_INICIADO",
  "PROXIMA_ACAO",
  "ORIGEM_CORRIGIDA",
  "CONTRATO_ENVIADO",
  "CONTRATO_ASSINADO",
  "ENTRADA_RECEBIDA",
  "SUGESTAO_PERDA",
  "RECUPERADO",
] as const

export const TIPOS_EVENTO = [
  ...internos,
  "PROPOSTA_PENDENTE",
  "CONVERSA_ABERTA",
  "ANUNCIO_CLICADO",
  "FORMULARIO_ENVIADO",
  "DADOS_COLETADOS",
  "IA_PAUSADA",
  "ORCAMENTO_CRIADO",
  "PROPOSTA_ENVIADA",
  "LEMBRETE_ENVIADO",
  "FOLLOWUP_PULADO",
  "CLIENTE_RESPONDEU",
  "AVISO_EQUIPE",
  "OBRA_FECHADA",
  "PERDIDO",
  "AVALIACAO_IA",
] as const
export type TipoEvento = (typeof TIPOS_EVENTO)[number]

export const ORIGENS_EVENTO = [
  "ia",
  "followup",
  "pos_orcamento",
  "gd",
  "evolution",
  "chatwoot",
  "avaliacao",
  "aviso",
  "lp",
] as const
export type OrigemEvento = (typeof ORIGENS_EVENTO)[number]

/** Tipos que só o próprio GD grava; a API de integração recusa. */
export const TIPOS_SO_DO_GD: readonly TipoEvento[] = [...internos, "PERDIDO", "ORCAMENTO_CRIADO", "OBRA_FECHADA", "FORMULARIO_ENVIADO"]

type StatusLead = "NOVO" | "EM_ATENDIMENTO" | "ORCAMENTO" | "GANHO" | "PERDIDO"

const STATUS_DO_EVENTO: Partial<Record<TipoEvento, StatusLead>> = {
  DADOS_COLETADOS: "EM_ATENDIMENTO",
  IA_PAUSADA: "EM_ATENDIMENTO",
  ORCAMENTO_CRIADO: "ORCAMENTO",
  PROPOSTA_ENVIADA: "ORCAMENTO",
  OBRA_FECHADA: "GANHO",
  PERDIDO: "PERDIDO",
}

const ORDEM: Record<StatusLead, number> = { NOVO: 0, EM_ATENDIMENTO: 1, ORCAMENTO: 2, PERDIDO: 3, GANHO: 4 }

/**
 * Status do lead depois do evento. Só avança: um lembrete não volta um lead de
 * ORCAMENTO para EM_ATENDIMENTO. GANHO é final. PERDIDO sai com um avanço real
 * (o cliente voltou e recebeu orçamento ou fechou).
 */
export function proximoStatus(atual: StatusLead, tipo: TipoEvento): StatusLead | null {
  const alvo = STATUS_DO_EVENTO[tipo]
  if (!alvo || alvo === atual || atual === "GANHO") return null
  if (atual === "PERDIDO") return alvo === "ORCAMENTO" || alvo === "GANHO" ? alvo : null
  return ORDEM[alvo] > ORDEM[atual] ? alvo : null
}

const texto = (max: number) => z.string().trim().min(1).max(max)

export const eventoSchema = z
  .object({
    conversation_id: z.coerce.number().int().positive().optional(),
    lead_id: z.coerce.number().int().positive().optional(),
    tipo: z.enum(TIPOS_EVENTO),
    origem: z.enum(ORIGENS_EVENTO),
    ocorrido_em: z.coerce.date().optional(),
    chave_externa: texto(120).optional(),
    orcamento_id: z.coerce.number().int().positive().optional(),
    dados: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((e) => e.conversation_id || e.lead_id, { message: "informe conversation_id ou lead_id" })
  .refine((e) => !TIPOS_SO_DO_GD.includes(e.tipo), { message: "esse tipo é gravado pelo GD" })
  .refine((e) => JSON.stringify(e.dados ?? {}).length <= 20000, { message: "dados grandes demais" })

export type EventoInput = z.infer<typeof eventoSchema>

/** Lote de até 50 eventos ou um só. */
export const loteSchema = z.union([eventoSchema.transform((e) => [e]), z.array(eventoSchema).min(1).max(50)])

/** Chaves dos eventos que o GD grava, para não duplicar em nova tentativa. */
export const chaveDoGd = {
  orcamentoCriado: (orcamentoId: number) => `gd:orcamento:${orcamentoId}:criado`,
  obraFechada: (obraId: number) => `gd:obra:${obraId}:fechada`,
  formulario: (eventId: string) => `lp:${eventId}`,
}

/** Janela em que um orçamento ainda pertence ao lead do mesmo cliente. */
export const JANELA_ORCAMENTO_DIAS = 180

/** Entradas do 3078 que não mudam o status nem têm efeitos comerciais adicionais. */
export function entradaIdempotente(e: EventoInput): boolean {
  if (e.origem !== "ia" || !e.conversation_id || e.lead_id || e.orcamento_id) return false
  if (e.tipo === "CONVERSA_ABERTA") return e.chave_externa === `ia:${e.conversation_id}:aberta`
  return e.tipo === "CLIENTE_RESPONDEU" && /^ia:msg:[1-9]\d*$/.test(e.chave_externa ?? "")
}
