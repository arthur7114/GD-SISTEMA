import assert from "node:assert/strict"

import { isPedidoEditLocked, isPedidoIntegrado } from "../src/actions/pedido_compra/edit-lock"

// Pedido não integrado: edição livre, a conta nem existe ainda.
assert.equal(isPedidoEditLocked({ integracaoStatus: "NAO_INTEGRADO", contaAtivaValorPago: 0 }), false)

// Estornado: a conta anterior está cancelada, nada a proteger.
assert.equal(isPedidoEditLocked({ integracaoStatus: "ESTORNADO", contaAtivaValorPago: 0 }), false)

// O caso do vídeo: integrado, conta em aberto sem pagamento.
// A tela travava e obrigava a desintegrar/editar/reintegrar; o backend já
// sincronizava a conta. Agora os dois liberam.
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: 0 }), false)

// Com pagamento registrado, trava dos dois lados.
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: 2826.32 }), true)
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: 0.01 }), true)

// Baixa parcial também trava.
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: 1000 }), true)

// Ausência de conta ativa não trava.
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: null }), false)
assert.equal(isPedidoEditLocked({ integracaoStatus: "INTEGRADO", contaAtivaValorPago: undefined }), false)

// Status vindo em caixa/forma diferente não pode furar a regra.
assert.equal(isPedidoIntegrado("Integrado"), true)
assert.equal(isPedidoIntegrado("integrado"), true)
assert.equal(isPedidoIntegrado(null), false)
assert.equal(isPedidoEditLocked({ integracaoStatus: "Integrado", contaAtivaValorPago: 500 }), true)

console.log("pedido edit lock rules: ok")
