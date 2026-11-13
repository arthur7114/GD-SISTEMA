import assert from "node:assert/strict"

import {
    contarItens,
    linhaSemPreco,
    linhasSemPreco,
    resumoSemPreco,
    temPreco,
} from "../src/lib/orcamento/itens-sem-preco"

// Item que o fornecedor não tem entra com R$ 0 e precisa aparecer no aviso.
assert.deepEqual(
    linhasSemPreco([
        { nome: "Linha 11,5cm", preco: 0 },
        { nome: "Caibro", preco: 8 },
        { nome: "Linha 25cm", preco: null },
    ]).map((l) => l.nome),
    ["Linha 11,5cm", "Linha 25cm"]
)

// A conta é por linha: a mesma madeira na Travessa e na Pérgola são duas linhas.
const madeiras = [
    { componente: "Colunas Traseiras", nome: "Linha 11,5cm", preco: 0 },
    { componente: "Travessa", nome: "Linha 11,5cm", preco: 0 },
    { componente: "Pérgola", nome: "Linha 11,5cm ", preco: "0" },
    { componente: "Caibros", nome: "Caibro", preco: 8 },
]
assert.equal(linhasSemPreco(madeiras).length, 3)
assert.equal(resumoSemPreco(madeiras), "Linha 11,5cm (Colunas Traseiras, Travessa, Pérgola)")

// Digitar o preço da Travessa não apaga o aviso da Pérgola (antes agrupava por nome).
const travessaCorrigida = madeiras.map((m) => (m.componente === "Travessa" ? { ...m, preco: 31.81 } : m))
assert.equal(linhasSemPreco(travessaCorrigida).length, 2)
assert.equal(resumoSemPreco(travessaCorrigida), "Linha 11,5cm (Colunas Traseiras, Pérgola)")

// Duas madeiras diferentes; componente repetido na mesma madeira vira ×2.
assert.equal(
    resumoSemPreco([
        { componente: "Colunas", nome: "Linha 15cm", preco: 0 },
        { componente: "Colunas", nome: "Linha 15cm", preco: 0 },
        { componente: "Beiral", nome: "Beiral Trab. 15cm", preco: 0 },
    ]),
    "Linha 15cm (Colunas ×2); Beiral Trab. 15cm (Beiral)"
)

// Materiais e telhas não têm componente: fica só o nome, uma vez.
assert.equal(
    resumoSemPreco([
        { nome: "Impermeabilizante", preco: 0 },
        { nome: "Impermeabilizante", preco: 0 },
        { nome: "Pregos", preco: 20 },
    ]),
    "Impermeabilizante"
)

// Muitos grupos: corta e diz quantos faltam (as linhas seguem marcadas na tabela).
const muitos = Array.from({ length: 10 }, (_, i) => ({ nome: `Madeira ${i + 1}`, preco: 0 }))
assert.equal(
    resumoSemPreco(muitos, 8),
    "Madeira 1; Madeira 2; Madeira 3; Madeira 4; Madeira 5; Madeira 6; Madeira 7; Madeira 8 e mais 2"
)

// Linha vazia (sem nome) é o usuário montando o item: não é aviso.
assert.deepEqual(linhasSemPreco([{ nome: "", preco: 0 }, { nome: null, preco: 0 }]), [])

// Preço em texto vindo de input também vale, com ponto ou vírgula.
assert.equal(temPreco("4.18"), true)
assert.equal(temPreco("4,18"), true)
assert.equal(temPreco(""), false)
assert.equal(temPreco(-3), false)
assert.equal(linhaSemPreco({ nome: "Ripa", preco: "4.18" }), false)

// Telha: só a linha marcada para a proposta pesa; a desmarcada não é aviso.
assert.equal(linhaSemPreco({ nome: "Telha Colonial", preco: 0, proposta: false }), false)
assert.equal(linhaSemPreco({ nome: "Telha Colonial", preco: 0, proposta: true }), true)

assert.equal(contarItens(1), "1 item")
assert.equal(contarItens(4), "4 itens")

console.log("itens sem preco: ok")
