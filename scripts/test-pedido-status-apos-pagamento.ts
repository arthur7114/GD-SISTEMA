import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { PedidoCompraStatus, StatusFinanceiro } from "@prisma/client"

import { resolvePedidoStatusAposPagamento } from "../src/actions/pedido_compra/manage-finance-integration"

const { PAGO, PARCIAL, PENDENTE, CANCELADO } = StatusFinanceiro
const { AGUARDANDO_PAGAMENTO, AGUARDANDO_ENTREGA, ENTREGUE, EM_COMPRA } = PedidoCompraStatus

// Quitar a conta leva o pedido que aguarda pagamento para aguardando entrega (caso PC-0362 / conta #820).
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: AGUARDANDO_PAGAMENTO,
    contasStatus: [PAGO],
    contaStatusAntes: PENDENTE,
    contaStatusDepois: PAGO,
  }),
  AGUARDANDO_ENTREGA,
)

// Conta antiga cancelada não segura o pedido.
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: AGUARDANDO_PAGAMENTO,
    contasStatus: [CANCELADO, PAGO],
    contaStatusAntes: PARCIAL,
    contaStatusDepois: PAGO,
  }),
  AGUARDANDO_ENTREGA,
)

// Pagamento parcial não avança.
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: AGUARDANDO_PAGAMENTO,
    contasStatus: [PARCIAL],
    contaStatusAntes: PENDENTE,
    contaStatusDepois: PARCIAL,
  }),
  null,
)

// Status escolhido à mão fora do par pagamento/entrega fica como está.
for (const pedidoStatus of [EM_COMPRA, ENTREGUE]) {
  assert.equal(
    resolvePedidoStatusAposPagamento({
      pedidoStatus,
      contasStatus: [PAGO],
      contaStatusAntes: PENDENTE,
      contaStatusDepois: PAGO,
    }),
    null,
  )
}

// Estornar a quitação devolve o pedido para aguardando pagamento.
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: AGUARDANDO_ENTREGA,
    contasStatus: [PARCIAL],
    contaStatusAntes: PAGO,
    contaStatusDepois: PARCIAL,
  }),
  AGUARDANDO_PAGAMENTO,
)

// Estorno não desfaz entrega.
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: ENTREGUE,
    contasStatus: [PENDENTE],
    contaStatusAntes: PAGO,
    contaStatusDepois: PENDENTE,
  }),
  null,
)

// Pedido posto em aguardando entrega antes de pagar não volta por movimento em conta que não estava quitada.
assert.equal(
  resolvePedidoStatusAposPagamento({
    pedidoStatus: AGUARDANDO_ENTREGA,
    contasStatus: [PENDENTE],
    contaStatusAntes: PARCIAL,
    contaStatusDepois: PENDENTE,
  }),
  null,
)

// Todos os caminhos que quitam ou desfazem quitação sincronizam o status do pedido.
const callers = [
  "src/actions/financeiro/payables/pay.ts",
  "src/actions/financeiro/payables/update.ts",
  "src/actions/financeiro/payables/revert.ts",
  "src/actions/financeiro/transactions/manage-transactions.ts",
]
for (const path of callers) {
  assert.match(
    readFileSync(resolve(process.cwd(), path), "utf8"),
    /syncPedidoCompraStatusAposPagamentoInTransaction\(tx,/,
    `${path} deve sincronizar o status do pedido de compra`,
  )
}

console.log("pedido-status-apos-pagamento: ok")
