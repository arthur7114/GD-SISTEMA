---
target: fluxo pedido de compra → integração financeira → conta a pagar
total_score: 17
max_score: 40
na_heuristics: 
p0_count: 2
p1_count: 3
timestamp: 2026-09-13T17-51-08Z
slug: src-app-pedido-compra
---
Method: dual-agent (A: design review por leitura de código · B: detector + evidência estática)

## Design Health Score

Superfície **Operate**. Todas as 10 heurísticas se aplicam.

| # | Heurística | Nota | Questão-chave |
|---|-----------|------|---------------|
| 1 | Visibilidade do status | 2 | Badges e saldos bem cobertos, mas `PedidoCompraPageClient` não tem estado de carregando nem de erro: durante o fetch **e quando ele falha**, a tela diz "Nenhum pedido encontrado" |
| 2 | Correspondência com o mundo real | 2 | "Integração financeira", "desintegração operacional", "CP #482". Ninguém na GD diz "desintegrar um pedido" |
| 3 | Controle e liberdade | 1 | Zero `Desfazer` em 23 toasts de sucesso. Dois botões estornam pagamento real em um clique, sem confirmação |
| 4 | Consistência e padrões | 1 | Cinco mecanismos de confirmação diferentes para a mesma classe de ação, incluindo `window.confirm()` nativo ao lado de `AlertDialog` |
| 5 | Prevenção de erro | 1 | O `reversal-guard` protege 1 das 4 portas de estorno |
| 6 | Reconhecimento vs. memorização | 2 | Valor do pedido não repetido no diálogo de integração; lote recusado não nomeia nenhuma conta |
| 7 | Flexibilidade e eficiência | 3 | Kanban + lista, filtro persistido, deep-link, busca por ID que alarga o recorte sozinha |
| 8 | Estética e minimalismo | 2 | Quatro células de UI para dois fatos financeiros; racional de design entregue como copy |
| 9 | Diagnóstico e recuperação | 2 | `rejectedIds` chega da API e é descartado; falhas truncadas em `.slice(0,3)` sem avisar |
| 10 | Ajuda e documentação | 1 | A melhor explicação do modelo está nos comentários de `edit-lock.ts` e `reversal-guard.ts` |
| **Total** | | **17/40** | **Abaixo da faixa típica (20–32)** |

A nota é baixa não por falta de acabamento — a superfície é bem construída e a camada operacional é competente. Cai porque o modelo de segurança é **inconsistente**, e inconsistência em dinheiro pune mais do que feiura.

## Veredito de especificidade

**Parcialmente ancorado. A camada de dados é da Grand Design; a camada de decisão é de qualquer ERP.**

Genuinamente deste produto: categorias Madeira/Telha/Andaime com cor própria; `formatPedidoId(id, obra_id)` — o pedido carrega a obra no identificador, que é como essa gente fala ("o pedido da obra 42"); endereço de entrega com receptor, telefone e link do Maps mais "Copiar dados do cliente" — alguém entendeu que a entrega da maçaranduba é combinada por WhatsApp. A paleta terrosa é escolha, não default.

De qualquer SaaS: **todo o momento de decisão**. `FinanceIntegrationDialog` pede fornecedor, datas, número do documento, observações — e não diz quanto, de qual obra, de qual categoria. `BulkDeleteDialog` é genérico parametrizado por props de texto, compartilhado com recebíveis.

Teste decisivo: troque "obra" por "projeto" e "madeira" por "SKU" e nenhuma tela de decisão muda uma linha. A especificidade parou na listagem e não chegou no diálogo — que é justamente onde o dinheiro se move.

**Scan determinístico:** `detect.mjs` sobre os três diretórios → `[]`, exit 0, 29 arquivos / 8.340 linhas. Validado contra `src/` inteiro (10 achados fora do fluxo), então o zero é real, não falha silenciosa. As regras do detector cobrem "slop" visual — fonte genérica, borda de destaque — e não alcançam alvo de toque, a11y, estado nem contraste. O fluxo passa limpo numa prova que não testa o que aqui importa.

**Overlays visuais:** não existem. Inspeção em navegador pulada — o `.env` vive fora do worktree, `next build` exige `RESEND_API_KEY` e S3, e o banco depende de túnel SSH. Nenhuma afirmação deste relatório vem de render.

## Impressão geral

O produto acertou a ontologia e errou a distribuição. A distinção entre *desfazer um vínculo* e *mexer em caixa* — `hasFinancialImpact` — é exatamente a distinção que a Renata faz na cabeça. O problema é que ela está aplicada em um caminho e ausente em três.

A maior oportunidade não é adicionar mais confirmação. É **reversibilidade**: um "Desfazer" de 30 segundos no toast resolve a classe inteira de erros de clique, inclusive os oito estornos em onze minutos, sem diálogo, sem senha e sem mudar permissão.

## O que está funcionando

**A separação impacto financeiro vs. cancelamento operacional.** `reversal-guard.ts:25-27` distingue tirar uma conta que ninguém pagou de desfazer um pagamento. É a ontologia certa, e é rara.

**A mensagem de permissão negada explica em vez de esconder.** `PayableEditorDialog.tsx:638-646`: quando o usuário não pode estornar, o botão não some — aparece quanto seria devolvido e a quem pedir. Preserva o modelo mental e dá o próximo passo.

**Busca por ID que alarga o recorte sozinha.** `ContasPagarPageClient.tsx:246-254`: digitar `482` na aba "Em aberto" com a conta já paga retorna vazio no padrão clássico; aqui o sistema detecta que o termo é ID e muda para "Todos". Assume a intenção certa.

## Problemas prioritários

### P0-1 — A mesma operação destrutiva tem quatro portas e três níveis de proteção

`estornarIntegracaoFinanceiraPedido` cria lançamentos reversos, zera `valor_pago` e devolve dinheiro ao saldo bancário. As portas:

| Porta | Confirmação | Mostra valor | Exige ADMIN |
|---|---|---|---|
| `PayableEditorDialog` | inline 2 passos | **sim** | **sim** |
| Lista de pedidos, lote | diálogo genérico | não | não |
| `PedidoCompraSummaryModal:560` | **nenhuma** | não | não |
| `PedidoCompraForm:845` | **nenhuma** | não | não |

`/api/pedido_compra/estornar/[id]` e `/estornar/bulk` não chamam `checkPurchaseOrderReversal` e não checam papel.

**Por que importa:** é o incidente dos 8 pedidos em 11 minutos, ainda reproduzível por três caminhos. A correção anterior endureceu a porta pela qual o incidente não passou.

**Correção:** mover o guard para dentro de `estornarIntegracaoFinanceiraPedido` — a função é onde o dinheiro se move. No lote, pedidos com pagamento caem em `failed[]`: o lote processa os inofensivos e devolve os perigosos para tratamento individual. Remover os dois botões sem confirmação.

**Comando:** `/impeccable harden`

### P0-2 — O diálogo que cria uma obrigação financeira não mostra o valor dela

`FinanceIntegrationDialog.tsx:136` diz apenas "Confirme os dados da conta a pagar de 1 pedido". Recebe `pedidoCount`, nunca o valor — mas o chamador tem `expectedValue` de cada pedido em mãos.

**Por que importa:** confirmação sem o número principal é teatro. O Édson clica sem saber se cria conta de R$ 800 ou R$ 8.000 — e o valor é o campo mais provável de ter erro, porque veio de anotação feita na rua horas antes.

**Correção:** header com valor, obra e categoria — "Pedido 42-17 · Obra #42 · R$ 4.280,00". No lote, soma e lista rolável. Passar `orders`, não `pedidoCount`.

**Comando:** `/impeccable clarify`

### P1-3 — A obra mostra "Não integrado" para pedido entregue e pago

`PedidoCompraCardSection.tsx:261-265` tenta três nomes de campo por coerção `any` — `integrado`, `integrated`, `isIntegrated` — e nenhum é `financeiro_integracao_status`, o campo canônico do resto do sistema. Se o payload não trouxer exatamente uma dessas chaves, cai em "Não integrado". E é binário: `ESTORNADO` vira "Não integrado", indistinguível de quem nunca foi ao financeiro.

**Por que importa:** a obra é onde Édson e Josué olham para saber o que falta comprar. Pedido pago aparecendo como pendente gera **compra duplicada de maçaranduba** — o erro mais caro possível aqui, e o único que nenhum lançamento reverso desfaz.

**Correção:** usar `getPedidoFinanceLabel` e `getPedidoFinanceBadgeClass`, os mesmos da lista; tipar o item e eliminar os `as any`; dar rótulo próprio ao `ESTORNADO`.

**Comando:** `/impeccable harden`

### P1-4 — Editar pedido integrado altera a conta a pagar em silêncio

`edit-pedido-compra-db.ts:281-296` atualiza `valor_total`, `data_vencimento` e `fornecedor_id` da conta ativa ao salvar. A UI não mostra aviso nenhum: o `lockedMessage` só aparece quando há pagamento, e o painel financeiro fica `hidden` em modo edit. O feedback é "Pedido atualizado".

**Por que importa:** é a correção de hoje para o ciclo desintegrar→editar→reintegrar, tecnicamente certa, mas trocou lixo visível por mutação invisível. A conta que a Renata conferiu ontem muda de valor e vencimento sem nada na tela dela indicar. É o "estorno sem autorização" que ela pediu para travar, em forma de edição silenciosa.

**Correção:** banner persistente no modo edit — "Vinculado à conta CP #482 (R$ 4.280,00, vence 12/10). Salvar vai atualizar essa conta." Toast nomeando a mudança. O valor anterior já está em `initialData.financeiro_conta_pagar_valor_total` e não é usado em lugar nenhum da UI.

**Comando:** `/impeccable clarify`

### P1-5 — O fluxo não foi feito para o celular, e é no celular que ele acontece

Evidência mecânica: **58 alvos de toque, nenhum ≥ 44px**. O maior controle tem 40px. Os pares confirmar/cancelar do `PayableEditorDialog` — inclusive o estorno de pagamento — estão em `h-7`, 28px. O `Trash2` de remover item vive em `size-8` dentro do ramo `md:hidden`, ou seja, o controle destrutivo de 32px existe **exatamente** no viewport de celular.

Junto: **52 `<Label>` sem vínculo programático** com o input (padrão irmão sem `htmlFor`, e `Label` é Radix puro), **9 botões só-ícone sem nome acessível** — dois deles destrutivos — e `sr-only` aparecendo uma única vez em todo o fluxo. Na lista de pedidos, 3 das 8 colunas somem no celular, entre elas **Integração**.

**Por que importa:** Édson lança de noite, cansado, do celular. Josué usa o sistema pelo celular desde a semana passada. A tela some justamente a informação que evita compra duplicada.

**Correção:** piso de 44px em qualquer controle com consequência financeira; `htmlFor`/`id` nos 52 pares; `aria-label` nos 9; manter Integração visível no celular.

**Comando:** `/impeccable adapt`

### Logo abaixo do corte

**Recusa em lote esconde o que a API já devolve.** `bulk-delete/route.ts:52-57` retorna `rejectedIds`; `BulkDeleteDialog.tsx:50-51` descarta. A Renata seleciona 12, leva um não genérico, abre uma a uma. E como a maioria das contas nasce de pedido, a exclusão em lote quase sempre falha por inteiro.

**`Valor realizado` é campo editável de um dado que o sistema é dono.** O ledger é a fonte (ADR-001) e reescreve o campo; a UI o expõe como `<Input type="number">` e `edit-pedido-compra-db.ts:229` grava `null` quando vem vazio. Abrir e salvar um pedido zera o valor derivado.

**Códigos crus chegando ao usuário.** `/api/pedido_compra/excluir/[id]` devolve `unauthorized`, `PAYLOAD_INVALIDO`, `UNEXPECTED_ERROR`; `PEDIDO_ERROR_BY_CODE` não mapeia os dois últimos, então a string crua vai direto pro toast.

## Red flags por persona

**Édson — compra na rua, lança de noite pelo celular**
- O aviso de trava manda estornar e põe o botão ao lado, 32px, sem confirmação e sem valor. Errar o pedido reverte pagamento real.
- Digitou o valor numa tela; o diálogo de integração não o repete. No celular a tela anterior sumiu — ele confirma de memória.
- Vai preencher "Valor realizado" com o que pagou, porque é o campo que mais faz sentido pra ele, e o sistema sobrescreve.
- Formulário de 6 seções sem rascunho nem autosave. Uma ligação no meio custa tudo — e `RASCUNHO` existe no modelo, só não tem caminho curto na interface.

**Renata — financeiro, conferência diária, "o que mais me irrita é trabalhar duas vezes"**
- Lote recusado sem dizer qual conta, com a resposta certa já trafegando na rede.
- `setSelectedIds([])` a cada `fetchData`: toda recarga apaga a seleção que ela montou.
- Pediu senha para travar estorno. `isAdminOrDev` existe e **não é consultado em nenhuma das portas pelo lado do pedido**.
- A conta que ela conferiu muda de valor sem aviso quando o Édson edita o pedido.
- Abas não exclusivas: "Em aberto" contém Pendente + Parcial + Atrasadas, que também existem como abas próprias.

**Josué — comercial, celular**
- O modal que ele abre para **consultar** tem "Estornar integração" no rodapé, ao lado de "Fechar", sem confirmação.
- Cinco botões `outline` idênticos na toolbar de lote; no celular quebram em duas linhas e a ordem muda.
- Kanban usa `draggable` HTML5, que não funciona em touch — e arrastar para certas colunas dispara o diálogo financeiro, ação que ele pode não ter autoridade para tomar.

## Observações menores

- `PedidoCompraPageClient.tsx:659` — `window.confirm()` nativo com acentuação quebrada: "Esta acao nao pode ser desfeita", enquanto o mesmo arquivo usa `AlertDialog` para o lote.
- `BulkDeleteDialog.tsx:75` — "N contas prontas para exclusão" promete uma validação que não aconteceu; é a contagem da seleção. Não trata singular.
- `PedidoCompraPageClient.tsx:706` — o toast descarta o `flow` que o backend devolve por item. Mesmo depois do estorno, ninguém é informado de que um deles reverteu pagamento real. Verde, sucesso.
- `PedidoCompraForm.tsx:1266` — descrição de seção é racional de design, não conteúdo de usuário.
- 341 hex literais em 17 arquivos, 65 valores distintos, com duplicação por caixa (`#2c201b` 69× vs `#2C201B` 47×).
- `PayableEditorDialog.tsx:669-680` — "Excluir definitivo (admin)" aparece sempre que `isAdminOrDev && !canDelete`, inclusive em conta já cancelada.
- Duas tabelas com `overflow-hidden` em vez de `overflow-x-auto` cortam conteúdo: `PedidoCompraForm.tsx:1358` e `PedidoCompraCardSection.tsx:228`.
- Nenhuma tela tem estado de erro para falha de rede no meio de ação financeira — o `catch` só emite toast e não recarrega, então a tela pode mostrar estado pré-ação depois de algo que talvez tenha completado no servidor.

**Premissas do briefing que a evidência derrubou:** `DESINTEGRACAO_OPERACIONAL`, `NAO_INTEGRADO` e `origem_obra_tipo` existem no código mas **nenhum caminho de render os alcança** — a UI passa por `getPedidoFinanceLabel()`. O vazamento de vocabulário é conceitual, não literal. `focusById()` não existe neste fluxo (é de `ObrasPage`). As 14 grids multi-coluna todas colapsam corretamente. A tabela de `PedidoCompraListTable` já rola, via container do shadcn.

## Perguntas

1. **"Estornar" é ação ou consequência?** Ninguém acorda querendo estornar — quer *corrigir o valor*, *cancelar a compra*, *tirar a conta errada*. Se as três intenções virassem os três comandos, e o estorno virasse efeito que o sistema explica, quantos incidentes deixam de ter porta de entrada?

2. **Por que o Édson lança o pedido duas vezes — uma na cabeça na rua, outra no sistema à noite?** Existe versão de 15 segundos? Obra + fornecedor + valor + foto da nota, criando rascunho que ele completa depois. O modelo já suporta; a interface não oferece.

3. **E se o estorno fosse reversível em vez de confirmado?** 30 segundos de "Desfazer" no toast resolvem a classe inteira de erros de clique, sem diálogo, sem senha, sem permissão nova. Mais barato que tudo acima. Por que a primeira reação foi confirmação em vez de reversibilidade?

4. **A Renata pediu senha. Ela quer barreira ou quer saber quem mexeu?** O `auditLog` grava cada estorno com usuário e flow, e nenhuma tela mostra. Num time de cinco pessoas que se conhecem, "CP #482 estornada por Édson, ontem 21h47" pode travar mais comportamento do que uma senha que todo mundo sabe.

5. **Se pedido e conta a pagar são sempre 1:1, por que são dois objetos na cabeça do usuário?** O produto gasta quatro células de UI tentando reconciliá-los. O que se perde se o pedido simplesmente *tiver* estado de pagamento, e "integração" virar detalhe contábil que ninguém precisa nomear?

6. **Qual é a pior coisa que pode acontecer na GD — estorno errado ou compra duplicada de madeira?** O produto otimiza contra o primeiro. O P1-3 aponta para o segundo.
