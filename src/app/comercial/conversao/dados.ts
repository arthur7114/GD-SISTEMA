import "server-only"
import { prisma } from "@/lib/prisma"
import { percurso, TIPOS_DO_FUNIL } from "@/services/leads/funil"
import { Prisma, type LeadStatus } from "@prisma/client"

type Linha = {
  id: number
  status: LeadStatus
  ad: string | null
  origem: string
  vendedor: string | null
  orcamentos: number
  receita: number
  obras: number
  proposta: boolean
  eventos: { tipo: string; instante: number; dados: { motivo?: string } }[]
}

export async function carregar(inicio: string, fim: string) {
  const intervalo = Prisma.sql`BETWEEN ${inicio}::date AND ${fim}::date`
  const [leads, gastos, fechamentos] = await prisma.$transaction(
    [
      prisma.$queryRaw<Linha[]>`
      SELECT l.id, l.status::text, f.ad_id ad, l.origem::text,
        coalesce(o.responsavel, ev.confirmado, u.name, ev.atendente) vendedor, o.orcamentos, o.obras, o.receita,
        f.proposta_em IS NOT NULL proposta, coalesce(ev.eventos,'[]'::jsonb) eventos
      FROM lead l JOIN dados.funil_lead f ON f.lead_id=l.id
      CROSS JOIN LATERAL (
        SELECT count(distinct q.id)::int orcamentos, count(b.id)::int obras,
          coalesce(sum(b.valor_obra)*100,0)::float8 receita,
          (array_agg(v.nome ORDER BY (b.id IS NOT NULL) DESC,q.data_criacao DESC,q.id DESC)
            FILTER (WHERE v.nome IS NOT NULL))[1] responsavel,
          (array_agg(q.created_by ORDER BY q.data_criacao,q.id) FILTER (WHERE q.created_by IS NOT NULL))[1] autor
        FROM orcamento q LEFT JOIN obras b ON b.orcamento_id=q.id
        LEFT JOIN LATERAL (
          SELECT e.dados->>'vendedor' nome FROM lead_evento e
          WHERE e.orcamento_id=q.id AND e.lead_id=q.lead_id AND e.dados->>'vendedor_id' IS NOT NULL
            AND (e.tipo='ORCAMENTO_CRIADO' OR (e.tipo='OBRA_FECHADA' AND e.dados->>'obra_id'=b.id::text))
          ORDER BY (e.tipo='OBRA_FECHADA') DESC,e.id DESC LIMIT 1
        ) v ON true
        WHERE q.lead_id=l.id AND NOT q.excluido
      ) o LEFT JOIN users u ON u.id=o.autor
      CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('tipo',e.tipo,'instante',extract(epoch from e.ocorrido_em)*1000,
          'dados',jsonb_build_object('motivo',e.dados->>'motivo')) ORDER BY e.ocorrido_em,e.id) eventos,
          (array_agg(nullif(e.dados->>'vendedor','') ORDER BY e.ocorrido_em DESC,e.id DESC)
            FILTER (WHERE e.tipo IN ('ATENDIMENTO_INICIADO','PROPOSTA_ENVIADA') AND e.dados->>'vendedor_id' IS NOT NULL))[1] confirmado,
          (array_agg(nullif(e.dados->>'vendedor','') ORDER BY e.ocorrido_em,e.id)
            FILTER (WHERE e.tipo IN ('ATENDIMENTO_INICIADO','PROPOSTA_ENVIADA') AND e.dados->>'vendedor' IS NOT NULL))[1] atendente
        FROM lead_evento e WHERE e.lead_id=l.id AND e.tipo IN (${Prisma.join([...TIPOS_DO_FUNIL])})
      ) ev
      WHERE l.primeiro_contato_em >= ${inicio}::date + interval '3 hours'
        AND l.primeiro_contato_em < ${fim}::date + interval '27 hours'`,
      prisma.$queryRaw<{ dia: string; ad: string; nome: string; centavos: number }[]>`
      SELECT dia::text, ad_id ad, ad_nome nome, (gasto*100)::int centavos
      FROM meta_gasto_dia WHERE dia ${intervalo} ORDER BY dia,ad_id`,
      prisma.$queryRaw<
        {
          id: number
          ad: string | null
          origem: string | null
          entrada: string | null
          lead: number | null
          anterior: boolean
        }[]
      >`
      SELECT b.id,f.ad_id ad,l.origem::text,(f.chegou_em AT TIME ZONE 'America/Fortaleza')::date::text entrada,l.id lead,
       EXISTS (SELECT FROM orcamento x WHERE x.cliente_id=o.cliente_id AND NOT x.excluido AND
       x.data_criacao < (f.chegou_em AT TIME ZONE 'America/Fortaleza')::date) anterior
      FROM obras b LEFT JOIN orcamento o ON o.id=b.orcamento_id
      LEFT JOIN lead l ON l.id=o.lead_id LEFT JOIN dados.funil_lead f ON f.lead_id=l.id
      WHERE b.data_criacao::date ${intervalo} ORDER BY b.id DESC`,
    ],
    { isolationLevel: "RepeatableRead" },
  )
  return {
    gastos,
    fechamentos,
    leads: leads.map(({ eventos, ...l }) => ({
      ...l,
      ...percurso(
        l.status,
        eventos.map((e) => ({ ...e, ocorrido_em: new Date(e.instante) })),
        l.obras > 0,
      ),
    })),
  }
}
