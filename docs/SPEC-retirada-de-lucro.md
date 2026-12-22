# SPEC — Fechamento financeiro da obra e retirada de lucro

Status: implementado em 24/11/2026 (branch `feat/retirada-de-lucro`, homologação)

## Objetivo

O dono retira o lucro das obras sem comer o capital de giro.
O sistema diz quanto pode sair agora, de quais obras, e gera a conta a pagar.

Origem: proposta "Controle de lucro e retiradas" enviada pela GD.
Desta proposta ficam as regras de governança: só retira obra validada, registro por retirada, bloqueio acima do liberado.
Fica de fora: dashboard com filtros e gráficos como entrega inicial. Os gráficos saem depois dos mesmos dados.

## Princípio de experiência

Fácil, literal, direta e prática.

- Toda tela termina apontando o próximo passo, com link.
- Botão diz o que faz: "Fechar financeiro", "Retirar R$ 12.400,00", "Ver conta a pagar".
- Valor sempre em reais. Percentual só de apoio.
- Sem jargão na tela: nada de "prestação de contas", "conciliação", "apuração".
- Todo número que bloqueia algo mostra o porquê e o link para resolver.

## Fluxo

```
Obra FINALIZADO
  └─▶ 1. Fechar financeiro ──▶ lucro da obra passa a contar no painel
2. Painel de retiradas: quanto pode sair agora
  └─▶ 3. Escolhe obras OU digita um valor
        └─▶ 4. Confere a divisão por obra (parcial na última)
              └─▶ 5. Confirma ──▶ 1 conta a pagar para o dono ──▶ link para ela
```

## Regras de negócio

### R1. Fechamento

- Só obra com status `FINALIZADO`.
- Pode fechar com conta a pagar ou a receber em aberto. O valor delas fica **travado**.
- Ajustes manuais no fechamento: reserva e imposto, em reais, com motivo obrigatório.
- O fechamento congela os ajustes, quem fechou e quando. Receita, custo e travado são recalculados sempre (ver R2).
- Reabrir: só quem tem o módulo `retiradas`. Motivo obrigatório. Fica no histórico.
- Reabrir não apaga retiradas já feitas. Enquanto reaberta, a obra não aceita retirada nova.

### R2. Saldo da obra

Por obra fechada, sempre calculado na hora:

| Número | Conta |
|---|---|
| Recebido | lançamentos de RECEITA nos centros de custo da obra |
| Pago | lançamentos de DESPESA nos centros de custo da obra, sem categorias excluídas |
| A pagar em aberto | `ContaPagar` da obra com saldo (`valor_total − valor_pago`), sem as de retirada |
| A receber em aberto | `ContaReceber` da obra com saldo (`valor_total − valor_recebido`) |
| **Lucro da obra** | recebido + a receber − pago − a pagar − ajustes |
| **Travado** | a receber em aberto (lucro que ainda não entrou) |
| **Retirado** | soma de `retirada_item` de retiradas não canceladas |
| **Liberado** | lucro da obra − travado − retirado |

Leitura: a conta a pagar em aberto já sai do lucro na hora. A conta a receber só libera quando o dinheiro entra.
Quando uma conta é baixada, o travado se resolve sozinho. Não precisa reabrir.

Base do cálculo: a mesma `LancamentoStrategy` do previsto × realizado (`src/services/financial/realized-strategy.ts`). Um número só no sistema inteiro.

### R3. Dinheiro da GD (capital de giro)

Regra trocada em 22/12/2026. O dinheiro que o cliente adiantou para uma obra ainda não é da GD.

| Número | Conta |
|---|---|
| Caixa | saldo atual das contas bancárias ativas |
| Reserva de cada obra em andamento | recebido − pago − já retirado; se a obra caminha para prejuízo, mais o prejuízo previsto |
| Obras em andamento | soma das reservas de toda obra com status diferente de `FINALIZADO`, com sinal (negativa = a GD adiantou), nunca abaixo de zero no total |
| Outras contas | `ContaPagar` com saldo que não é de obra em andamento, **de qualquer vencimento**, retiradas pendentes incluídas |
| **Dinheiro da GD** | caixa − obras em andamento − outras contas |
| **Pode retirar agora** | menor entre a soma do liberado e o dinheiro da GD, nunca abaixo de zero |

- Pagar uma conta já lançada não muda o número: caixa e reserva (ou caixa e contas) baixam juntos.
- Entrada e quitação de cliente também não mudam. O lucro entra quando a obra vira `FINALIZADO`.
- As contas da obra em andamento não são descontadas à parte: saem da reserva dela ou da quitação. Por isso o número depende de o cliente quitar.
- Prejuízo previsto = a pagar em aberto + pago − recebido − a receber em aberto, quando positivo.
- Despesa fixa futura (marketing, contador, imposto) não é descontada. A tela mostra a média dos 3 últimos meses fechados ao lado do número.

A regra anterior era caixa − contas com vencimento até o fim do mês. Conta do mês seguinte ficava de fora: ao ser paga antes, derrubava o número, e na virada do mês todas entravam de uma vez. Descontar todas as contas também não serve: sem contar a quitação, o resultado fica sempre negativo.

### R4. Retirada

- Beneficiário: o dono, único. Sem campo na tela e sem fornecedor na conta.
- Uma retirada gera **uma** `ContaPagar` para o dono, com o total.
  - Categoria "Retirada de Lucro" (já existe, fora da DRE e do custo da obra).
  - `obra_id` e `centro_custo_id` vazios. A divisão por obra fica em `retirada_item`.
  - Vencimento: data escolhida na tela, padrão hoje.
  - Descrição: "Retirada de lucro #<id> — <n> obras"; número do documento `RET-<id>`; observações com o valor de cada obra.
- A retirada conta no saldo da obra a partir da criação da conta, não do pagamento.
- Por obra: valor ≤ liberado. Bloqueia acima.
- Total acima do dinheiro da GD: permite, com aviso explícito e confirmação ("Esta retirada passa R$ X do dinheiro da GD").

### R5. Divisão automática

Usuário digita o valor total. O sistema:

1. Ordena as obras fechadas com liberado > 0 por `data_conclusao` (mais antiga primeiro), desempate por id.
2. Pega 100% do liberado de cada uma até o valor.
3. A última obra fica parcial com o que falta.
4. Valor maior que a soma do liberado: preenche tudo e mostra "Só R$ X liberado. Ajustei para R$ X."

Usuário pode marcar e desmarcar obras e editar valor por obra depois da sugestão. O total acompanha.

### R6. Cancelamento

- Cancelar a conta a pagar da retirada cancela a retirada. O saldo volta para as obras. Não há campo de cancelamento na retirada: ela vale enquanto a conta não está cancelada. Excluir a conta apaga a retirada junto.
- Conta de retirada com pagamento (total ou parcial) não pode ser cancelada pela retirada. Precisa estornar o pagamento antes, no fluxo de contas a pagar.
- Valor da conta de retirada não é editável. Para mudar: cancela e refaz.

### R7. Data de corte

- A GD não controlava retiradas antes. Não dá para saber o que já saiu das obras antigas.
- Só entram no painel obras com `data_conclusao` ≥ data de corte.
- Data de corte = dia em que a migração roda no banco. Gravada em `FluxoCaixaParametro.retirada_data_corte`. Ainda sem tela para mudar: muda-se pelo banco.
- Exceção: o Admin pode incluir uma obra antiga pelo botão "Incluir obra antiga" (busca por nome). Ela entra no grupo "Finalizadas sem fechamento" e segue o fluxo normal. Guardado em campo novo `obras.retirada_incluida_em` (data + quem incluiu, via auditoria).

### R8. Retirada já paga, lançada fora do painel

Retirada lançada direto em contas a pagar não desconta o saldo de obra nenhuma: o painel mostra liberado a mais.

- O painel avisa quando há conta paga da categoria "Retirada de Lucro", com baixa a partir da data de corte, sem retirada vinculada. As anteriores não geram aviso, mas dá para ligar pela aba "Por mês".
- "Ligar às obras" divide o valor da conta entre obras fechadas com liberado e cria `retirada` + `retirada_item` apontando para a conta que já existe. Não cria conta nem lançamento, não altera a conta e não mexe no caixa.
- Recusa: conta sem baixa total, de outra categoria ou já ligada; soma das obras diferente do valor da conta, em centavos; valor por obra acima do liberado; obra não fechada.
- Trava os fechamentos (por id) e depois a conta, na mesma transação. A chave de idempotência cobre clique duplo.
- "Desfazer ligação", em "Retiradas feitas", apaga só o vínculo. Retirada criada no painel não tem essa opção: cancela-se a conta (R6). A diferença é `contas_pagar.auto_gerado`, verdadeiro só nas criadas pelo painel.

### R9. Resumo por mês

| Número | Conta |
|---|---|
| Lucro das obras concluídas | soma do lucro (R2, com ajustes) das obras `FINALIZADO` com `data_conclusao` no mês; prejuízo desconta |
| Retirado | soma dos lançamentos de despesa da categoria "Retirada de Lucro" com data no mês, ligados a obra ou não |
| Diferença | lucro − retirado |

A retirada conta pela data da baixa, mesmo quando a obra é de outro mês. Retirada a pagar não entra. O mês vai na URL (`/retiradas?mes=AAAA-MM`); valor inválido ou futuro vira o mês atual.

## Telas

### Painel de retiradas (`/retiradas`)

Topo, três números:
- **Pode retirar agora** (grande), com a explicação curta: "as obras têm R$ X liberado, mas só R$ Y do caixa é da GD".
- Liberado nas obras.
- Dinheiro da GD no caixa, com a conta, a média da despesa fixa e a lista "Ver obras em andamento".

Lista de obras:

| Coluna | Conteúdo |
|---|---|
| ☐ | seleção (só obra fechada com liberado > 0) |
| Obra | nome, cliente, data de conclusão; link para a obra |
| Lucro | link para o previsto × realizado |
| Travado | "R$ X · 2 contas", link para as contas |
| Retirado | link para as retiradas da obra |
| Liberado | valor |

Grupos na lista, nesta ordem:
1. Liberadas para retirada.
2. Finalizadas sem fechamento, com botão "Fechar financeiro" na linha.
3. Fechadas sem saldo (recolhido por padrão).

Rodapé fixo com a seleção: "3 obras · R$ 12.400,00 · Retirar". Campo alternativo: "Ou digite quanto quer retirar".

Histórico: aba "Retiradas feitas", com data, valor, obras e link para a conta a pagar.

Resumo: aba "Por mês", com os três números da R9, a lista de obras concluídas e a de retiradas pagas.

Aviso amarelo abaixo do topo com as retiradas já pagas sem obra (R8), uma por linha, com "Ligar às obras".

### Fechar financeiro (modal ou página da obra)

1. Resumo: recebido, pago, lucro da obra, previsto do orçamento ao lado.
2. Em aberto: lista de contas a pagar e a receber, cada uma com link. "R$ X fica travado até essas contas baixarem."
3. Alertas (ver H3).
4. Ajustes: reserva e imposto, com motivo.
5. Botão "Fechar financeiro — liberar R$ X".

Depois de fechar: "Obra fechada. R$ X liberado para retirada." + link "Ir para retiradas".

### Tela de retirada

- Data de vencimento da conta a pagar, hoje ou futura. O dia em que o dinheiro saiu vai na baixa, que aceita data passada.
- Linhas por obra: liberado, valor a retirar (editável), "parcial" quando for o caso.
- Total, dinheiro da GD, aviso se passar dele.
- Botão "Retirar R$ X".
- Sucesso: "Retirada de R$ X criada" + "Ver conta a pagar" (link direto) + "Voltar para retiradas".

### Na conta a pagar

Conta de retirada mostra a origem: "Retirada de 24/11 — 3 obras" com link para a retirada e para cada obra.

## Modelos

```prisma
model obra_fechamento {
  id               Int       @id @default(autoincrement())
  obra_id          Int       @unique
  ajuste_reserva   Decimal   @default(0) @db.Decimal(15, 2)
  ajuste_imposto   Decimal   @default(0) @db.Decimal(15, 2)
  ajuste_motivo    String?   @db.Text
  // foto no momento do fechamento, só para histórico
  snapshot         Json
  fechado_por      Int
  fechado_em       DateTime  @default(now())
  reaberto_em      DateTime?
  reaberto_por     Int?
  reaberto_motivo  String?   @db.Text
}

model retirada {
  id             Int       @id @default(autoincrement())
  valor_total    Decimal   @db.Decimal(15, 2)
  conta_pagar_id Int       @unique
  idempotency_key String   @unique
  criado_por     Int
  criado_em      DateTime  @default(now())
  cancelada_em   DateTime?
  itens          retirada_item[]
}

model retirada_item {
  id          Int     @id @default(autoincrement())
  retirada_id Int
  obra_id     Int
  valor       Decimal @db.Decimal(15, 2)
  @@unique([retirada_id, obra_id])
  @@index([obra_id])
}
```

Histórico de fechar e reabrir: tabela de eventos ou a auditoria existente (`withAuditUser`). Decidir na implementação; precisa ter quem, quando e motivo.

A `ContaPagar` da retirada não usa `obra_id` nem `origem_obra_tipo`, então não esbarra no unique `ux_contas_pagar_obra_origem_parcela`.

Acesso: só Admin/Dev. A rota `/retiradas` checa o papel na página e em cada ação; o item do menu só aparece para Admin/Dev. Ela não entra no catálogo de módulos de propósito: papel sem configuração herdaria acesso.

## Harden

### H1. Dinheiro

- Tudo em `Decimal` de ponta a ponta. Nada de `number` em soma de dinheiro no servidor.
- Arredonda em centavos só na exibição e na gravação. Divisão automática trabalha em centavos inteiros; a parcial absorve a diferença.
- Input de valor aceita "12.400", "12400,50", "R$ 12.400,50". Rejeita negativo, zero e mais de 2 casas.
- Soma dos itens tem que bater com `valor_total` da retirada e da conta a pagar. Validado no servidor, não só na tela.

### H2. Concorrência e duplicidade

- Criar retirada roda em uma transação: trava as linhas de `obra_fechamento` das obras envolvidas (`SELECT … FOR UPDATE`), recalcula o liberado de cada uma, valida, grava retirada + itens + conta a pagar. Tudo ou nada.
- Dois usuários retirando da mesma obra ao mesmo tempo: o segundo recebe "O liberado da obra X mudou para R$ Y. Revise." e volta para a tela com os valores novos.
- Duplo clique e reenvio: `idempotency_key` gerada ao abrir a tela. Repetir devolve a mesma retirada, não cria outra.
- Fechar a mesma obra duas vezes: `obra_id @unique` em `obra_fechamento`; segundo clique vira no-op com a mensagem "Obra já fechada".
- Timeout de transação: respeitar o limite já usado nos scripts que escrevem em prod (túnel). Transação curta, sem chamada externa dentro.

### H3. Dados que mentem no fechamento

Antes de fechar, a tela alerta (não bloqueia) com link para resolver:

- Pedido de compra da obra não integrado ao financeiro (`financeiro_integracao_status = NAO_INTEGRADO`) ou em status anterior a ENTREGUE: o custo pode estar faltando.
- Conta a pagar da obra sem centro de custo: não entra no "pago" quando baixar.
- Lucro da obra negativo: "Esta obra deu prejuízo de R$ X. Nada a retirar." Fecha mesmo assim, liberado = 0.
- Lucro muito acima do previsto (mais de 2× o lucro do orçamento): "Lucro bem acima do previsto. Confira se faltam custos."
- Obra sem `budget_snapshot`: mostra só o realizado, sem comparação.

### H4. O número muda depois

- Entrou custo depois de uma retirada e o liberado ficou negativo: obra aparece com "Retirado R$ X acima do lucro" em destaque no painel. Não bloqueia nada, avisa.
- Obra saiu de `FINALIZADO` (alguém voltou o status): fechamento fica suspenso, obra some do liberado, aparece no topo como "Obra reaberta depois do fechamento".
- Conta a receber cancelada: o travado some e o lucro cai junto. Sem ação.
- Lançamento excluído ou estornado no centro de custo: recalcula na próxima leitura, sem cache.

### H5. Dinheiro da GD

- Zero ou negativo: "O dinheiro do caixa já tem dono." Pode retirar agora = R$ 0. Retirar continua possível com confirmação dupla.
- Contas recorrentes do mês ainda não geradas não entram na conta. Mostrar a nota "Contas recorrentes ainda não lançadas não entram aqui" se existir recorrência sem a parcela do mês.
- Obra que volta de `FINALIZADO` passa a ser reservada, sem contar de novo o que já foi retirado dela.
- Conta bancária inativa não entra no caixa.

### H6. Estados de tela

- Vazio sem obra fechada: "Nenhuma obra fechada ainda. Feche uma obra finalizada para liberar o lucro." + lista das finalizadas com "Fechar financeiro".
- Vazio com tudo retirado: "Todo o lucro liberado já foi retirado."
- Carregando: skeleton na lista e nos três números; botões desabilitados.
- Erro de rede ou servidor: mensagem com "Tentar de novo"; nada de tela branca.
- Sem permissão: rota devolve 403 e o menu não mostra o item.
- Muitas obras: lista paginada ou virtualizada a partir de 100 linhas; seleção mantida ao trocar página.
- Nome de obra e cliente longos: truncar com reticências e título completo no hover.
- Celular: lista vira cards; rodapé de seleção continua fixo.

### H7. Validação e segurança

- Toda action com schema zod. Servidor ignora valor calculado vindo do cliente; recalcula tudo.
- Toda escrita via `withAuditUser`.
- Checagem de Admin/Dev na action, não só na tela.
- `obra_id` validado contra o banco (existe, ativo, obra fechada).

### H8. Testes mínimos

- Divisão automática: valor exato, valor no meio de uma obra, valor acima do liberado, centavos.
- Liberado com conta a pagar aberta, conta a receber aberta, ambas, nenhuma.
- Duas retiradas concorrentes na mesma obra.
- Cancelar retirada pela conta a pagar; tentar cancelar com pagamento parcial.
- Reabrir fechamento com retirada existente.
- Dinheiro da GD: pagar conta de outro mês não muda, obra a caminho do prejuízo, GD adiantando, retirada com vencimento em outro mês e resultado negativo.

## Fora do escopo agora

- Gráficos da proposta (orçado × realizado × retirado; retiradas por mês; situação das obras).
- Percentual padrão de retirada.
- Mais de um beneficiário.
- Aprovação em duas etapas (quem pede ≠ quem aprova).

## Em aberto

- Nenhum ponto em aberto.

## Implementação

| Peça | Arquivo |
|---|---|
| Regras puras (centavos, divisão, teto) | `src/lib/retiradas/calculo.ts` |
| Leitura do banco (saldos, painel, fechamento) | `src/lib/retiradas/dados.ts` |
| Escritas com trava e idempotência | `src/lib/retiradas/operacoes.ts` |
| Server actions (checam Admin) | `src/actions/retiradas/retiradas.ts` |
| Telas | `src/app/retiradas/` |
| Migração | `prisma/migrations/20261124182317_retirada_de_lucro` |
| Testes | `scripts/test-retirada-calculo.ts` (no `npm test`) e `scripts/test-retirada-integracao.ts` (só no banco de teste local) |

Também mudou: a edição de conta a pagar recusa mudar valor ou categoria de conta de retirada; excluir obra com retirada ativa é bloqueado; o editor da conta mostra a origem com link para `/retiradas`.
