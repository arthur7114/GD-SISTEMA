import assert from "node:assert/strict"

import {
    isPagamentoIntegralNaEntrada,
    isQuitacaoObrigatoria,
    quitacaoRestante,
    validatePaymentPlan,
} from "../src/app/obras/lib/payment-plan"

// Caso padrão 60/40: quitação continua obrigatória.
assert.equal(isQuitacaoObrigatoria({ valorObra: 8970, entradaValor: 5382 }), true)
assert.equal(
    validatePaymentPlan({ valorObra: 8970, entradaValor: 5382, quitacaoValor: 0 })?.field,
    "quitacao.valor",
)
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 5382, quitacaoValor: 3588 }), null)
assert.equal(quitacaoRestante({ valorObra: 8970, entradaValor: 5382, quitacaoValor: 0 }), 3588)

// O caso do Josué: cliente paga 100% na entrada, quitação zerada passa a ser válida.
assert.equal(isPagamentoIntegralNaEntrada({ valorObra: 8970, entradaValor: 8970 }), true)
assert.equal(isQuitacaoObrigatoria({ valorObra: 8970, entradaValor: 8970 }), false)
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 8970, quitacaoValor: 0 }), null)
assert.equal(quitacaoRestante({ valorObra: 8970, entradaValor: 8970, quitacaoValor: 0 }), 0)

// Entrada ainda é obrigatória.
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 0, quitacaoValor: 0 })?.field, "entrada.valor")

// Entrada maior que a obra é erro de digitação, não pagamento integral.
assert.equal(
    validatePaymentPlan({ valorObra: 8970, entradaValor: 9970, quitacaoValor: 0 })?.field,
    "entrada.valor",
)

// A gambiarra de R$ 1,00 continua salvando, mas deixa de ser necessária.
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 8970, quitacaoValor: 1 }), null)

console.log("obra payment plan rules: ok")
