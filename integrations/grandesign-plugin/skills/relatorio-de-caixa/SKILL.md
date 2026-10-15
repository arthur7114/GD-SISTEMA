---
name: relatorio-de-caixa
description: Use quando o usuário quiser os números financeiros de um período do Grandesign — quanto entrou e saiu, geração de caixa, retirada, custo e despesa por categoria, fornecedores, DRE simplificado. Apura tudo pelo razão do sistema e fecha com o saldo bancário.
---

# Apurar caixa e resultado de um período

O objetivo é um conjunto de números que fecha: o saldo do fim bate com o saldo do começo mais o que entrou menos o que saiu. Se não fechar, tem erro de filtro — não arredonde para disfarçar.

## 1. Comece pelo resumo pronto

`resumo_financeiro_mensal` com `de_mes` e `ate_mes` (e `data_base: "competencia"` para o DRE). Para cada mês ele devolve:
- receita, custo direto, despesa, resultado bruto, geração de caixa e retirada;
- saldo inicial e final de todas as contas;
- a receber e a pagar em aberto e vencido no fim do mês;
- quebra por grupo de categoria.

A classificação já sai pronta, pela categoria raiz, com transferência fora. É o número oficial: use direto.

Para abrir um número (quais lançamentos, de quem, de qual obra), use `listar_lancamentos` com `de` e `ate`. Sem `conta_bancaria_id` ele traz todas as contas. Filtra por `balde`, `categoria_id` (categoria ou grupo), `obra_id`, `fornecedor_id`, `cliente_id` e `data_base`. Cada lançamento vem com balde, grupo, categoria, centro de custo, obra, fornecedor/cliente, data de caixa e de competência. Os `totais` cobrem o filtro inteiro. Com uma conta só e sem outros filtros, vem também o saldo corrido.

Com muitos lançamentos, jogue tudo no interpretador de código e some lá. Somar no olho erra.

## 2. Os cinco baldes (as ferramentas já classificam assim)

| Balde | O que cai aqui |
|---|---|
| Receita | entrada de cliente |
| Custo direto | o que vai dentro da obra: madeira, telha, mão de obra, comissão, frete, andaime, material |
| Despesa | o que roda a empresa: marketing, taxa de cartão, folha, contabilidade, imposto, manutenção, tecnologia |
| Retirada | distribuição de lucro para os sócios |
| Transferência | dinheiro andando entre contas da própria empresa |

Duas armadilhas que já quebraram a conta:

- **Transferência não entra em nada.** Ela aparece duas vezes, saindo de uma conta e entrando em outra. Somar transferência infla receita e despesa no mesmo valor e desmonta a margem.
- **Retirada não é despesa.** Separar as duas é o ponto do relatório: o negócio gerou X, o dono tirou Y. Se a retirada virar despesa, o resultado operacional some.

Transferência também foi lançada na mão, sem o par formal: as ferramentas já tratam a categoria Transferência como transferência mesmo sem o vínculo, e as duas pernas podem não fechar em zero. Taxa de cartão é despesa, e a receita fica bruta: não desconte a taxa da receita.

## 3. Separe os dois regimes

- **Caixa**: pela data em que o dinheiro andou. Responde "quanto sobrou", "dá para pagar".
- **Competência**: pela data a que o gasto se refere. Responde "o mês deu lucro".

Os dois quase nunca batem no mesmo mês, e tudo bem. Diga qual está usando. Quando o usuário pergunta "quanto sobrou", é caixa. Quando pergunta "o mês foi bom", é competência. As duas ferramentas aceitam `data_base: "caixa"` ou `"competencia"`. Diga sempre qual usou.

## 4. A conta (o resumo já entrega pronta)

1. **Entradas** = soma das receitas.
2. **Custo direto** e **Despesas** = somas dos respectivos baldes.
3. **Geração de caixa** = entradas − custo − despesas. **Antes da retirada.**
4. **Retirada** = soma do balde de retirada.
5. **Variação** = geração − retirada.
6. **Saldo final** = saldo inicial + variação.

A comparação que interessa ao dono é geração contra retirada. Quando a retirada passa a geração, o caixa cai mesmo com o mês vendendo bem — esse é o diagnóstico mais frequente aqui.

## 5. Feche com o banco

O `saldo_final` do resumo é a soma de todas as contas bancárias na data, pela cadeia saldo inicial + movimento (não o saldo guardado de hoje). `saldos_bancarios` mostra o de hoje e deve bater com o `saldo_final` do mês corrente. Se você apurar por conta própria e não bater, procure nesta ordem:

1. Transferência interna entrando na soma.
2. Lançamento fora do intervalo de datas filtrado.
3. Saldo inicial de conta cadastrado depois do período. Em setembro de 2026 foram cadastrados saldos iniciais que deslocaram toda a série histórica em cerca de R$ 5,7 mil para baixo. Número antigo que não bate com relatório anterior costuma ser isso — explique o deslocamento em vez de refazer a conta.
4. Baixa com juros ou desconto. O valor pago não é o valor do título: para saber quanto do título foi quitado, use valor pago − juros + desconto.

Se a diferença persistir, use a skill `conciliar-extrato` com o extrato do banco.

## 6. Contas em aberto

O resumo já traz `a_receber` e `a_pagar` (em aberto e vencido) na posição do fim de cada mês, ou de hoje no mês corrente. Para a lista, use `listar_contas` para `pagar` e para `receber`, com `status: ["PENDENTE", "PARCIAL", "ATRASADO"]`:

- Em aberto: título emitido até a data e ainda não quitado. Em conta `PARCIAL` vale o **saldo em aberto**, não o valor total.
- Vencido: em aberto com vencimento anterior à data de corte.
- Ignore as canceladas — e confira a data de cancelamento, porque conta cancelada depois do corte ainda estava em aberto naquela data.

Mostre o total em aberto e, ao lado, quanto dele está vencido. A receber vencido alto com caixa baixo é o aviso que importa.

Isto é a foto do passado. Para o que vence daqui para a frente e o saldo projetado, use a skill `agenda-financeira`.

## 7. Rankings e categorias

- **Para onde foi o dinheiro**: agrupe custo e despesa por categoria no período e compare com a média dos meses anteriores. Oito categorias bastam.
- **Fornecedores**: `listar_lancamentos` com `balde: "custo_direto"` (e depois `"despesa"`) traz o `fornecedor` de cada pagamento; agrupe por ele. Boa parte dos pagamentos não tem fornecedor cadastrado (mão de obra, comissão, taxa, compra avulsa) — informe esse total à parte em vez de escondê-lo, senão os percentuais mentem.

## 8. DRE simplificado

Por competência, mês a mês, nesta ordem: Receitas, (−) Custos diretos, Resultado bruto, Margem bruta, (−) Despesas, Resultado operacional, Margem operacional. A retirada fica fora do DRE e aparece só no fluxo de caixa.

Mês com custo lançado em bloco distorce o resultado isolado — foi o que aconteceu em junho de 2026, com custo de obra de meses anteriores caindo tudo junto. Quando um mês sair fora da curva, olhe o acumulado antes de concluir que o mês foi ruim.

## 9. Antes de mandar

- Saldo final = saldo inicial + variação.
- Soma dos meses = total do período.
- Nenhuma transferência somada.
- Receita, custo e despesa em caixa não misturados com os de competência.
