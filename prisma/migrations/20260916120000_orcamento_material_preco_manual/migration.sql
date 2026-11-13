-- Preço de madeira digitado à mão não pode ser sobrescrito pela tabela do fornecedor.
-- Sem essa marca o app não distingue "preço veio do catálogo" de "preço foi negociado",
-- e a sincronização ao abrir o orçamento apagava o valor digitado.
ALTER TABLE "orcamento_material" ADD COLUMN "preco_manual" BOOLEAN NOT NULL DEFAULT false;
