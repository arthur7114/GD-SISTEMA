export const rotulos = {
  PROPOSTA_ENVIADA: "Confirmar envio de proposta",
  PROXIMA_ACAO: "Definir próxima ação",
  ATENDIMENTO_INICIADO: "Iniciar atendimento",
  AGUARDANDO_CLIENTE: "Aguardar cliente",
  VISITA_AGENDADA: "Agendar visita",
  AGUARDANDO_FECHAMENTO: "Aguardar fechamento",
  PERDIDO: "Registrar perda",
  REATIVADO: "Reativar atendimento",
  ORIGEM_CORRIGIDA: "Informar origem",
  ORCAMENTO_CRIADO: "Vincular orçamento",
  CONTRATO_ENVIADO: "Confirmar envio do contrato",
  CONTRATO_ASSINADO: "Confirmar assinatura",
} as const

export type Acao = keyof typeof rotulos
export const origens = {
  ORGANICO: "Orgânico",
  INDICACAO: "Indicação",
  CLIENTE_ANTIGO: "Cliente antigo",
  ANUNCIO: "Anúncio",
  OUTRO: "Outro",
  NAO_INFORMADA: "Sem origem",
}
export const porOrcamento = ["PROPOSTA_ENVIADA", "ORCAMENTO_CRIADO", "CONTRATO_ENVIADO", "CONTRATO_ASSINADO"]
export function campo(json: unknown, chave: string) {
  if (!json || typeof json !== "object") return ""
  const texto = (json as Record<string, unknown>)[chave]
  return typeof texto === "string" ? texto : ""
}
export function horario(data: Date | string) {
  return new Date(data).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" })
}
