import assert from "node:assert/strict"

import { assertEstornoAutorizado } from "../src/actions/pedido_compra/manage-finance-integration"

function code(fn: () => void) {
    try {
        fn()
        return null
    } catch (error) {
        return (error as { code?: string }).code ?? null
    }
}

// Pedido sem pagamento: desintegrar não toca em caixa, passa por qualquer porta.
assert.equal(code(() => assertEstornoAutorizado(1, false, undefined)), null)
assert.equal(code(() => assertEstornoAutorizado(1, false, { confirmedFinancialReversal: false })), null)

// Com pagamento e sem confirmação: barra, mesmo para ADMIN.
assert.equal(
    code(() => assertEstornoAutorizado(311, true, { isAdminOrDev: true })),
    "ESTORNO_REQUER_CONFIRMACAO",
)
assert.equal(code(() => assertEstornoAutorizado(311, true, undefined)), "ESTORNO_REQUER_CONFIRMACAO")

// Confirmado mas sem permissão: barra (pedido da Renata em 11/09).
assert.equal(
    code(() => assertEstornoAutorizado(311, true, { confirmedFinancialReversal: true, isAdminOrDev: false })),
    "ESTORNO_REQUER_AUTORIZACAO",
)

// Caminho feliz.
assert.equal(
    code(() => assertEstornoAutorizado(311, true, { confirmedFinancialReversal: true, isAdminOrDev: true })),
    null,
)

// O incidente de 09/09: oito pedidos em lote, um deles pago. Sem confirmação,
// os sete sem pagamento passam e só o pago é barrado.
const lote = [false, false, false, false, false, false, false, true]
const resultados = lote.map((impacted, i) =>
    code(() => assertEstornoAutorizado(i, impacted, { isAdminOrDev: true })),
)
assert.equal(resultados.filter((r) => r === null).length, 7)
assert.equal(resultados.filter((r) => r === "ESTORNO_REQUER_CONFIRMACAO").length, 1)

console.log("estorno authorization: ok")
