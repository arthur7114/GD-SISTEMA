import assert from "node:assert/strict"

import { itensSemPreco } from "../src/lib/orcamento/itens-sem-preco"

// Item que o fornecedor não tem entra com R$ 0 e precisa aparecer no aviso.
assert.deepEqual(
    itensSemPreco([
        { nome: "Linha 11,5cm", preco: 0 },
        { nome: "Caibro", preco: 8 },
        { nome: "Linha 25cm", preco: null },
    ]),
    ["Linha 11,5cm", "Linha 25cm"]
)

// O mesmo item em dois componentes aparece uma vez só.
assert.deepEqual(
    itensSemPreco([
        { nome: "Linha 11,5cm", preco: 0 },
        { nome: "Linha 11,5cm ", preco: "0" },
    ]),
    ["Linha 11,5cm"]
)

// Linha vazia (sem nome) é o usuário montando o item: não é aviso.
assert.deepEqual(itensSemPreco([{ nome: "", preco: 0 }, { nome: null, preco: 0 }]), [])

// Preço em texto vindo de input também vale.
assert.deepEqual(itensSemPreco([{ nome: "Ripa", preco: "4.18" }]), [])

console.log("itens sem preco: ok")
