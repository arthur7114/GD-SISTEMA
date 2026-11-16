-- CreateEnum
CREATE TYPE "GrupoPerda" AS ENUM ('BUDGET', 'AUTHORITY', 'NEED', 'TIMING', 'CONTATO', 'FORA_DO_PERFIL', 'CONCORRENCIA', 'OUTRO');

-- AlterTable
ALTER TABLE "motivo_perda" ADD COLUMN "grupo" "GrupoPerda" NOT NULL DEFAULT 'OUTRO';

-- ===== Dados (escritos à mão) =====

-- "Preço" vira "Acima do que esperava": o cliente não viu valor no preço.
-- Quem já estava em "Preço" continua no mesmo motivo (mesmo id).
UPDATE "motivo_perda" SET "nome" = 'Acima do que esperava'
WHERE "nome" = 'Preço'
  AND NOT EXISTS (SELECT 1 FROM "motivo_perda" WHERE "nome" = 'Acima do que esperava');

INSERT INTO "motivo_perda" ("nome", "ordem") VALUES
  ('Acima do que esperava', 0),
  ('Sem dinheiro agora', 0),
  ('Quem decide não aprovou', 0),
  ('Era só orçamento', 0),
  ('Desistiu da obra', 0),
  ('Serviço que a GD não faz', 0)
ON CONFLICT ("nome") DO NOTHING;

UPDATE "motivo_perda" m SET "grupo" = v.grupo::"GrupoPerda", "ordem" = v.ordem
FROM (VALUES
  ('Acima do que esperava',             'BUDGET',         10),
  ('Sem dinheiro agora',                'BUDGET',         11),
  ('Quem decide não aprovou',           'AUTHORITY',      20),
  ('Era só orçamento',                  'NEED',           30),
  ('Desistiu da obra',                  'NEED',           31),
  ('Adiou / sem previsão',              'TIMING',         40),
  ('Sumiu / sem resposta',              'CONTATO',        50),
  ('Fora da área de atendimento',       'FORA_DO_PERFIL', 60),
  ('Não era cliente (curioso ou spam)', 'FORA_DO_PERFIL', 61),
  ('Serviço que a GD não faz',          'FORA_DO_PERFIL', 62),
  ('Fechou com concorrente',            'CONCORRENCIA',   70),
  ('Outro',                             'OUTRO',          90)
) AS v(nome, grupo, ordem)
WHERE m."nome" = v.nome;
