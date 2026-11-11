-- CreateEnum
CREATE TYPE "LeadOrigem" AS ENUM ('ANUNCIO', 'ORGANICO', 'INDICACAO', 'CLIENTE_ANTIGO', 'OUTRO', 'NAO_INFORMADA');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NOVO', 'EM_ATENDIMENTO', 'ORCAMENTO', 'GANHO', 'PERDIDO');

-- CreateEnum
CREATE TYPE "OrcamentoStatus" AS ENUM ('ABERTO', 'GANHO', 'PERDIDO');

-- AlterTable
ALTER TABLE "cliente" ADD COLUMN     "chatwoot_contact_id" INTEGER,
ADD COLUMN     "telefone_e164" VARCHAR(20);

-- AlterTable
ALTER TABLE "orcamento" ADD COLUMN     "lead_id" INTEGER,
ADD COLUMN     "motivo_perda_detalhe" TEXT,
ADD COLUMN     "motivo_perda_id" INTEGER,
ADD COLUMN     "perdido_em" TIMESTAMP(3),
ADD COLUMN     "status" "OrcamentoStatus" NOT NULL DEFAULT 'ABERTO';

-- CreateTable
CREATE TABLE "motivo_perda" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "motivo_perda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead" (
    "id" SERIAL NOT NULL,
    "telefone" VARCHAR(20) NOT NULL,
    "nome" VARCHAR(150),
    "cidade_id" INTEGER,
    "bairro" VARCHAR(100),
    "origem" "LeadOrigem" NOT NULL DEFAULT 'NAO_INFORMADA',
    "origem_detalhe" VARCHAR(255),
    "anuncio_post_url" VARCHAR(500),
    "anuncio_titulo" VARCHAR(255),
    "meta_ad_id" VARCHAR(40),
    "meta_adset_id" VARCHAR(40),
    "meta_campaign_id" VARCHAR(40),
    "ctwa_clid" VARCHAR(255),
    "chatwoot_contact_id" INTEGER,
    "chatwoot_conversation_id" INTEGER,
    "status" "LeadStatus" NOT NULL DEFAULT 'NOVO',
    "motivo_perda_id" INTEGER,
    "motivo_perda_detalhe" TEXT,
    "perdido_em" TIMESTAMP(3),
    "cliente_id" INTEGER,
    "primeiro_contato_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "motivo_perda_nome_key" ON "motivo_perda"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "lead_chatwoot_conversation_id_key" ON "lead"("chatwoot_conversation_id");

-- CreateIndex
CREATE INDEX "lead_telefone_idx" ON "lead"("telefone");

-- CreateIndex
CREATE INDEX "lead_status_idx" ON "lead"("status");

-- CreateIndex
CREATE INDEX "lead_origem_idx" ON "lead"("origem");

-- CreateIndex
CREATE INDEX "lead_meta_campaign_id_idx" ON "lead"("meta_campaign_id");

-- CreateIndex
CREATE INDEX "lead_meta_ad_id_idx" ON "lead"("meta_ad_id");

-- CreateIndex
CREATE INDEX "lead_cliente_id_idx" ON "lead"("cliente_id");

-- CreateIndex
CREATE INDEX "lead_primeiro_contato_em_idx" ON "lead"("primeiro_contato_em" DESC);

-- CreateIndex
CREATE INDEX "idx_cliente_telefone_e164" ON "cliente"("telefone_e164");

-- CreateIndex
CREATE INDEX "idx_cliente_chatwoot_contact_id" ON "cliente"("chatwoot_contact_id");

-- CreateIndex
CREATE INDEX "idx_orcamento_lead_id" ON "orcamento"("lead_id");

-- CreateIndex
CREATE INDEX "idx_orcamento_status" ON "orcamento"("status");

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_cidade_id_fkey" FOREIGN KEY ("cidade_id") REFERENCES "cidades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_motivo_perda_id_fkey" FOREIGN KEY ("motivo_perda_id") REFERENCES "motivo_perda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead" ADD CONSTRAINT "lead_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_motivo_perda_id_fkey" FOREIGN KEY ("motivo_perda_id") REFERENCES "motivo_perda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===== Dados iniciais (escritos à mão) =====

-- Motivos de perda. Lista proposta; editar na tabela, sem migração.
INSERT INTO "motivo_perda" ("nome", "ordem") VALUES
  ('Preço', 10),
  ('Fora da área de atendimento', 20),
  ('Sumiu / sem resposta', 30),
  ('Fechou com concorrente', 40),
  ('Adiou / sem previsão', 50),
  ('Não era cliente (curioso ou spam)', 60),
  ('Outro', 90)
ON CONFLICT ("nome") DO NOTHING;

-- Orçamento que virou obra é GANHO.
UPDATE "orcamento" o
SET "status" = 'GANHO'
WHERE o."status" <> 'GANHO'
  AND (o."lancado_obra" = true OR EXISTS (SELECT 1 FROM "obras" ob WHERE ob."orcamento_id" = o."id"));

-- Telefone do cliente normalizado: só dígitos, com DDI 55.
-- 10 ou 11 dígitos = DDD + número; 12 ou 13 começando com 55 = já tem DDI. O resto fica nulo.
UPDATE "cliente" c
SET "telefone_e164" = n.e164
FROM (
  SELECT id,
    CASE
      WHEN length(d) IN (10, 11) THEN '55' || d
      WHEN length(d) IN (12, 13) AND d LIKE '55%' THEN d
      ELSE NULL
    END AS e164
  FROM (SELECT id, regexp_replace(coalesce("telefone", ''), '\D', '', 'g') AS d FROM "cliente") x
) n
WHERE n.id = c.id AND n.e164 IS NOT NULL;
