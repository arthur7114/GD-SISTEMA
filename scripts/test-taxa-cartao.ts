import assert from "node:assert/strict"

import { parcelasDoCartao, percentualTaxaCartao, taxaCartaoPrevista } from "../src/lib/financial/taxa-cartao"

// Forma de pagamento → parcelas.
assert.equal(parcelasDoCartao("12x"), 12)
assert.equal(parcelasDoCartao(" 21X "), 21)
assert.equal(parcelasDoCartao("Pix"), null)
assert.equal(parcelasDoCartao(null), null)
assert.equal(parcelasDoCartao("0x"), null)

// Pix e forma vazia não têm taxa.
assert.equal(taxaCartaoPrevista(5000, "Pix"), 0)
assert.equal(taxaCartaoPrevista(5000, ""), 0)
assert.equal(taxaCartaoPrevista(0, "10x"), 0)

// Taxas reais lançadas em outubro/2026 batem com a tabela.
assert.equal(taxaCartaoPrevista(3825, "5x"), 241.36) // Everton
assert.equal(taxaCartaoPrevista(16086, "12x"), 1820.94) // Débora
assert.equal(taxaCartaoPrevista(8072, "21x"), 1407.76) // Wallace
assert.equal(taxaCartaoPrevista(4900, "10x"), 488.04) // Vitor

// O bug: parcelamento fora de 10x e 18x tinha taxa prevista zero.
for (let parcelas = 1; parcelas <= 21; parcelas += 1) {
    assert.ok(percentualTaxaCartao(`${parcelas}x`) > 0, `${parcelas}x precisa de taxa`)
}

// A taxa nunca diminui com mais parcelas.
for (let parcelas = 2; parcelas <= 21; parcelas += 1) {
    assert.ok(percentualTaxaCartao(`${parcelas}x`) >= percentualTaxaCartao(`${parcelas - 1}x`))
}

console.log("taxa-cartao: ok")
