---
name: agenda-financeira
description: Use quando o usuário perguntar o que vence hoje, nesta semana ou no mês, o que está atrasado, quanto tem a receber, ou como está o caixa. Monta a agenda de pagamentos e recebimentos com o saldo das contas bancárias e aponta o que precisa de ação.
---

# Agenda financeira e caixa

Só leitura: nada aqui grava. Para agir sobre um item, use as outras skills.

## Montar a agenda

1. **Saldos:** `saldos_bancarios`. Use o saldo de cada conta ativa e some o total. Se o saldo guardado e o recalculado de alguma conta forem diferentes, avise: existe lançamento que não mexeu no saldo, e vale conciliar (`conciliar-extrato`).
2. **Atrasadas:** `listar_contas` com `tipo: "pagar"` e `status: ["ATRASADO"]`, e o mesmo para `receber`.
3. **A vencer no período** (padrão: hoje até daqui a 7 dias): `listar_contas` com `status: ["PENDENTE", "PARCIAL"]`, `vencimento_de` e `vencimento_ate`, para `pagar` e para `receber`.
4. Contas `PARCIAL`: o que conta é o **saldo em aberto**, não o valor total.
5. Use `pagina` se vier o máximo de linhas (`limite` vai até 200).

## Apresentar

Nesta ordem, curto:

1. **Caixa hoje:** total e saldo por conta bancária.
2. **Atrasadas:** a pagar e a receber, com dias de atraso e as maiores primeiro.
3. **Próximos dias:** uma tabela por dia com o que sai e o que entra, e o **saldo projetado** acumulado (caixa de hoje − pagamentos + recebimentos).
4. **Atenção:** o dia em que o saldo projetado fica negativo, os clientes com recebimento atrasado e as contas grandes sem categoria ou sem fornecedor.

Valores em R$ com duas casas e datas em DD/MM. Se o usuário pedir para filtrar por obra, use `obra_id` (via `buscar_cadastro` com `tipo: "obra"`) no `listar_contas`.

## Ações que costumam vir depois

- "Paguei essa": `baixa-com-comprovante`.
- "Lança essa que faltou": `lancar-contas`.
- "Cobra o cliente": monte a mensagem de cobrança com valor, vencimento e descrição. Quem envia é o usuário: o conector não manda mensagem.
