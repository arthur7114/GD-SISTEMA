---
name: conciliar-extrato
description: Use quando o usuário mandar um extrato bancário (OFX, PDF, CSV, planilha ou print) ou pedir para conferir se o saldo do sistema bate com o banco. Cruza o extrato com os lançamentos, explica as diferenças e, com o ok do usuário, marca os conferidos e resolve o que faltou.
---

# Conciliar extrato bancário

Objetivo: o saldo do sistema bater com o saldo do banco no fim do período, e cada diferença ter uma explicação.

## 1. Identifique a conta e o período

- `buscar_cadastro` com `tipo: "conta_bancaria"` e o nome do banco que o usuário citou. Se houver mais de uma conta do mesmo banco, pergunte qual é.
- O período sai do próprio extrato. Anote o **saldo final** que o banco mostra: ele é a prova da conciliação.

## 2. Leia o extrato

- **OFX:** mande o texto bruto inteiro em `ofx`. A ferramenta lê as transações e o saldo final sozinha.
- **PDF, CSV, planilha ou print:** extraia as linhas e mande em `transacoes` como `{ data: "AAAA-MM-DD", valor, descricao }`.
  - **Saída é negativa, entrada é positiva.**
  - Ignore linhas de saldo do dia, "saldo anterior" e totais: são saldo, não transação.
  - Aplicação e resgate automáticos de investimento contam como transação só se o sistema controla a conta de investimento. Na dúvida, pergunte.
  - Mande `saldo_final_extrato` com o saldo do banco no fim do período.
  - Confira a soma: saldo inicial do extrato + transações = saldo final. Se não fechar, falta linha na leitura. Releia antes de seguir.

## 3. Rode a conferência

`conciliar_extrato` com `conta_bancaria_id`, o extrato e `tolerancia_dias` (padrão 3; use até 5 em mês com feriado). Ela não grava nada e devolve:

- `resumo` e `saldo.diferenca`: o quanto o sistema difere do banco no fim do período.
- `so_no_extrato`: movimento do banco que o sistema não tem. Normalmente é conta que não foi lançada ou baixa que não foi dada. Vem com sugestões de contas do mesmo valor.
- `so_no_sistema`: lançamento do sistema que o banco não mostra. Pode ser baixa com data ou conta bancária errada, valor diferente, ou pagamento que ainda não compensou.
- `conciliados_com_data_diferente`: bateu o valor, mas com data diferente. Vale avisar quando forem mais de 2 dias.
- `conciliados_ainda_nao_conferidos`: ids prontos para marcar como conferidos.

## 4. Explique o resultado

Responda nesta ordem, curto:
1. **Bateu ou não:** "Saldo do banco R$ X, sistema R$ Y, diferença R$ Z."
2. Uma tabela de `so_no_extrato`: data, descrição do banco, valor e sugestão (conta encontrada ou "lançar nova").
3. Uma tabela de `so_no_sistema`: data, descrição, valor e a causa provável.
4. Se a soma dos itens explicar exatamente a diferença, diga isso. Se não explicar, diga quanto ainda falta achar.

## 5. Resolva, com o ok do usuário

- **Marcar conferidos:** `marcar_conferidos` com `conciliados_ainda_nao_conferidos` (gravação em duas etapas).
- **Baixa que faltou** (a conta existe, mas está em aberto): `baixar_conta` na data e no valor do banco. Veja a skill `baixa-com-comprovante`.
- **Conta que não existe:** `lancar_conta` e depois `baixar_conta`. Veja `lancar-contas`. Tarifa bancária, IOF e juros costumam entrar aqui: pergunte a categoria uma vez e reaproveite.
- **Baixa errada no sistema:** `estornar_baixa` e baixar de novo do jeito certo. Isso é destrutivo: explique antes o que vai acontecer.

Depois das correções, rode `conciliar_extrato` de novo e mostre que a diferença zerou. Se o usuário quiser o histórico, `listar_lancamentos` mostra o saldo corrido do período.

## Cuidados

- Nunca grave no mesmo passo em que apresenta a conferência. Primeiro explique, depois peça o ok.
- `saldos_bancarios` mostra o saldo guardado e o recalculado de cada conta. Se esses dois forem diferentes, existe lançamento que não mexeu no saldo: avise, porque isso não se resolve pelo extrato.
