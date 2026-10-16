# Regras de apuração dos relatórios gerenciais

Conferidas contra `gdprod_clone` em 15 e 16/10/2026 (somente leitura). Os
scripts originais da apuração foram apagados; este documento é a re-derivação
validada. Cada regra abaixo reproduz um número que o relatório publicou.

## Obra fechada

| O quê | Onde |
|---|---|
| Data de fechamento | `obras.data_criacao` — a data da obra |
| Preço de contrato | `obras.valor_obra` |
| Exclusão | nenhuma: não há obra cancelada, nem `orcamento_id` nulo, nem `lancado_obra_em` nulo |

**Não use `orcamento.lancado_obra_em`.** Ela é o carimbo de quando o botão de
lançar a obra foi clicado, não a data do negócio. A obra 121 (Everton Allan)
fechou em 30/09 e teve o clique registrado às 00:14:50 de 01/10 — catorze
minutos depois da meia-noite. Usando o clique, setembro perde uma obra e
R$8.175. Três fontes independentes concordam com 30/09: a tela da obra, a lista
que o time usa para conferência e a conta a pagar que o próprio sistema gerou
(`auto_gerado`, `origem_obra_tipo = 'ARTHUR'`, vencimento 30/09).

`orcamento.totais_empresa_gd_preco` é margem da GD, não preço.
`obras.data_contrato` está preenchida em 10 de 100 obras — inútil para recorte.

**Cadastro incompleto antes de julho.** O banco devolve 90 obras e R$769.344,17
em jan–set; o relatório anual publicado dizia 122 e R$1.051.936. As 32 obras de
diferença nunca foram cadastradas (janeiro tem zero). De jul/2026 em diante o
banco reproduz exato.

## Funil

Universo `orcamento.excluido = false`, data `orcamento.data_criacao`.
Oportunidade = `cliente_id` distinto no mês (set/2026: 232 orçamentos para 167
clientes — contar orçamento cru infla o funil em ~28%). Não existe campo de
revisão; o sufixo ` V2` no título é convenção e não cobre as `[PÓS VISITA]`.

Conversão: confira a **obra ligada** (`obras.orcamento_id`), não a flag
`orcamento.lancado_obra`. Há 20 orçamentos com a flag ligada e nenhuma obra
atrás — revisões marcadas e depois substituídas por uma versão nova. Prazo =
mediana de `lancado_obra_em − data_criacao`, só dos convertidos.

"Alpha" é cliente real (Alpha Residence), não teste.

## Classificação dos lançamentos

Sempre pela **categoria raiz**, nunca pela folha nem por `lancamentos.tipo`
(transferência aparece nos dois tipos):

```sql
WITH raiz AS (SELECT c.id, COALESCE(p.id, c.id) raiz_id
              FROM categorias c LEFT JOIN categorias p ON p.id = c.categoria_pai_id)
```

| Raiz | Bucket |
|---|---|
| 1 Receita, 4 Receita de Ajuste | Receita |
| 5 Custos diretos (6–12, 23 Comissão) | Custo direto |
| 13 Despesas financeiras, 15 operacionais, 28 de ajuste | Despesa |
| 29 Distribuição de Lucros (30 Retirada) | Retirada |
| 31 Transferência (36) | fora de tudo |

Taxa de cartão é lançamento próprio na raiz 13, com `lancamento_origem_id`
apontando para o recebimento. A receita está bruta — liquidar pela taxa conta
duas vezes.

Filtrar transferência só por `transferencia_id IS NOT NULL` vaza: 34 lançamentos
na raiz 31 e só 26 com o par formal. Use `raiz_id = 31 OR transferencia_id IS NOT NULL`.
As pernas não fecham (R$9.957,93 entra, R$10.013,63 sai).

`valor_juros` e `valor_desconto` estão zerados no ano, mas implemente
`valor + valor_juros − valor_desconto` assim mesmo.

## Custo por obra

Vínculo único: `lancamentos.centro_custo_id → centros_custo.obra_id`. Centro de
custo é 1:1 com obra. `contas_pagar.obra_id` cobre menos (28% em set, 0% até
maio) e nunca contradiz o centro de custo, então não precisa de COALESCE.

% de custo vinculado à obra: jan 36,4 · fev 47,0 · mar 83,3 · abr 76,3 ·
**mai 96,1** · jun 97,4 · jul 97,9 · ago 98,5 · set 95,7. É daí que sai o corte
"margem só a partir de maio".

Comissão realizada = `categoria_id = 23`, já dentro do custo direto (não somar de
novo). `orcamento.totais_comissao_preco` é a prevista.

## Armadilhas

- Saldo do período **não** é `contas_bancarias.saldo_atual` (cache do agora).
  Cadeia: soma de `saldo_inicial` (−R$5.719,51, cadastrado em meados de setembro)
  mais o movimento até a data. Saldo em 30/09 = R$15.825,70.
- O mês corrente muda por semanas. Atraso mediano `data_lancamento → created_at`:
  jan 86 dias, mar 29, abr 4, mai 1, ago–set 0. Entre 10/10 e 15/10 apareceram
  duas obras de setembro e um `valor_obra` mudou R$807,17 depois de fechado.
- Custo acima do preço é vínculo errado, não prejuízo. Fixtures: obra 26
  (R$9.320 de preço, R$48.026,46 em 48 lançamentos), obra 10, obra 20.

## Relatórios que existem no sistema

`/relatorios/vendas` é o único que responde "quanto vendemos no período" e usa a
regra desta página. `/relatorios/equipe` mede outra coisa: safra de orçamento —
orçamentos criados no período e quantos viraram obra, mesmo que a obra feche
depois. Em setembro isso dá 7 obras e R$58.582 contra as 10 obras e R$80.652 do
relatório de vendas; as 3 de diferença vieram de orçamentos de abril, junho e
julho. Os dois estão certos, medem perguntas diferentes.
