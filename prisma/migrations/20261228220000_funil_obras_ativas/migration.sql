-- Manter o histórico, contar só a obra ainda existente.
BEGIN;
CREATE OR REPLACE VIEW dados.funil_lead AS
SELECT
  l.id AS lead_id,
  (l.primeiro_contato_em AT TIME ZONE 'UTC') AS chegou_em,
  CASE
    WHEN f.lead_id IS NOT NULL THEN 'pagina'
    WHEN l.meta_ad_id IS NOT NULL OR l.origem = 'ANUNCIO' THEN 'anuncio_whatsapp'
    ELSE lower(l.origem::text)
  END AS canal,
  a.ad_id,
  coalesce(m.ad_nome, f.dados->>'utm_content', CASE WHEN f.lead_id IS NULL THEN l.anuncio_titulo END) AS criativo,
  m.campanha_nome AS campanha,
  f.dados->>'utm_term' AS posicionamento,
  f.dados->>'visita_id' AS visita_id,
  (f.dados->>'qualificado')::boolean AS qualificado,
  f.pedido_em,
  e.conversa_em, e.respondeu_em, e.dados_em, e.equipe_em, e.orcamento_em, e.proposta_em, e.obra_em,
  e.respostas, e.lembretes,
  l.status::text AS status,
  l.perdido_em,
  mp.nome AS motivo_perda,
  mp.grupo::text AS grupo_perda,
  CASE WHEN e.obra_em IS NOT NULL THEN o.valor_obras END AS valor_obras
FROM public.lead l
-- Primeiro pedido na página: é ele que diz de onde a pessoa veio.
LEFT JOIN LATERAL (
  SELECT lead_id, dados, ocorrido_em AS pedido_em
  FROM public.lead_evento
  WHERE lead_id = l.id AND tipo = 'FORMULARIO_ENVIADO'
  ORDER BY ocorrido_em LIMIT 1
) f ON true
CROSS JOIN LATERAL (
  SELECT CASE WHEN f.lead_id IS NULL THEN l.meta_ad_id
    WHEN f.dados->>'ad_id' ~ '^[0-9]{5,40}$' THEN f.dados->>'ad_id' END AS ad_id
) a
LEFT JOIN LATERAL (
  SELECT
    min(ocorrido_em) FILTER (WHERE tipo = 'CONVERSA_ABERTA') AS conversa_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'CLIENTE_RESPONDEU') AS respondeu_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'DADOS_COLETADOS' AND ocorrido_em >= coalesce(f.pedido_em, '-infinity')) AS dados_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'IA_PAUSADA') AS equipe_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'ORCAMENTO_CRIADO' AND ocorrido_em >= coalesce(f.pedido_em, '-infinity')) AS orcamento_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'PROPOSTA_ENVIADA' AND ocorrido_em >= coalesce(f.pedido_em, '-infinity')) AS proposta_em,
    min(ocorrido_em) FILTER (WHERE tipo = 'OBRA_FECHADA'
      AND EXISTS (SELECT 1 FROM public.obras b WHERE b.orcamento_id=lead_evento.orcamento_id
        AND lead_evento.chave_externa='gd:obra:' || b.id || ':fechada')
      AND ocorrido_em >= coalesce(f.pedido_em, '-infinity')) AS obra_em,
    count(*) FILTER (WHERE tipo = 'CLIENTE_RESPONDEU') AS respostas,
    count(*) FILTER (WHERE tipo = 'LEMBRETE_ENVIADO') AS lembretes
  FROM public.lead_evento WHERE lead_id = l.id
) e ON true
LEFT JOIN LATERAL (
  SELECT ad_nome, campanha_nome FROM public.meta_gasto_dia
  WHERE ad_id = a.ad_id ORDER BY dia DESC LIMIT 1
) m ON true
LEFT JOIN LATERAL (
  SELECT sum(ob.valor_obra) AS valor_obras
  FROM public.orcamento oc JOIN public.obras ob ON ob.orcamento_id = oc.id
  WHERE oc.lead_id = l.id AND NOT oc.excluido
    AND EXISTS (SELECT FROM public.lead_evento ev WHERE ev.lead_id = l.id AND ev.tipo='OBRA_FECHADA'
      AND ev.chave_externa='gd:obra:' || ob.id || ':fechada'
      AND ev.ocorrido_em >= coalesce(f.pedido_em, '-infinity'))
) o ON true
LEFT JOIN public.motivo_perda mp ON mp.id = l.motivo_perda_id;

-- Uma linha por follow-up enviado. A resposta vale se vier em até 24 h e antes
-- do follow-up seguinte. Orçamento e obra vão para o último follow-up antes deles.
CREATE OR REPLACE VIEW dados.followup AS
WITH enviados AS (
  SELECT id, lead_id, ocorrido_em AS enviado_em, dados,
    lead(ocorrido_em) OVER (PARTITION BY lead_id ORDER BY ocorrido_em, id) AS proximo_em
  FROM public.lead_evento WHERE tipo = 'LEMBRETE_ENVIADO'
)
SELECT
  s.id AS evento_id, s.lead_id,
  s.dados->>'motivo' AS motivo,
  coalesce((s.dados->>'etapa')::int, 1) AS etapa,
  s.enviado_em,
  extract(isodow FROM s.enviado_em AT TIME ZONE 'America/Fortaleza')::int AS dia_semana,
  extract(hour FROM s.enviado_em AT TIME ZONE 'America/Fortaleza')::int AS hora,
  r.respondeu_em,
  round(extract(epoch FROM r.respondeu_em - s.enviado_em) / 3600.0, 1) AS horas_ate_resposta,
  r.respondeu_em IS NOT NULL AS respondeu,
  s.enviado_em < now() - interval '24 hours' OR r.respondeu_em IS NOT NULL OR s.proximo_em IS NOT NULL AS prazo_encerrado,
  d.orcou, d.fechou,
  s.dados->>'texto' AS texto
FROM enviados s
LEFT JOIN LATERAL (
  SELECT min(ocorrido_em) AS respondeu_em FROM public.lead_evento
  WHERE lead_id = s.lead_id AND tipo = 'CLIENTE_RESPONDEU' AND ocorrido_em > s.enviado_em
    AND ocorrido_em < least(s.enviado_em + interval '24 hours', coalesce(s.proximo_em, 'infinity'))
) r ON true
LEFT JOIN LATERAL (
  SELECT coalesce(bool_or(tipo = 'ORCAMENTO_CRIADO'), false) AS orcou, coalesce(bool_or(tipo = 'OBRA_FECHADA' AND EXISTS (
    SELECT 1 FROM public.obras b WHERE b.orcamento_id=lead_evento.orcamento_id
      AND lead_evento.chave_externa='gd:obra:' || b.id || ':fechada')), false) AS fechou
  FROM public.lead_evento
  WHERE lead_id = s.lead_id AND tipo IN ('ORCAMENTO_CRIADO', 'OBRA_FECHADA')
    AND ocorrido_em > s.enviado_em AND ocorrido_em < coalesce(s.proximo_em, 'infinity')
) d ON true;
COMMIT;
