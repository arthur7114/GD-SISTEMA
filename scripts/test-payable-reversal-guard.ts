import assert from "node:assert/strict"

import { checkPurchaseOrderReversal } from "../src/actions/financeiro/payables/reversal-guard"

function deny(result: ReturnType<typeof checkPurchaseOrderReversal>) {
    assert.equal(result.allowed, false)
    return result as Extract<typeof result, { allowed: false }>
}

const semPagamento = { status: "PENDENTE", valorPago: 0, hasLancamentos: false }
const paga = { status: "PAGO", valorPago: 1326, hasLancamentos: true }
const parcial = { status: "PARCIAL", valorPago: 2800, hasLancamentos: true }

// Pedido integrado e sem pagamento: desintegrar é reversível, segue livre.
assert.deepEqual(checkPurchaseOrderReversal({ ...semPagamento, confirmed: false, isAdminOrDev: false }), {
    allowed: true,
})

// Conta já cancelada: não há integração para estornar.
assert.equal(
    deny(
        checkPurchaseOrderReversal({
            status: "CANCELADO",
            valorPago: 0,
            hasLancamentos: false,
            confirmed: true,
            isAdminOrDev: true,
        }),
    ).code,
    "INTEGRACAO_JA_CANCELADA",
)

// O bug do grupo: excluir uma conta paga estornava o pagamento em silêncio.
// Agora exige confirmação explícita, mesmo para ADMIN.
assert.equal(
    deny(checkPurchaseOrderReversal({ ...paga, confirmed: false, isAdminOrDev: true })).code,
    "ESTORNO_REQUER_CONFIRMACAO",
)
assert.equal(
    deny(checkPurchaseOrderReversal({ ...paga, confirmed: false, isAdminOrDev: false })).code,
    "ESTORNO_REQUER_CONFIRMACAO",
)

// Confirmado, mas sem autorização: bloqueia (pedido da Renata em 11/09).
assert.equal(
    deny(checkPurchaseOrderReversal({ ...paga, confirmed: true, isAdminOrDev: false })).code,
    "ESTORNO_REQUER_AUTORIZACAO",
)

// Baixa parcial conta como impacto financeiro.
assert.equal(
    deny(checkPurchaseOrderReversal({ ...parcial, confirmed: true, isAdminOrDev: false })).code,
    "ESTORNO_REQUER_AUTORIZACAO",
)

// Lançamento sem valor pago (estorno anterior) também conta como impacto.
assert.equal(
    deny(
        checkPurchaseOrderReversal({
            status: "PENDENTE",
            valorPago: 0,
            hasLancamentos: true,
            confirmed: false,
            isAdminOrDev: true,
        }),
    ).code,
    "ESTORNO_REQUER_CONFIRMACAO",
)

// Caminho feliz: ADMIN confirmando o estorno de uma conta paga.
assert.deepEqual(checkPurchaseOrderReversal({ ...paga, confirmed: true, isAdminOrDev: true }), { allowed: true })
assert.deepEqual(checkPurchaseOrderReversal({ ...parcial, confirmed: true, isAdminOrDev: true }), { allowed: true })

console.log("payable reversal guard: ok")
