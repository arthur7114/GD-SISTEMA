---
name: margem-por-obra
description: Use quando o usuário perguntar quanto sobrou numa obra, qual obra deu margem ou qual tipo de obra é mais rentável no Grandesign. Monta custo e margem por obra a partir dos lançamentos e dos títulos, e avisa onde o número é aproximado.
---

# Margem por obra

`resultado_obras` monta tudo de uma vez, para uma obra (`obra_id`) ou para uma lista (`concluidas_de`/`concluidas_ate` ou `fechadas_de`/`fechadas_ate`). Ele devolve:
- preço de contrato, recebido e a receber em aberto;
- custo realizado por categoria e custo comprometido (pedidos ainda não integrados e contas a pagar em aberto);
- comissão orçada x paga;
- margem bruta e margem projetada;
- `alertas` quando o número não é confiável.

Comissão paga já está dentro do custo direto: **não some de novo**. A orçada serve só para previsto x realizado.

## 1. Ache a obra

`buscar_cadastro` com `tipo: "obra"` e o nome do cliente ou o título. Confirme com o usuário quando vier mais de uma parecida: é comum existir a obra e uma revisão dela com nome quase igual.

## 2. De onde vem cada lado (se precisar abrir um número)

**Custo realizado.** `listar_lancamentos` com `obra_id`, `balde: "custo_direto"` e o período inteiro da obra. O vínculo é o centro de custo da obra; lançamento sem centro de custo não aparece, e essa é a principal fonte de erro. Some o que cai em custo direto: madeira, telha, mão de obra, comissão, frete, andaime, material. Despesa da empresa (marketing, taxa de cartão, folha) **não** entra no custo da obra; ela sai depois, no resultado da empresa.

**Preço.** É o `preco_contrato` da obra, que é o valor do contrato no sistema e não a soma do recebido. Obra em andamento recebe em parcelas: compare `recebido` + `a_receber_em_aberto` com o preço para ver se falta título a emitir.

**Custo comprometido.** `listar_pedidos` da obra. Pedido aprovado e ainda não pago é custo que vai chegar. Margem calculada sem ele fica otimista em obra que ainda está comprando.

## 3. O que cada número quer dizer

- Margem bruta em reais = receita − custo realizado.
- Margem bruta em percentual = margem ÷ receita.
- Lucro bruto por obra = o mesmo valor em reais; é o número que o dono entende mais rápido.

Margem bruta não desconta despesa da empresa. Diga isso quando mostrar o percentual, senão ele vira promessa de lucro líquido.

## 4. Só feche margem de obra finalizada

Obra em andamento tem custo parcial e quase sempre aparece com margem alta demais: a madeira já foi comprada, a mão de obra ainda não. Para ranking e média da empresa, use só obras concluídas. Para obra em andamento, mostre o custo até agora contra o preço e diga que falta executar.

## 5. Armadilha: custo acima do preço quase nunca é prejuízo

É vínculo errado. Uma obra que absorveu o custo de várias aparece com margem negativa de dois ou três dígitos. Já aconteceu de uma obra de R$ 9,3 mil carregar R$ 48 mil em 48 lançamentos que eram de outras obras.

Antes de dizer que uma obra deu prejuízo:

1. Abra as contas a pagar dela e veja quantas são, e se as datas e os fornecedores fazem sentido para o tamanho da obra.
2. Compare com obras do mesmo tipo e porte.
3. Se o custo for desproporcional, trate como erro de lançamento e diga isso ao usuário: "esses R$ X parecem de outra obra, vale conferir" — em vez de reportar prejuízo.

Em 2026 isso era frequente antes de maio: o vínculo de custo à obra só passou de 96% a partir de maio. **Margem por obra só a partir de maio de 2026.** Obra concluída antes disso tem custo espalhado e não serve para média nem para ranking.

`resultado_obras` já marca com alerta as obras fechadas antes de maio e as tira de `finalizadas_confiaveis`. Para conferir se o corte ainda vale, veja `custo_vinculado_a_obra_pct` em `resumo_financeiro_mensal`.

## 6. Média da empresa e rankings

- **Margem da empresa** no período = soma das margens ÷ soma dos preços das obras concluídas. Não é a média das margens individuais: obra grande pesa mais, e a média simples engana.
- Mostre a margem de `finalizadas_confiaveis` (sem vínculo suspeito e só de maio em diante) ao lado da margem cheia de `finalizadas`.
- Rankings de cinco melhores e cinco piores, com preço, lucro bruto e margem. Mais que isso vira tabelão e ele não lê.
- Por tipo de obra, só agrupe com pelo menos três obras concluídas no grupo; abaixo disso é anedota.

## 7. O que o conector não responde

O orçamento original item a item e o desvio por material contra o previsto não estão no conector. A comissão orçada e a paga estão em `resultado_obras`.
