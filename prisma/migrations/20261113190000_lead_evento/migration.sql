-- CreateTable
CREATE TABLE "lead_evento" (
    "id" BIGSERIAL NOT NULL,
    "lead_id" INTEGER NOT NULL,
    "orcamento_id" INTEGER,
    "tipo" VARCHAR(40) NOT NULL,
    "origem" VARCHAR(40) NOT NULL,
    "ocorrido_em" TIMESTAMPTZ(6) NOT NULL,
    "chave_externa" VARCHAR(120),
    "dados" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lead_evento_chave_externa_key" ON "lead_evento"("chave_externa");

-- CreateIndex
CREATE INDEX "lead_evento_lead_id_ocorrido_em_idx" ON "lead_evento"("lead_id", "ocorrido_em");

-- CreateIndex
CREATE INDEX "lead_evento_tipo_ocorrido_em_idx" ON "lead_evento"("tipo", "ocorrido_em");

-- CreateIndex
CREATE INDEX "lead_evento_orcamento_id_idx" ON "lead_evento"("orcamento_id");

-- AddForeignKey
ALTER TABLE "lead_evento" ADD CONSTRAINT "lead_evento_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lead_evento" ADD CONSTRAINT "lead_evento_orcamento_id_fkey" FOREIGN KEY ("orcamento_id") REFERENCES "orcamento"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Telefone normalizado do cliente preenchido pelo banco, venha a escrita de
-- onde vier (cadastro, edição, orçamento com cliente novo). Mesma regra da
-- migração 20261111141048_base_de_leads: só dígitos, com DDI 55.
CREATE OR REPLACE FUNCTION cliente_telefone_e164() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    d text := regexp_replace(coalesce(NEW."telefone", ''), '\D', '', 'g');
BEGIN
    NEW."telefone_e164" := CASE
        WHEN length(d) IN (10, 11) THEN '55' || d
        WHEN length(d) IN (12, 13) AND d LIKE '55%' THEN d
        ELSE NULL
    END;
    RETURN NEW;
END
$$;

CREATE TRIGGER cliente_telefone_e164
BEFORE INSERT OR UPDATE OF "telefone" ON "cliente"
FOR EACH ROW EXECUTE FUNCTION cliente_telefone_e164();

-- Clientes criados depois da migração da base de leads ficaram sem o campo.
UPDATE "cliente" SET "telefone" = "telefone"
WHERE "telefone_e164" IS NULL AND "telefone" IS NOT NULL;
