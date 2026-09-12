import assert from "node:assert/strict"

import { composeEnderecoObra, extractLogradouro } from "../src/app/obras/lib/endereco-obra"

const quixada = { bairro: "Loteamento Renato Carneiro", cidade: "Quixadá" }

// O caso do grupo: o pedido de compra recebia rua e número sem bairro.
assert.equal(
    composeEnderecoObra({ logradouro: "Rua São José, 120", ...quixada }),
    "Rua São José, 120, Loteamento Renato Carneiro, Quixadá",
)

// Round-trip: abrir a obra para editar devolve só o logradouro.
assert.equal(
    extractLogradouro("Rua São José, 120, Loteamento Renato Carneiro, Quixadá", quixada),
    "Rua São José, 120",
)

// Idempotente: salvar de novo não duplica o sufixo.
const composto = composeEnderecoObra({ logradouro: "Rua São José, 120", ...quixada })
assert.equal(composeEnderecoObra({ logradouro: composto, ...quixada }), composto)
assert.equal(
    composeEnderecoObra({ logradouro: extractLogradouro(composto, quixada), ...quixada }),
    composto,
)

// Endereços antigos, gravados só com o logradouro, continuam sendo lidos como tal.
assert.equal(extractLogradouro("Rua São José, 120", quixada), "Rua São José, 120")
assert.equal(extractLogradouro("Sítio Boa Vista", quixada), "Sítio Boa Vista")

// Quem já digitou o bairro na rua não vê repetição (comparação ignora acento e caixa).
assert.equal(
    composeEnderecoObra({ logradouro: "Rua São José, 120, loteamento renato carneiro", ...quixada }),
    "Rua São José, 120, loteamento renato carneiro, Quixadá",
)

// Cliente sem bairro ou cidade cadastrados: grava o que tem.
assert.equal(composeEnderecoObra({ logradouro: "Rua São José, 120" }), "Rua São José, 120")
assert.equal(
    composeEnderecoObra({ logradouro: "Rua São José, 120", bairro: "", cidade: "Quixadá" }),
    "Rua São José, 120, Quixadá",
)

// Logradouro vazio não vira uma linha só de bairro e cidade.
assert.equal(composeEnderecoObra({ logradouro: "", ...quixada }), "")
assert.equal(composeEnderecoObra({ logradouro: null, ...quixada }), "")

// Espaçamento sujo é normalizado.
assert.equal(
    composeEnderecoObra({ logradouro: "  Rua São José,   120  ", ...quixada }),
    "Rua São José, 120, Loteamento Renato Carneiro, Quixadá",
)

console.log("endereco obra composition: ok")
