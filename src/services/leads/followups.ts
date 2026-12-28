// Regra dos follow-ups ao cliente que dependem da linha do tempo do lead.
// O follow-up das medidas (IA ainda atendendo) continua no n8n, pelo Redis.
//
// fechamento: recebeu a proposta (PROPOSTA_ENVIADA) e ficou calado.
//   3 lembretes: 2, 3 e 5 dias de silêncio (2, 5 e 10 dias depois da proposta).
// equipe: o Edson foi pausado (IA_PAUSADA), a equipe conversa e o cliente sumiu.
//   2 lembretes: 1 e 3 dias de silêncio. Não entra quando a vez é da equipe
//   (dados coletados e orçamento ainda não feito: isso é o aviso interno).
//
// O silêncio conta da última coisa que aconteceu (proposta ou pausa, resposta
// do cliente, lembrete). O n8n ainda confere no Chatwoot que a última
// mensagem é da GD antes de mandar.

export type MotivoFollowup = "fechamento" | "equipe"

export type EventoLinha = {
  tipo: string
  ocorrido_em: Date
  dados?: unknown
}

export type Followup = {
  motivo: MotivoFollowup
  etapa: number
  total_etapas: number
  /** Horas de silêncio que esta etapa pede. */
  espera_h: number
  /** Início do acompanhamento (proposta ou pausa). */
  desde: Date
  /** Última atividade conhecida (base do silêncio). */
  ultima_atividade: Date
  horas_parado: number
}

export const REGRAS: Record<MotivoFollowup, { esperasH: number[]; maxDias: number }> = {
  fechamento: { esperasH: [48, 72, 120], maxDias: 30 },
  equipe: { esperasH: [24, 72], maxDias: 15 },
}

/** Depois de um ESPERAR da IA (cliente avisou que responde depois). */
export const ESPERA_ADIADO_H = 48

const H = 3600e3

function motivoDe(dados: unknown): string | undefined {
  if (dados && typeof dados === "object" && "motivo" in dados) {
    const m = (dados as { motivo?: unknown }).motivo
    return typeof m === "string" ? m : undefined
  }
  return undefined
}

function decisaoDe(dados: unknown): string | undefined {
  if (dados && typeof dados === "object" && "decisao" in dados) {
    const d = (dados as { decisao?: unknown }).decisao
    return typeof d === "string" ? d : undefined
  }
  return undefined
}

function ultimo(eventos: EventoLinha[], filtro: (e: EventoLinha) => boolean): EventoLinha | undefined {
  let achado: EventoLinha | undefined
  for (const e of eventos) if (filtro(e) && (!achado || e.ocorrido_em >= achado.ocorrido_em)) achado = e
  return achado
}

/**
 * Próximo follow-up do lead agora, ou null. `eventos` pode vir em qualquer
 * ordem; `status` é o status atual do lead.
 */
export function proximoFollowup(status: string, eventos: EventoLinha[], agora: Date): Followup | null {
  if (status === "GANHO" || status === "PERDIDO") return null
  if (eventos.some((e) => e.tipo === "OBRA_FECHADA")) return null

  const proposta = ultimo(eventos, (e) => e.tipo === "PROPOSTA_ENVIADA")
  const pausa = ultimo(eventos, (e) => e.tipo === "IA_PAUSADA")

  let motivo: MotivoFollowup
  let desde: Date
  if (proposta) {
    motivo = "fechamento"
    desde = proposta.ocorrido_em
  } else if (pausa) {
    motivo = "equipe"
    desde = pausa.ocorrido_em
    // A vez é da equipe: dados coletados depois da pausa e nenhum orçamento ainda.
    const dados = ultimo(eventos, (e) => e.tipo === "DADOS_COLETADOS")
    const orcamento = ultimo(eventos, (e) => e.tipo === "ORCAMENTO_CRIADO")
    if (dados && dados.ocorrido_em.getTime() >= desde.getTime() - H && (!orcamento || orcamento.ocorrido_em < dados.ocorrido_em)) {
      return null
    }
  } else {
    return null
  }

  // Uma importação, intervenção ou nova versão do orçamento nunca inicia cobrança.
  const interrupcao = ultimo(eventos, (e) => [
    "RECUPERADO", "REATIVADO", "PERDIDO", "VISITA_AGENDADA", "AGUARDANDO_FECHAMENTO",
    "OBRA_CANCELADA", "PROPOSTA_PENDENTE", "ORCAMENTO_CRIADO", "CONTRATO_ASSINADO",
    "ENTRADA_RECEBIDA", "CONTRATO_ENVIADO", "PROXIMA_ACAO",
  ].includes(e.tipo))
  if (interrupcao && interrupcao.ocorrido_em >= desde) return null
  if (!proposta && status === "ORCAMENTO") return null

  const regra = REGRAS[motivo]
  if (agora.getTime() - desde.getTime() > regra.maxDias * 24 * H) return null

  const depois = eventos.filter((e) => e.ocorrido_em >= desde)
  const lembretes = depois.filter((e) => e.tipo === "LEMBRETE_ENVIADO" && motivoDe(e.dados) === motivo)
  const pulos = depois.filter((e) => e.tipo === "FOLLOWUP_PULADO" && motivoDe(e.dados) === motivo)

  // A IA leu a conversa e disse para não insistir.
  if (pulos.some((p) => decisaoDe(p.dados) === "pular")) return null

  const etapa = lembretes.length + 1
  if (etapa > regra.esperasH.length) return null

  const resposta = ultimo(depois, (e) => e.tipo === "CLIENTE_RESPONDEU")
  const ultLembrete = ultimo(lembretes, () => true)
  const base = [desde, resposta?.ocorrido_em, ultLembrete?.ocorrido_em]
    .filter((d): d is Date => d instanceof Date)
    .reduce((a, b) => (b > a ? b : a))

  const parado = agora.getTime() - base.getTime()
  const esperaH = regra.esperasH[etapa - 1]
  if (parado < esperaH * H) return null

  // Cliente avisou que responde depois: espera antes de tentar de novo.
  const adiado = ultimo(pulos, (p) => decisaoDe(p.dados) === "esperar")
  if (adiado && adiado.ocorrido_em > base && agora.getTime() - adiado.ocorrido_em.getTime() < ESPERA_ADIADO_H * H) {
    return null
  }

  return {
    motivo,
    etapa,
    total_etapas: regra.esperasH.length,
    espera_h: esperaH,
    desde,
    ultima_atividade: base,
    horas_parado: Math.round(parado / H),
  }
}
