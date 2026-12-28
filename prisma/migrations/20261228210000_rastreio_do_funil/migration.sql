-- CreateTable
CREATE TABLE "pagina_evento" (
    "id" BIGSERIAL NOT NULL,
    "visita_id" VARCHAR(40) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "ocorrido_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dados" JSONB,

    CONSTRAINT "pagina_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meta_gasto_dia" (
    "dia" DATE NOT NULL,
    "ad_id" VARCHAR(40) NOT NULL,
    "ad_nome" VARCHAR(255) NOT NULL,
    "adset_id" VARCHAR(40),
    "adset_nome" VARCHAR(255),
    "campanha_id" VARCHAR(40),
    "campanha_nome" VARCHAR(255),
    "gasto" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "impressoes" INTEGER NOT NULL DEFAULT 0,
    "cliques" INTEGER NOT NULL DEFAULT 0,
    "conversas" INTEGER NOT NULL DEFAULT 0,
    "pedidos" INTEGER NOT NULL DEFAULT 0,
    "atualizado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meta_gasto_dia_pkey" PRIMARY KEY ("dia","ad_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pagina_evento_visita_id_tipo_key" ON "pagina_evento"("visita_id", "tipo");

-- CreateIndex
CREATE INDEX "pagina_evento_tipo_ocorrido_em_idx" ON "pagina_evento"("tipo", "ocorrido_em");

-- CreateIndex
CREATE INDEX "meta_gasto_dia_ad_id_idx" ON "meta_gasto_dia"("ad_id");

-- Leituras prontas para análise. Só views: nada aqui guarda dado.
-- O Prisma não olha este schema. Para mudar o tipo de uma coluna usada aqui,
-- apague a view e crie de novo na mesma migração.
CREATE SCHEMA IF NOT EXISTS dados;

-- Um lead por linha, com a hora em que chegou a cada etapa. Quem pediu na página
-- conta para o anúncio do pedido, mesmo se antes tinha clicado em outro, e só com
-- os dados, o orçamento e a obra que vieram depois do pedido.
CREATE VIEW dados.funil_lead AS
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
    min(ocorrido_em) FILTER (WHERE tipo = 'OBRA_FECHADA' AND ocorrido_em >= coalesce(f.pedido_em, '-infinity')) AS obra_em,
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
) o ON true
LEFT JOIN public.motivo_perda mp ON mp.id = l.motivo_perda_id;

-- Uma linha por follow-up enviado. A resposta vale se vier em até 24 h e antes
-- do follow-up seguinte. Orçamento e obra vão para o último follow-up antes deles.
CREATE VIEW dados.followup AS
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
  SELECT coalesce(bool_or(tipo = 'ORCAMENTO_CRIADO'), false) AS orcou, coalesce(bool_or(tipo = 'OBRA_FECHADA'), false) AS fechou
  FROM public.lead_evento
  WHERE lead_id = s.lead_id AND tipo IN ('ORCAMENTO_CRIADO', 'OBRA_FECHADA')
    AND ocorrido_em > s.enviado_em AND ocorrido_em < coalesce(s.proximo_em, 'infinity')
) d ON true;

-- Qual follow-up funciona melhor. Só conta quem já teve o prazo para responder.
CREATE VIEW dados.followup_resumo AS
SELECT motivo, etapa, count(*) AS enviados,
  count(*) FILTER (WHERE respondeu) AS responderam,
  round(100.0 * count(*) FILTER (WHERE respondeu) / count(*), 1) AS pct_resposta,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY horas_ate_resposta))::numeric, 1) AS horas_mediana,
  count(*) FILTER (WHERE orcou) AS orcaram,
  count(*) FILTER (WHERE fechou) AS fecharam
FROM dados.followup WHERE prazo_encerrado
GROUP BY motivo, etapa;

-- Uma linha por visita à página, com o ponto até onde a pessoa foi.
CREATE VIEW dados.pagina_visita AS
SELECT v.*, f.lead_id, g.qualificado, g.dados_em, g.orcamento_em, g.obra_em
FROM (
  SELECT visita_id,
    min(ocorrido_em) AS chegou_em,
    (jsonb_agg(dados) FILTER (WHERE tipo = 'VISITA'))->0->>'ad_id' AS ad_id,
    (jsonb_agg(dados) FILTER (WHERE tipo = 'VISITA'))->0->>'utm_content' AS criativo,
    (jsonb_agg(dados) FILTER (WHERE tipo = 'VISITA'))->0->>'utm_term' AS posicionamento,
    (jsonb_agg(dados) FILTER (WHERE tipo = 'VISITA'))->0->>'aparelho' AS aparelho,
    bool_or(tipo = 'MEDIDA') AS medida,
    -- Quem respondeu também viu o formulário, mesmo se esse aviso se perdeu.
    bool_or(tipo IN ('FORMULARIO', 'TIPO', 'CIDADE_PRAZO', 'PEDIDO')) AS formulario,
    bool_or(tipo = 'TIPO') AS tipo,
    bool_or(tipo = 'CIDADE_PRAZO') AS cidade_prazo,
    bool_or(tipo = 'PEDIDO') AS pedido,
    bool_or(tipo = 'OBRIGADO') AS obrigado,
    bool_or(tipo = 'WHATSAPP') AS whatsapp,
    bool_or(tipo = 'ENVIO_FALHOU') AS envio_falhou,
    bool_or(tipo = 'DEPOIMENTO') AS depoimento,
    bool_or(tipo = 'VIDEO_COM_SOM') AS video_com_som
  FROM public.pagina_evento GROUP BY visita_id
) v
LEFT JOIN LATERAL (
  SELECT lead_id FROM public.lead_evento
  WHERE tipo = 'FORMULARIO_ENVIADO' AND dados->>'visita_id' = v.visita_id
  ORDER BY ocorrido_em DESC LIMIT 1
) f ON true
LEFT JOIN dados.funil_lead g ON g.lead_id = f.lead_id;

-- Qual criativo funciona melhor: do gasto à obra, por anúncio.
CREATE VIEW dados.criativo AS
WITH gasto AS (
  SELECT ad_id, (array_agg(ad_nome ORDER BY dia DESC))[1] AS nome, (array_agg(campanha_nome ORDER BY dia DESC))[1] AS campanha,
    sum(gasto) AS gasto, sum(impressoes) AS impressoes, sum(cliques) AS cliques, min(dia) AS de, max(dia) AS ate
  FROM public.meta_gasto_dia GROUP BY ad_id
), leads AS (
  SELECT ad_id, max(criativo) AS nome, count(*) AS leads,
    count(*) FILTER (WHERE canal = 'pagina') AS pedidos_pagina,
    count(*) FILTER (WHERE qualificado) AS qualificados,
    count(*) FILTER (WHERE dados_em IS NOT NULL) AS deram_dados,
    count(*) FILTER (WHERE orcamento_em IS NOT NULL) AS orcados,
    count(*) FILTER (WHERE obra_em IS NOT NULL) AS obras,
    sum(valor_obras) AS valor_obras
  FROM dados.funil_lead WHERE ad_id IS NOT NULL GROUP BY ad_id
), visitas AS (
  SELECT ad_id, count(*) AS visitas FROM dados.pagina_visita WHERE ad_id IS NOT NULL GROUP BY ad_id
)
SELECT ad_id, coalesce(g.nome, l.nome) AS criativo, g.campanha, g.de, g.ate, g.gasto, g.impressoes, g.cliques,
  coalesce(v.visitas, 0) AS visitas, coalesce(l.leads, 0) AS leads, coalesce(l.pedidos_pagina, 0) AS pedidos_pagina,
  coalesce(l.qualificados, 0) AS qualificados, coalesce(l.deram_dados, 0) AS deram_dados,
  coalesce(l.orcados, 0) AS orcados, coalesce(l.obras, 0) AS obras, l.valor_obras,
  round(g.gasto / nullif(l.leads, 0), 2) AS custo_por_lead,
  round(g.gasto / nullif(l.orcados, 0), 2) AS custo_por_orcado,
  round(g.gasto / nullif(l.obras, 0), 2) AS custo_por_obra
FROM gasto g FULL JOIN leads l USING (ad_id) FULL JOIN visitas v USING (ad_id);

-- A ligação visita → pedido procura pelo id dentro do evento.
CREATE INDEX "lead_evento_visita_idx" ON "lead_evento" ((dados->>'visita_id')) WHERE tipo = 'FORMULARIO_ENVIADO';
