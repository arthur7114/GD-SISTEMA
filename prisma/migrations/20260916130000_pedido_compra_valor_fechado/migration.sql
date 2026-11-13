-- Valor efetivamente fechado com o fornecedor, quando difere do somatório dos itens.
-- O somatório é qtd × tamanho × preço unitário e quase nunca bate com o valor redondo
-- que o fornecedor negocia. Sem esta coluna a única saída era inflar o frete ou
-- garimpar centavos no preço unitário até o total fechar.
-- NULL = usar itens + frete (comportamento atual).
ALTER TABLE "pedido_compra" ADD COLUMN "valor_fechado" DECIMAL(10,2);
