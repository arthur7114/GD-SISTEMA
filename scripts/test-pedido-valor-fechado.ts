import assert from "node:assert/strict"

import { calculatePedidoAmount } from "../src/actions/pedido_compra/manage-finance-integration"

const itens = [{ total: 441.15 }, { total: 543.6 }, { total: 103.6 }]

// Sem valor fechado, nada muda: itens + frete, como sempre foi.
assert.equal(calculatePedidoAmount({ itens, frete: 0 }).toFixed(2), "1088.35")
assert.equal(calculatePedidoAmount({ itens, frete: 50 }).toFixed(2), "1138.35")
assert.equal(calculatePedidoAmount({ itens, frete: null }).toFixed(2), "1088.35")

// O caso do vídeo: soma dá 1.088,35, mas o fornecedor fecha em 1.143.
// Antes só dava para chegar nesse número inflando o frete.
assert.equal(calculatePedidoAmount({ itens, frete: 0, valor_fechado: 1143 }).toFixed(2), "1143.00")

// Valor fechado substitui, não soma: o frete já está embutido na negociação.
assert.equal(calculatePedidoAmount({ itens, frete: 50, valor_fechado: 1143 }).toFixed(2), "1143.00")

// Também funciona para baixo (desconto fechado com o fornecedor).
assert.equal(calculatePedidoAmount({ itens, frete: 0, valor_fechado: 1000 }).toFixed(2), "1000.00")

// String e Decimal-like são aceitos, como no resto do módulo.
assert.equal(calculatePedidoAmount({ itens, valor_fechado: "1143.00" }).toFixed(2), "1143.00")

// null/undefined = campo não preenchido → volta ao somatório.
assert.equal(calculatePedidoAmount({ itens, frete: 0, valor_fechado: null }).toFixed(2), "1088.35")
assert.equal(calculatePedidoAmount({ itens, frete: 0, valor_fechado: undefined }).toFixed(2), "1088.35")

// Pedido sem itens e sem valor fechado continua zerado (barrado na aprovação).
assert.equal(calculatePedidoAmount({ itens: [], frete: 0 }).toFixed(2), "0.00")

console.log("pedido valor fechado: ok")
