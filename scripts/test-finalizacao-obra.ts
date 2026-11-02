import assert from "node:assert/strict"

import {
    chaveStatus,
    dataConclusaoAoFinalizar,
    efeitosDaFinalizacao,
} from "../src/app/obras/lib/finalizacao"

// O banco grava o enum ("EFETUADO", "AGUARDANDO_ENTREGA"); a tela, o rótulo.
assert.equal(chaveStatus("Efetuado"), "EFETUADO")
assert.equal(chaveStatus("Aguardando entrega"), "AGUARDANDO_ENTREGA")
assert.equal(chaveStatus(" em compra "), "EM_COMPRA")
assert.equal(chaveStatus(null), "")

// Obra 60/40 com a quitação pendente e pedidos em vários estados.
const efeitos = efeitosDaFinalizacao({
    entrada: { valor: 3900, forma: "Pix", status: "Efetuado" },
    quitacao: { valor: "2600", forma: "10x", status: "Pendente" },
    pedidos: [
        { id: 380, status: "AGUARDANDO_ENTREGA", valor: 2146.82 },
        { id: 381, status: "RASCUNHO", valor: 120 },
        { id: 382, status: "ENTREGUE", valor: 500 },
        { id: 383, status: "CANCELADO", valor: 900 },
        { id: 384, status: "Aguardando pagamento", valor: 1300.5 },
        { id: 385, status: "EM_COMPRA", valor: 80 },
    ],
})

// Entrada já efetuada não aparece; a quitação vira efetuada com valor e forma.
assert.deepEqual(efeitos.pagamentos, [
    { parcela: "quitacao", valor: 2600, forma: "10x", statusAtual: "PENDENTE", statusNovo: "EFETUADO" },
])

// Só o pedido em "Aguardando entrega" vira entregue.
assert.deepEqual(efeitos.pedidos, [
    { id: 380, valor: 2146.82, statusAtual: "AGUARDANDO_ENTREGA", statusNovo: "ENTREGUE" },
])

// Rascunho, aguardando pagamento e as outras etapas ficam como estão, listados
// para a tela mostrar que continuam em aberto. Entregue e cancelado não entram.
assert.deepEqual(efeitos.pedidosMantidos, [
    { id: 381, valor: 120, status: "RASCUNHO" },
    { id: 384, valor: 1300.5, status: "AGUARDANDO_PAGAMENTO" },
    { id: 385, valor: 80, status: "EM_COMPRA" },
])

// Pedido sem status conta como rascunho: fica como está.
assert.deepEqual(
    efeitosDaFinalizacao({
        entrada: { valor: 1, forma: "Pix", status: "EFETUADO" },
        quitacao: { valor: 1, forma: "Pix", status: "EFETUADO" },
        pedidos: [{ id: 9, status: null, valor: "45.5" }],
    }).pedidosMantidos,
    [{ id: 9, valor: 45.5, status: "RASCUNHO" }],
)

// Status vazio conta como pendente: a regra força os dois para efetuado.
const semStatus = efeitosDaFinalizacao({
    entrada: { valor: 10000, forma: "10x", status: null },
    quitacao: { valor: 0, forma: null, status: undefined },
    pedidos: [],
})
assert.deepEqual(
    semStatus.pagamentos.map((p) => [p.parcela, p.statusAtual, p.valor, p.forma]),
    [
        ["entrada", "PENDENTE", 10000, "10x"],
        ["quitacao", "PENDENTE", 0, null],
    ],
)

// Tudo já recebido e entregue: nada muda.
assert.deepEqual(
    efeitosDaFinalizacao({
        entrada: { valor: 6000, forma: "Pix", status: "EFETUADO" },
        quitacao: { valor: 4000, forma: "Pix", status: "EFETUADO" },
        pedidos: [{ id: 1, status: "Entregue", valor: 10 }],
    }),
    { pagamentos: [], pedidos: [], pedidosMantidos: [] },
)

// Valor em centavos, sem lixo de ponto flutuante.
assert.equal(
    efeitosDaFinalizacao({
        entrada: { valor: 0.1 + 0.2, forma: "Pix", status: "Pendente" },
        quitacao: { valor: 0, forma: null, status: "Efetuado" },
        pedidos: [],
    }).pagamentos[0].valor,
    0.3,
)

// Data de conclusão: a escolhida; sem ela, a gravada (obra reaberta); sem nenhuma, hoje.
const hoje = new Date("2026-11-02T12:00:00Z")
const gravada = new Date("2026-10-20T00:00:00Z")
const escolhida = new Date("2026-10-25T00:00:00Z")
assert.equal(dataConclusaoAoFinalizar(escolhida, gravada, hoje), escolhida)
assert.equal(dataConclusaoAoFinalizar(null, gravada, hoje), gravada)
assert.equal(dataConclusaoAoFinalizar(null, null, hoje), hoje)

console.log("finalizacao da obra: ok")
