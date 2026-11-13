import assert from "node:assert/strict"

import {
    descricaoContaAcrescimo,
    isOrigemAcrescimo,
    podeDesfazerAcrescimo,
    proximaOrigemAcrescimo,
    totalAcrescimos,
    valorContrato,
} from "../src/app/obras/lib/acrescimos"
import { validatePaymentPlan } from "../src/app/obras/lib/payment-plan"

// Origem: só "ACRESCIMO-<n>" é acréscimo; entrada e quitação não.
assert.equal(isOrigemAcrescimo("ACRESCIMO-1"), true)
assert.equal(isOrigemAcrescimo("ENTRADA"), false)
assert.equal(isOrigemAcrescimo("QUITACAO"), false)
assert.equal(isOrigemAcrescimo(null), false)

// Primeira origem da obra é a 1; a próxima pula as que já existem, canceladas inclusive.
assert.equal(proximaOrigemAcrescimo([]), "ACRESCIMO-1")
assert.equal(proximaOrigemAcrescimo(["ENTRADA", "QUITACAO", null]), "ACRESCIMO-1")
assert.equal(proximaOrigemAcrescimo(["ENTRADA", "ACRESCIMO-1", "ACRESCIMO-3"]), "ACRESCIMO-4")
assert.ok(proximaOrigemAcrescimo(["ACRESCIMO-99"]).length <= 20, "cabe no varchar(20)")

// Totais em centavos, sem erro de ponto flutuante.
assert.equal(totalAcrescimos([{ valor: 0.1 }, { valor: 0.2 }]), 0.3)
assert.equal(totalAcrescimos(undefined), 0)

// Caso do Ernane: obra de 7.000 com 807,17 de madeira a mais.
const acrescimos = [{ valor: 807.17 }]
assert.equal(valorContrato(7807.17, acrescimos), 7000)

// O plano de pagamento fecha sobre o contrato: cliente que pagou 100% na entrada
// continua sem quitação obrigatória depois do acréscimo.
assert.equal(
    validatePaymentPlan({ valorObra: valorContrato(7807.17, acrescimos), entradaValor: 7000, quitacaoValor: 0 }),
    null,
)
// Sem descontar o acréscimo, a tela passaria a exigir uma quitação que não existe.
assert.equal(validatePaymentPlan({ valorObra: 7807.17, entradaValor: 7000, quitacaoValor: 0 })?.field, "quitacao.valor")

// Desfazer só sem recebimento.
assert.equal(podeDesfazerAcrescimo({ status: "PENDENTE", valorRecebido: 0 }), true)
assert.equal(podeDesfazerAcrescimo({ status: "ATRASADO", valorRecebido: 0 }), true)
assert.equal(podeDesfazerAcrescimo({ status: "PARCIAL", valorRecebido: 100 }), false)
assert.equal(podeDesfazerAcrescimo({ status: "PAGO", valorRecebido: 807.17 }), false)
assert.equal(podeDesfazerAcrescimo({ status: "PENDENTE", valorRecebido: 10 }), false)

// Descrição da conta cabe no varchar(200).
assert.equal(descricaoContaAcrescimo(" Madeira extra ", "Ernane Jr"), "Acréscimo - Madeira extra - Ernane Jr")
assert.ok(descricaoContaAcrescimo("x".repeat(300), "Obra").length <= 200)

console.log("acrescimos: ok")
