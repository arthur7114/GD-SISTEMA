---
target: card do contador do milhão na Home
total_score: 16
max_score: 36
na_heuristics: 3
p0_count: 0
p1_count: 3
timestamp: 2026-11-02T12-26-51Z
slug: src-app-home-contadormilhaocard-tsx
---
Method: dual-agent (A: revisão de design · B: detector + navegador)

## Nota de saúde do design

| # | Heurística | Nota | Problema principal |
|---|---|---|---|
| 1 | Visibilidade do status | 2 | Sem data nem fonte (planilha até jun/2026, sistema depois); o trilho da barra tem contraste 1,1:1 e esconde onde fica o 100% |
| 2 | Linguagem do usuário | 2 | Centavos num contador de milhões; "mar/2025 · 9 meses" não diz o que aconteceu |
| 3 | Controle e liberdade | n/a | Card só de leitura |
| 4 | Consistência e padrões | 3 | Pílulas `rounded-full` fora da receita de badge do guia; dois "desde" com bases diferentes; cor do ícone em hex no código |
| 5 | Prevenção de erros (de leitura) | 1 | Lucro de 4 meses ao lado de 28 meses de faturamento sugere margem de 1,3%; "6 meses neste milhão · recorde: 7 meses" sugere que está à frente do recorde |
| 6 | Reconhecer em vez de lembrar | 2 | O recorde é dito numa coluna e marcado na outra |
| 7 | Flexibilidade e eficiência | 1 | Nenhum caminho para o detalhe (mês a mês, relatórios) |
| 8 | Estética e minimalismo | 2 | Plano; a história (recorde, aceleração) está em 12 px cinza; "milhão" aparece 7 vezes |
| 9 | Recuperação de erros | 2 | O estado incompleto fala com o desenvolvedor, não com o dono, e contradiz o cabeçalho |
| 10 | Ajuda e documentação | 1 | Nenhum "como contamos" (regra do faturamento, costura planilha/sistema, base do lucro) |
| **Total** | | **16/36** | **Ruim (44%)** — heurística 3 n/a |

## Especificidade do design

**Avaliação:** genérico. O conceito é do Édson, mas a forma é a receita de KPI de qualquer dashboard: mesmo `Card` e `p-5` dos KPIs de cima, troféu do Lucide num quadrado de 40 px, número grande, barra fina, coluna lateral com lista chave–valor. Nada da identidade da GD (só Inter, o oliva do botão como cor de conquista). A própria GD já tem a linguagem certa na proposta comercial: régua de acumulado de 8 px com o que passou em espresso e o atual em bronze, ordinais em bronze condensado, rótulo em caixa-alta condensada.

**Detector:** a linha de comando não achou nada no componente (exit 0). No navegador, 1 achado no card (`nested-cards`), falso positivo: quem dispara é o casco do layout (`main[data-slot=sidebar-inset]`, com raio e sombra), e os 13 cards da Home recebem a mesma marca. No resto da Home, 24 achados: 12 `nested-cards` pelo mesmo motivo, 6 transições de largura e margem na sidebar, o rótulo "MÓDULOS" com 10,5 px, o botão "Gerar Novo" com contraste 3,5:1 e Inter em 100% do texto.

**Overlay:** injetado com sucesso numa aba do avaliador B, que foi fechada no fim. Não há overlay aberto agora.

## Impressão geral

Os dados contam uma história boa (3 milhões, cada um mais rápido: 9, 7, 7 meses) e o card não conta. O destaque é um valor com centavos; a conquista é uma pílula de 12 px no canto; o lucro, com outra base, fica colado no faturamento. A maior oportunidade é inverter o protagonista: "3 milhões" grande, e a régua dos milhões no lugar da barra e da lista.

## O que funciona

1. A voz já é do dono ("Faltam R$ … para o 4º milhão") e o DTO entrega a história inteira: marcos, recorde, progresso. O redesenho é de apresentação, não de dados.
2. O cálculo é honesto: centavos inteiros, mês que vira dois milhões gera dois marcos, histórico pela metade não entra.
3. Base técnica limpa: `role="progressbar"` com rótulo, texto com contraste AA, uma coluna no celular sem rolagem horizontal.

## Problemas prioritários

1. **[P1] O protagonista está invertido.** "3 milhões" é uma pílula de 12 px no canto; o destaque é "R$ 3.625.674,45". O nome do card promete "quantos milhões", e os centavos passam uma precisão que o número não tem. **Correção:** "3 milhões" grande, condensado; apoio "R$ 3,63 milhões faturados desde jul/2024", valor exato no `title` e para leitor de tela; tirar troféu e pílula. **Comando:** /impeccable typeset + bolder.
2. **[P1] O lucro, com outra base, está colado no faturamento.** "Lucro das obras concluídas desde jul/2026" em 18 px negrito ao lado do total de 28 meses convida a calcular uma margem de 1,3%. O texto também não descreve a regra real (obras abertas desde jul/2026 e já finalizadas). **Correção:** faixa de rodapé separada, com a base explícita, o número de obras e a margem sobre essas mesmas obras. **Comando:** /impeccable clarify + layout.
3. **[P1] A história dos milhões está escondida e a comparação com o recorde engana.** Barra do milhão atual de um lado, milhões anteriores do outro em 12 px cinza; "6 meses · recorde: 7" compara tempo decorrido com duração total; no empate o 3º não ganha nada; no mês da virada a barra volta a 0%. **Correção:** régua com uma casa por milhão, legenda em cada casa, frase determinística ("para bater o recorde de 7 meses, o 4º milhão precisa sair até nov/2026"), estado de virada. **Comando:** /impeccable layout + delight.
4. **[P2] A aparência é genérica e não usa a identidade da GD.** Mesmo visual dos KPIs, só Inter, oliva do botão como cor de conquista. **Correção:** tokens da IDV (espresso, bronze, creme) e Barlow Semi Condensed no destaque, registrados no guia. **Comando:** /impeccable colorize + typeset.
5. **[P2] Acessibilidade e celular só no básico.** Título em `<p>`, seção sem nome, barra sem `aria-valuetext`, trilho 1,1:1, "2º milhãorecorde" grudado para leitor de tela, padding dobrado (45 px em cima, 21 nos lados), card a 1,3 tela de rolagem no celular, destaque estourando em 320 px. **Correção:** `<h2>`, `aria-valuetext` em reais, trilho ≥ 3:1, `<ol>` com texto completo, `tabular-nums`, contador antes dos KPIs no celular. **Comando:** /impeccable harden + adapt.

## Sinais de alerta por persona

- **Alex (usuário avançado):** não vê o mês a mês nem a fonte de cada mês; não consegue conferir o recorde, porque as regras dos meses são invisíveis; viu o total mudar R$ 136.827 sem data nem explicação.
- **Sam (acessibilidade):** a navegação por títulos pula o card; a barra é lida como "63%" sem valor em reais; "milhãorecorde" sai grudado; "mar/2025 · 9 meses" é lido como "mar barra 2025 ponto 9 meses".
- **Casey (celular):** o card fica depois de quatro KPIs (dois com "−100%" no começo do mês); em 2 segundos lê o valor com centavos, não "3 milhões"; em 320 px o destaque encosta na borda e os textos quebram mal.

## Observações menores

- `Math.round(progresso*100)` mostra 100% faltando R$ 5 mil e 0% logo depois da virada: usar `floor` com limite.
- "Recorde" com um marco só é trivial: mostrar a partir de 2.
- A lista cresce uma linha por milhão: agrupar os antigos a partir de uns 6.
- Estado incompleto: "desde jul/2026" no cabeçalho contra "conta desde jul/2024" no aviso; texto de desenvolvedor numa caixa tracejada.
- `shadow-sm` passa do máximo de sombra do guia (vale para toda a Home).
- A costura planilha/sistema: jul–out/2026 rende cerca de R$ 92 mil/mês no sistema contra R$ 151 mil/mês na planilha em jan–jun/2026. Antes de desenhar "ritmo", vale lembrar que parte da diferença é método (linhas repetidas, obra apagada), não negócio.

## Perguntas

1. Se o Édson só lesse uma linha, qual seria: "R$ 3.625.674,45" ou "3 milhões, e o 4º vira recorde se fechar R$ 374 mil até 30/nov"?
2. O lucro precisa morar dentro do contador, ou merece a própria faixa com base e margem?
3. O que a tela mostra no dia em que o 4º milhão virar?
