-- Campos do previsto ajustados à mão: o recálculo ao salvar a obra preserva esses valores.
ALTER TABLE "obra_budget_snapshots" ADD COLUMN "campos_manuais" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
