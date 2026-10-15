---
name: relatorio-gerencial
description: Use quando o usuário pedir um relatório gerencial do Grandesign — fechar um mês, ver o ano até agora ou uma prévia de parte do mês ("como foi setembro", "fecha o mês", "me dá o acumulado do ano"). Define o recorte, as comparações, as ressalvas de dado e o formato da resposta.
---

# Relatório gerencial

O leitor é o dono. Ele quer **número fechado e comparação**, não método. Toda a explicação de como o número foi apurado fica fora do relatório; se uma ressalva for indispensável, ela cabe em uma linha.

## 1. Escolha o formato antes de puxar dado

| O usuário pediu | Formato | Recorte | Compara com |
|---|---|---|---|
| "fecha setembro", "como foi o mês" | Mês fechado | do dia 1 ao último dia do mês | o mês anterior **e** a média dos três meses anteriores |
| "como está outubro", "e esse mês?" | Parcial | do dia 1 até o último dia com dado | **os mesmos dias** do mês anterior |
| "o ano", "acumulado", "consolidado" | Consolidado | janeiro até o último mês fechado | nada; mostra a série mês a mês |

Três regras que não se negociam:

- **Mês corrente nunca é apresentado como fechado.** Diga "1 a 10 de outubro", nunca "outubro".
- **Parcial compara com os mesmos dias**, nunca com o mês inteiro. Comparar 10 dias com 30 dias inventa uma queda que não existe.
- **O mês corrente muda depois.** Lançamento entra com atraso: em 2026 houve caso de 28 lançamentos retroativos entrarem em uma semana e mudarem o caixa do mês em mais de R$ 15 mil. Se for reapurar um período já enviado, avise que o número mudou e por quê, em vez de mandar outro número calado.

## 2. Monte o resumo com até nove números

Escolha os nove que respondem "como foi o período", nesta ordem de preferência:

1. Obras fechadas (quantidade)
2. Valor contratado
3. Ticket médio
4. Oportunidades (`funil_orcamentos`: clientes distintos, não orçamentos)
5. Conversão de orçamentos (escreva "8 de 167", não só o percentual; mês recente ainda amadurece)
6. Investimento em anúncio
7. Margem bruta das obras finalizadas
8. Geração de caixa
9. Saldo no fim do período

Cada um sai como **rótulo, número e a variação com seta** (`▲ +28,6%`). Variação de valor em %, variação de percentual em pontos percentuais. Nada de repetir o valor do período anterior ao lado da seta: isso deixa o resumo ilegível e o dono já reclamou disso.

Observação em letra miúda só quando o número engana sozinho — por exemplo o tamanho da amostra em "margem de 7 obras finalizadas".

## 3. Respeite a janela de cada número

Nem todo dado do sistema vale desde janeiro. Medido em outubro de 2026:

- **Caixa, contas e resultado**: valem desde janeiro. O razão fecha com o extrato.
- **Custo vinculado à obra**: só passou de 96% a partir de maio de 2026. Antes disso, poucas obras absorveram o custo de várias e aparecem com margem absurda. **Margem por obra só a partir de maio.**
- **Cadastro de obras**: ficou completo a partir de julho de 2026. De fevereiro a junho faltam obras que só existem na planilha do dono; janeiro não tem nenhuma obra cadastrada.

No consolidado, o resumo pode falar do ano inteiro para vendas, caixa e resultado, mas a margem leva a janela no próprio rótulo: "Margem bruta das finalizadas (mai–set)". Não misture janelas sem dizer qual é qual.

Essas datas envelhecem. `resumo_financeiro_mensal` devolve `custo_vinculado_a_obra_pct` em cada mês: acima de 95% a margem por obra daquele mês é confiável.

## 4. De onde vem cada número

| Bloco | Como obter |
|---|---|
| Caixa, resultado, custos, despesas, retirada, saldos, a receber/a pagar | `resumo_financeiro_mensal`; detalhes na skill `relatorio-de-caixa` |
| Obras fechadas, valor contratado, ticket, mix por tipo e cidade | `listar_obras` com `fechadas_de`/`fechadas_ate` |
| Orçamentos, oportunidades, conversão, prazo até fechar | `funil_orcamentos` |
| Margem e custo por obra | `resultado_obras`; detalhes na skill `margem-por-obra` |
| Investimento em anúncio | skill `investimento-em-anuncio` (**não vem do conector**) |

Para comparar com o mês anterior e a média de três meses, peça os quatro meses de uma vez (`de_mes` três meses antes). Toda resposta dessas ferramentas traz `dados_em`: cite essa data no relatório, porque o mês corrente ainda muda.

Para o que vence depois do fim do período e o saldo projetado, a skill é `agenda-financeira`; relatório olha para trás, agenda olha para frente.

**Vendas antes de julho de 2026 estão incompletas no sistema**: obras fechadas fora dele nunca foram cadastradas (janeiro não tem nenhuma). `listar_obras` avisa isso no campo `aviso`. Para o ano inteiro, o sistema dá 90 obras em jan–set onde a realidade foi 122. Quando o período começar antes de julho, diga isso e peça ao usuário:

> "O sistema só tem todas as obras a partir de julho. Me manda a planilha de vendas dos meses anteriores que eu completo."

Se o usuário anexar a planilha, use-a só para os meses incompletos e **mantenha o financeiro no sistema**: a planilha costuma ter custo defasado. Ao juntar as duas fontes, cruze por cliente e mês para não contar a mesma obra duas vezes.

## 5. Como apresentar

- Comece pelo resultado do período em uma frase, antes de qualquer tabela.
- Uma tabela por assunto. Nada de tabelão com todas as obras; consolidado e rankings dos cinco ou dez maiores.
- Valor em R$ com separador de milhar e sem centavos no resumo; centavos só em tabela de conferência.
- Data em DD/MM/AAAA.
- Diga "geração de caixa" para o que o negócio produziu antes da retirada, e "retirada" para o que o dono tirou. Não chame retirada de despesa.
- No fim, no máximo três linhas sobre o que chama atenção. Sem plano de ação, a não ser que ele peça.

## 6. O que não fazer

- Não mostrar CAC por obra nem custo por oportunidade no resumo: o dono pediu para tirar em 15/10/2026 por achar confuso.
- Não apresentar margem de mês com menos de cinco obras finalizadas sem dizer o tamanho da amostra.
- Não somar de cabeça. Use os totais que as ferramentas já devolvem; se precisar refazer uma conta, faça no interpretador de código.
- Não preencher buraco com estimativa. Se o dado não existe, o relatório diz que não existe.
