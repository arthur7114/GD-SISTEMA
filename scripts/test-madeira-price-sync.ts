import assert from "node:assert/strict"

import {
    sincronizarPrecosMadeira,
    type MadeiraSincronizavel,
} from "../src/lib/orcamento/madeira-price-sync"

const catalogo = [
    { nome: "Massaranduba 6x12", preco: 41.21 },
    { nome: "Cambará 5x6", preco: 32.35 },
]

// Preço vindo do catálogo continua sendo atualizado quando a tabela muda.
const desatualizado: MadeiraSincronizavel[] = [{ nome: "Massaranduba 6x12", preco: 38.9 }]
const r1 = sincronizarPrecosMadeira(desatualizado, catalogo)
assert.equal(r1.atualizados, 1)
assert.equal(r1.itens[0].preco, 41.21)
assert.deepEqual(r1.preservados, [])

// O bug do vídeo: preço digitado à mão (65,00) não pode virar 41,21 ao reabrir.
const manual: MadeiraSincronizavel[] = [{ nome: "Massaranduba 6x12", preco: 65, precoManual: true }]
const r2 = sincronizarPrecosMadeira(manual, catalogo)
assert.equal(r2.atualizados, 0)
assert.equal(r2.itens[0].preco, 65)
assert.deepEqual(r2.preservados, ["Massaranduba 6x12"])
// Nada mudou → mesma referência, sem re-render à toa
assert.equal(r2.itens, manual)

// Preço manual que coincide com a tabela não vira aviso.
const coincide: MadeiraSincronizavel[] = [{ nome: "Cambará 5x6", preco: 32.35, precoManual: true }]
const r3 = sincronizarPrecosMadeira(coincide, catalogo)
assert.equal(r3.atualizados, 0)
assert.deepEqual(r3.preservados, [])

// Manual e automático convivem na mesma lista.
const misto: MadeiraSincronizavel[] = [
    { nome: "Massaranduba 6x12", preco: 65, precoManual: true },
    { nome: "Cambará 5x6", preco: 30 },
]
const r4 = sincronizarPrecosMadeira(misto, catalogo)
assert.equal(r4.atualizados, 1)
assert.equal(r4.itens[0].preco, 65)
assert.equal(r4.itens[1].preco, 32.35)
assert.deepEqual(r4.preservados, ["Massaranduba 6x12"])

// Item fora do catálogo do fornecedor é reportado, nunca zerado.
const fora: MadeiraSincronizavel[] = [{ nome: "Ipê 5x6", preco: 88 }]
const r5 = sincronizarPrecosMadeira(fora, catalogo)
assert.equal(r5.atualizados, 0)
assert.equal(r5.itens[0].preco, 88)
assert.deepEqual(r5.ausentes, ["Ipê 5x6"])

// Nomes repetidos aparecem uma vez só nos avisos.
const repetidos: MadeiraSincronizavel[] = [
    { nome: "Ipê 5x6", preco: 88 },
    { nome: "Ipê 5x6", preco: 90 },
]
assert.deepEqual(sincronizarPrecosMadeira(repetidos, catalogo).ausentes, ["Ipê 5x6"])

console.log("madeira price sync: ok")
