-- Em migração separada: valor novo de enum só pode ser usado depois do commit.
UPDATE "motivo_perda" SET "grupo" = 'PRODUTO' WHERE "nome" = 'Serviço que a GD não faz';
