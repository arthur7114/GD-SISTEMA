import prisma from "@/lib/prisma"

// Leads que passaram os dados para o orçamento por WhatsApp (DADOS_COLETADOS)
// e ainda não receberam orçamento nem proposta. Lido pelo aviso do n8n.

export type OrcamentoAtrasado = {
  lead_id: number
  conversation_id: number | null
  nome: string | null
  telefone: string
  bairro: string | null
  cidade: string | null
  dados_em: Date
  horas_esperando: number
  ultimo_aviso_em: Date | null
}

export type OpcoesAtraso = {
  /** Horas desde os dados coletados para entrar na lista. */
  horas: number
  /** Não avisa de novo o mesmo lead antes deste intervalo. */
  intervaloAvisoHoras: number
  /** Desiste de avisar depois de tantos dias. */
  maxDias: number
}

export const OPCOES_PADRAO: OpcoesAtraso = { horas: 12, intervaloAvisoHoras: 24, maxDias: 7 }

export async function orcamentosAtrasados(op: OpcoesAtraso = OPCOES_PADRAO): Promise<OrcamentoAtrasado[]> {
  const linhas = await prisma.$queryRaw<
    Array<Omit<OrcamentoAtrasado, "horas_esperando"> & { horas_esperando: number | string }>
  >`
    WITH dados AS (
      SELECT DISTINCT ON (e.lead_id) e.lead_id, e.ocorrido_em AS dados_em
      FROM lead_evento e
      WHERE e.tipo = 'DADOS_COLETADOS'
        AND coalesce(e.dados->>'modo', 'whatsapp') = 'whatsapp'
      ORDER BY e.lead_id, e.ocorrido_em DESC
    )
    SELECT l.id AS lead_id,
           l.chatwoot_conversation_id AS conversation_id,
           l.nome,
           l.telefone,
           l.bairro,
           c.nome AS cidade,
           d.dados_em,
           round(extract(epoch FROM now() - d.dados_em) / 3600)::int AS horas_esperando,
           (SELECT max(a.ocorrido_em) FROM lead_evento a
             WHERE a.lead_id = l.id AND a.tipo = 'AVISO_EQUIPE' AND a.ocorrido_em >= d.dados_em) AS ultimo_aviso_em
    FROM dados d
    JOIN lead l ON l.id = d.lead_id
    LEFT JOIN cidades c ON c.id = l.cidade_id
    WHERE d.dados_em <= now() - make_interval(hours => ${op.horas}::int)
      AND d.dados_em >= now() - make_interval(days => ${op.maxDias}::int)
      AND l.status NOT IN ('GANHO', 'PERDIDO')
      -- Orçamento ou proposta depois dos dados (1 h de folga para o relógio do n8n).
      AND NOT EXISTS (
        SELECT 1 FROM lead_evento o
        WHERE o.lead_id = l.id
          AND o.tipo IN ('ORCAMENTO_CRIADO', 'PROPOSTA_ENVIADA')
          AND o.ocorrido_em >= d.dados_em - interval '1 hour'
      )
      AND NOT EXISTS (
        SELECT 1 FROM lead_evento a
        WHERE a.lead_id = l.id
          AND a.tipo = 'AVISO_EQUIPE'
          AND a.ocorrido_em > now() - make_interval(hours => ${op.intervaloAvisoHoras}::int)
      )
    ORDER BY d.dados_em
  `
  return linhas.map((l) => ({ ...l, horas_esperando: Number(l.horas_esperando) }))
}
