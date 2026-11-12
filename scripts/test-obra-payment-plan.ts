import assert from "node:assert/strict"

import {
    DIVISOES_PAGAMENTO,
    dividirPagamento,
    divisaoAtual,
    isPagamentoIntegralNaEntrada,
    isQuitacaoObrigatoria,
    percentualDoContrato,
    quitacaoParaEntrada,
    quitacaoRestante,
    somaFechaContrato,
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

// A gambiarra de R$ 1,00 deixou de passar: a soma não fecha o contrato.
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 8970, quitacaoValor: 1 })?.field, "entrada.valor")

// Soma que não fecha: a mais ou a menos.
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 6000, quitacaoValor: 3588 })?.field, "entrada.valor")
assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: 5000, quitacaoValor: 3588 })?.field, "entrada.valor")
assert.equal(somaFechaContrato({ valorObra: 1000.01, entradaValor: 500.01, quitacaoValor: 500 }), true)
assert.equal(somaFechaContrato({ valorObra: 0.3, entradaValor: 0.1, quitacaoValor: 0.2 }), true)

// Percentual como o contrato imprime.
assert.equal(percentualDoContrato(3588, 8970), "40%")
assert.equal(percentualDoContrato(4250, 8500), "50%")
assert.equal(percentualDoContrato(1000, 3000), "33,3%")
assert.equal(percentualDoContrato(100, 0), "")

// Atalhos de divisão: entrada + quitação sempre fecham o valor da obra.
assert.deepEqual(dividirPagamento(8970, 60), { entrada: 5382, quitacao: 3588 })
assert.deepEqual(dividirPagamento(8500, 50), { entrada: 4250, quitacao: 4250 })
assert.deepEqual(dividirPagamento(8970, 100), { entrada: 8970, quitacao: 0 })
assert.deepEqual(dividirPagamento(1000.01, 50), { entrada: 500.01, quitacao: 500 })
assert.deepEqual(dividirPagamento(0, 60), { entrada: 0, quitacao: 0 })
for (const d of DIVISOES_PAGAMENTO) {
    const v = dividirPagamento(8970, d.percentualEntrada)
    assert.equal(validatePaymentPlan({ valorObra: 8970, entradaValor: v.entrada, quitacaoValor: v.quitacao }), null)
}

// Reconhece a divisão já lançada; divisão própria não marca nenhum atalho.
assert.equal(divisaoAtual({ valorObra: 8970, entradaValor: 5382, quitacaoValor: 3588 }), "60-40")
assert.equal(divisaoAtual({ valorObra: 8500, entradaValor: 4250, quitacaoValor: 4250 }), "50-50")
assert.equal(divisaoAtual({ valorObra: 8970, entradaValor: 8970, quitacaoValor: 0 }), "100")
assert.equal(divisaoAtual({ valorObra: 8970, entradaValor: 6000, quitacaoValor: 2970 }), null)
assert.equal(divisaoAtual({ valorObra: 8970, entradaValor: 5382, quitacaoValor: 0 }), null)

// Quitação ao mudar a entrada: sem saldo, forma e status saem; com saldo de novo,
// voltam os que a pessoa tinha escolhido (100% na entrada → 60/40 não apaga Pix/Pendente).
const pixPendente = { forma: "Pix", status: "Pendente" }
assert.deepEqual(quitacaoParaEntrada(8970, 8970, { valor: 3588, ...pixPendente }, pixPendente), {
    valor: 0,
    forma: null,
    status: null,
})
assert.deepEqual(quitacaoParaEntrada(8970, 5382, { valor: 0, forma: null, status: null }, pixPendente), {
    valor: 3588,
    ...pixPendente,
})
// Escolha atual vale mais que a guardada.
assert.deepEqual(
    quitacaoParaEntrada(8970, 5382, { valor: 4485, forma: "3x", status: "Efetuado" }, pixPendente),
    { valor: 3588, forma: "3x", status: "Efetuado" },
)
// Nada guardado: continua vazio para a pessoa escolher.
assert.deepEqual(quitacaoParaEntrada(8970, 5382, { valor: 0, forma: null, status: null }, null), {
    valor: 3588,
    forma: null,
    status: null,
})

console.log("obra payment plan rules: ok")
