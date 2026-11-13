-- Estúdio de orçamento: o desenho da coberta (apoios, medidas e parâmetros) fica junto do orçamento.
-- Nulo em todo orçamento feito pela tela comum.
ALTER TABLE "orcamento" ADD COLUMN "projeto" JSONB;
