# Auditoria técnica: entregas de outubro (02/11/2026)

Escopo:
- OS em PDF (#23);
- filtros do pedido de compra (#24);
- aviso de item sem preço no orçamento (#25 e #27);
- status da obra com um clique (#26);
- acréscimo no meio da obra (#28);
- contador do milhão (#29 e #30).

Foram dois auditores independentes, cada um num bloco de telas, sobre o commit `efa1b92`. Usaram o navegador em `next dev` com o banco local descartável, sem gravar nada, e o detector do impeccable.

## Notas

| Dimensão | Obras, Financeiro e OS | Pedido, orçamento e Home | Achado-chave |
|---|---|---|---|
| Acessibilidade | 2 | 2 | Foco quase invisível (1,14:1) em todo controle; controles sem nome; contraste abaixo de AA nos botões bege e nos diálogos |
| Performance | 3 | 2 | Falha de hidratação no pedido de compra; 38 chamadas no SSR do pedido; Barlow pré-carregada em todas as rotas; `router.refresh()` completo a cada ação |
| Responsivo | 2 | 2 | Financeiro estoura entre 1024 e 1100 px; a Etapa 2 do orçamento não quebra linha; alvos de 32 px |
| Theming | 1 | 2 | 108 classes de cor legadas (`bg-green/5`, `hover:bg-marromEscuro/90`…) não geram CSS; cinzas frios no código novo; roxo nos status |
| Integridade | 2 | 2 | "Todos" do pedido enxerga só os 100 mais recentes; seleção vale para pedidos escondidos; trocar de fornecedor mantém preço do anterior |
| **Total** | **10/20** | **10/20** | **Aceitável: precisa de trabalho** |

P0: nenhum. As tarefas se completam com mouse, toque e teclado.

## P1

1. **Foco quase invisível.** `--ring` a 15% usado a `/50`: 1,14:1. Arquivos: `button.tsx:12-13`, `input.tsx:12`, `checkbox.tsx:15`, `globals.css:146`. WCAG 2.4.7 e 1.4.11.
2. **O seletor de status destaca o primeiro item, não o atual.** Enter e Enter grava a etapa errada. O destaque tem 1,06:1. Arquivos: `StatusSelect.tsx:242-268`, `command.tsx:150`. WCAG 4.1.2.
3. **Contraste abaixo de AA (WCAG 1.4.3):**
   - variante outline (Cancelar, Voltar, Salvar Cópia, Gerar Proposta): 3,52:1;
   - "Gerar Novo": 3,52:1;
   - `--text-faint`: 3,18:1;
   - subtítulo dos KPIs: 2,74:1;
   - aviso de finalização: 4,41:1;
   - descrição do acréscimo: 4,42:1;
   - selo "Não integrado": 3,1:1.
4. **Controles sem nome** (WCAG 4.1.2, 1.3.1 e 2.5.3):
   - "⋯" da obra;
   - "Forma de pagamento" do acréscimo;
   - seletor de status;
   - switch "Apenas obras ativas";
   - botões de ícone da tabela do orçamento;
   - rótulos soltos da Etapa 2.
5. **O foco vai para o `body`** ao fechar os diálogos de acréscimo e de finalizar, e depois de "Calcular". WCAG 2.4.3.
6. **Estrutura:**
   - a página vai de h1 direto para h3;
   - "Pagamento" e "Acréscimos" são `<span>`;
   - o `aria-describedby` do diálogo de finalizar aponta para um id inexistente.
   WCAG 1.3.1.
7. **Checkbox "Não previsto no orçamento"** com borda de 1,49:1. WCAG 1.4.11.
8. **Pedido de compra: "Todos" são só os 100 mais recentes.** O banco tem 221 pedidos. A busca por PC-0053, que existe, não acha nada. Arquivos: `page.tsx:28`, `pedido-compra-client.ts:74-77`.
9. **Pedido de compra: a seleção continua valendo depois que o filtro esconde os pedidos.** Excluir, Integrar e Estornar ficam disponíveis para pedidos que não aparecem na tela. Arquivo: `PedidoCompraPageClient.tsx:508-518`.
10. **Pedido de compra: o Kanban mantém o filtro de status sem mostrar.** Arquivo: `PedidoCompraPageClient.tsx:944-1000`.
11. **Orçamento: trocar de fornecedor depois de calcular mantém o preço do fornecedor anterior, sem faixa de aviso.** Arquivos: `OrcamentoPage.tsx:845-877`, `madeira-price-sync.ts:40-43`.

## P2

**Obras e Financeiro**
- O Financeiro estoura entre 1024 e 1100 px.
- Obra finalizada reabre com um toque e regrava a data de conclusão.
- No celular, o status sobe o teclado e corta os rótulos.
- "+ Acréscimo" vaza do card em 320 px.
- Com a fonte ampliada, os valores são cortados.
- Alvos de toque de 32 px.
- O formulário do acréscimo não é um `<form>`.
- `router.refresh()` completo a cada ação.

**OS**
- O autor é quem abriu o link.
- Não considera acréscimos no cartão.
- `window.open` roda depois de um `await` (bloqueio de pop-up no iPhone).

**Theming**
- Há 108 classes de cor sem CSS.

**Pedido de compra**
- Falha de hidratação.
- "Obras ativas", que é o padrão, conta como filtro ativo.
- A contagem não fica numa região viva.
- Controles sem `aria-expanded` e `aria-pressed`.
- O SSR faz N+1 chamadas e não há `error.tsx`.

**Orçamento**
- Toast e faixa dizem a mesma coisa, às vezes se contradizendo.
- Corrida no catálogo ao trocar de fornecedor.
- A faixa agrupa por nome e não aponta a linha.
- A busca de fornecedor por nome não funciona.
- A Etapa 2 não quebra linha.
- "Tamanho" fica vazio ao editar a linha.

**Home**
- A régua sobrepõe os selos em 320 px com 5 ou 6 colunas.
- A Barlow é carregada em todas as rotas.
- Há link com botão dentro.

## P3 (resumo)

**Movimento e idioma**
- Falta `prefers-reduced-motion` no Button e nos popovers.
- Textos de biblioteca em inglês: "Close", "Suggestions".

**Acréscimo e status**
- "Desfazer" não tem estado de carregando.
- "Parcial" não mostra o valor recebido.
- Selo de status sem seta.

**OS e PDF**
- O resumo da OS corta sem reticências.
- Erros da rota da OS aparecem como JSON.
- O PDF não tem tags.
- O logo ocupa 98% da OS (246 KB).

**Pedido de compra**
- Botão "Remover filtro" de 16 px.

**Home e contador**
- `summary` do contador com 16 px de altura.
- Ponto pulsante sem `motion-reduce`.
- Comentário "ADMIN e DEV" errado.
- Hex e classes legadas soltos.

**Orçamento**
- `console.group` de debug no cálculo.

## Padrões sistêmicos

1. Os tokens de foco e de borda são fracos demais.
2. As cores legadas ficam fora do `@theme` do Tailwind v4, então as variantes com opacidade e os prefixos (`hover:`, `focus-visible:`) não existem.
3. A variante outline tem 3,52:1 e é o padrão de todo "Cancelar".
4. Diálogos controlados sem gatilho perdem o foco ao fechar.
5. Pontos de quebra pela largura da tela dentro de cards em coluna.
6. Controles personalizados sem nome ou sem estado.
7. Toast e aviso fixo dizem a mesma coisa duas vezes.
8. Contagens chamadas de "Todos" calculadas sobre uma janela parcial.

## Pontos positivos

**Contador**
- Semântica, `progressbar` com `aria-valuetext` em reais.
- Contraste medido.
- Anima só `transform`, com `motion-reduce`.
- Nenhuma rolagem horizontal em 320 px.

**Acréscimo**
- Rótulos, `inputMode="decimal"`, estados de carregando, erro e vazio.
- "Desfazer" com confirmação.

**OS**
- O aviso de cartão tem 6,57:1.
- Sai em 23 a 57 ms.
- Usa `no-store`.

**Orçamento**
- O #27 elimina o erro 500.
- A faixa tem 8,73:1 e é anunciada.

**Pedido de compra**
- Filtros por aba no `sessionStorage`.
- O estado vazio oferece "Limpar filtros".

## Detector

- **Linha de comando:** 2 `side-tab` em `Financeiro.tsx:199` e `:257`. O código é de fev/2026 e marca títulos, não cards.
- **Navegador:** o comprimento de linha no "Como o contador conta" e a descrição do acréscimo a 4,42:1 são os únicos achados em código de outubro. O resto é do layout ou anterior.
