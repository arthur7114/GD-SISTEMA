-- AlterTable
ALTER TABLE "fluxo_caixa_parametros" ADD COLUMN     "retirada_data_corte" DATE;

-- AlterTable
ALTER TABLE "obras" ADD COLUMN     "retirada_incluida_em" TIMESTAMP(6),
ADD COLUMN     "retirada_incluida_por" INTEGER;

-- CreateTable
CREATE TABLE "obra_fechamentos" (
    "id" SERIAL NOT NULL,
    "obra_id" INTEGER NOT NULL,
    "ajuste_reserva" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "ajuste_imposto" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "ajuste_motivo" TEXT,
    "snapshot" JSONB NOT NULL,
    "fechado_por" INTEGER NOT NULL,
    "fechado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reaberto_em" TIMESTAMP(3),
    "reaberto_por" INTEGER,
    "reaberto_motivo" TEXT,

    CONSTRAINT "obra_fechamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retiradas" (
    "id" SERIAL NOT NULL,
    "valor_total" DECIMAL(15,2) NOT NULL,
    "conta_pagar_id" INTEGER NOT NULL,
    "idempotency_key" VARCHAR(64) NOT NULL,
    "criado_por" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retiradas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retirada_itens" (
    "id" SERIAL NOT NULL,
    "retirada_id" INTEGER NOT NULL,
    "obra_id" INTEGER NOT NULL,
    "valor" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "retirada_itens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "obra_fechamentos_obra_id_key" ON "obra_fechamentos"("obra_id");

-- CreateIndex
CREATE UNIQUE INDEX "retiradas_conta_pagar_id_key" ON "retiradas"("conta_pagar_id");

-- CreateIndex
CREATE UNIQUE INDEX "retiradas_idempotency_key_key" ON "retiradas"("idempotency_key");

-- CreateIndex
CREATE INDEX "retirada_itens_obra_id_idx" ON "retirada_itens"("obra_id");

-- CreateIndex
CREATE UNIQUE INDEX "retirada_itens_retirada_id_obra_id_key" ON "retirada_itens"("retirada_id", "obra_id");

-- AddForeignKey
ALTER TABLE "obra_fechamentos" ADD CONSTRAINT "obra_fechamentos_obra_id_fkey" FOREIGN KEY ("obra_id") REFERENCES "obras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retiradas" ADD CONSTRAINT "retiradas_conta_pagar_id_fkey" FOREIGN KEY ("conta_pagar_id") REFERENCES "contas_pagar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retirada_itens" ADD CONSTRAINT "retirada_itens_retirada_id_fkey" FOREIGN KEY ("retirada_id") REFERENCES "retiradas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retirada_itens" ADD CONSTRAINT "retirada_itens_obra_id_fkey" FOREIGN KEY ("obra_id") REFERENCES "obras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Data de corte: a GD não controlava retiradas antes. Só obras concluídas a
-- partir do dia em que esta migração roda entram no painel.
INSERT INTO "fluxo_caixa_parametros" ("id", "retirada_data_corte", "updated_at")
VALUES (1, (now() AT TIME ZONE 'America/Fortaleza')::date, now())
ON CONFLICT ("id") DO UPDATE
SET "retirada_data_corte" = COALESCE("fluxo_caixa_parametros"."retirada_data_corte", EXCLUDED."retirada_data_corte");
