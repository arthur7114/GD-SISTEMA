---
name: investimento-em-anuncio
description: Use quando o usuário falar de anúncio, Meta, Instagram ou marketing do Grandesign — quanto foi investido, quanto custou cada venda, se o anúncio está valendo a pena. O conector não lê a conta de anúncio; esta skill diz o que pedir e como cruzar sem errar.
---

# Investimento em anúncio

O conector do Grandesign **não lê conta de anúncio**. Ele enxerga o pagamento do anúncio no financeiro, que é outra coisa. Comece por aí com o usuário, em uma frase, e peça o que falta.

## 1. Gasto do mês não é fatura paga

No sistema, o anúncio aparece como pagamento na categoria de marketing. Esse valor é a **fatura**, cobrada no início do mês seguinte e referente ao mês anterior — e ela sai de 15% a 20% acima do gasto do período. Em 2026, a fatura paga em 08/09 foi de R$ 2.243 para um gasto real de agosto de R$ 1.949.

Para o relatório vale o **gasto no mês em que o anúncio rodou**. Então:

- Se o usuário trouxer o número da conta de anúncio, use esse.
- Se só houver o financeiro, use o pagamento, **atribua ao mês anterior** ao da data de pagamento e avise que é a fatura, não o gasto.

## 2. O que pedir ao usuário

> "O conector não lê a conta de anúncio. Me manda o gasto por dia ou por mês exportado do gerenciador, ou só o total do período, que eu cruzo com as vendas."

Peça o **gasto no nível da conta**, não por campanha. Campanha perde o que roda fora dela: em setembro de 2026 um impulsionamento avulso de R$ 100 não aparecia na soma das duas campanhas principais, só no total da conta.

## 3. Mensagem iniciada não é lead

Se o usuário trouxer uma contagem de "leads" do gerenciador, desconfie. A métrica que o gerenciador entrega por padrão agrupa formulário, Messenger e chat do Instagram, e não é a mesma coisa que conversa iniciada no WhatsApp. Ela produz números sem sentido para esta operação, do tipo R$ 80 gastos para 2 leads num dia.

O dono já recusou essa métrica em 17/09/2026. **Mostre gasto; não mostre lead nem custo por lead** a não ser que ele peça explicitamente e saiba o que está vendo. Conversa iniciada no WhatsApp, que é o que ele quer medir, não vem na exportação padrão.

## 4. Cruzar com venda

Com o gasto do mês e as obras fechadas do mês (`listar_obras` com `fechadas_de`/`fechadas_ate`; antes de julho de 2026 o cadastro está incompleto e precisa da planilha do dono):

- **Custo por obra fechada** = gasto do mês ÷ obras fechadas no mês.
- Compare mês a mês, não contra uma meta inventada.

Três cuidados:

- **Mês parcial fica de fora.** Dez dias de gasto contra as obras de dez dias dá um número que não significa nada. Só compare meses inteiros.
- **A venda demora.** Orçamento vira obra semanas depois; em 2026 a mediana foi de poucos dias, mas houve mês com mediana de 43 dias por causa de orçamento antigo retomado. O gasto de um mês não explica sozinho a venda daquele mês.
- **Não mostre esse número no resumo do relatório.** O dono pediu em 15/10/2026 para tirar o custo por obra e o custo por oportunidade do resumo. Ele cabe numa resposta quando ele perguntar, não no documento.

## 5. Como apresentar

O que funciona é simples: gasto do mês, série dos últimos meses, e a linha da média. Quando houver gasto por dia, o gráfico de barras por dia com a média do mês anterior como referência mostra bem se o ritmo mudou.

Marketing também aparece como despesa no resultado da empresa (skill `relatorio-de-caixa`). Use o mesmo valor nos dois lugares ou explique a diferença — número de anúncio divergente entre duas páginas do mesmo relatório destrói a confiança no resto.
