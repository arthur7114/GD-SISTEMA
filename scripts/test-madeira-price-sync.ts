import assert from "node:assert/strict"
import { calcularMateriais } from "../src/actions/calcular-materiais/calcularMateriais"
import { escolherMadeireira, manterPrecosNegociados } from "../src/lib/orcamento/escolher-madeireira"

import {
    sincronizarPrecosMadeira,
    type MadeiraSincronizavel,
} from "../src/lib/orcamento/madeira-price-sync"
import { linhasSemPreco, resumoSemPreco } from "../src/lib/orcamento/itens-sem-preco"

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

// Item que o fornecedor não vende perde o preço do fornecedor anterior.
const fora: MadeiraSincronizavel[] = [{ nome: "Ipê 5x6", preco: 88 }]
const r5 = sincronizarPrecosMadeira(fora, catalogo)
assert.equal(r5.atualizados, 0)
assert.equal(r5.zerados, 1)
assert.equal(r5.itens[0].preco, 0)
assert.equal(fora[0].preco, 88, "não muta a lista de entrada")
assert.deepEqual(r5.ausentes, ["Ipê 5x6"])

// O caso da auditoria: EPAU Massaranduba (sem Linha 11,5cm) → Madeireira Nova
// (R$ 31,81) → EPAU de novo. Travessa e Pérgola não podem ficar com o preço da
// Nova: voltam a R$ 0 e aparecem, uma por linha, no aviso.
type Linha = MadeiraSincronizavel & { componente: string }
const epau = [
    { nome: "Linha 11cm", preco: 35.39 },
    { nome: "Caibro", preco: 8 },
]
const nova = [
    { nome: "Linha 11,5cm", preco: 31.81 },
    { nome: "Caibro", preco: 7.25 },
]
const calculado: Linha[] = [
    { componente: "Travessa", nome: "Linha 11,5cm", preco: 0 },
    { componente: "Pérgola", nome: "Linha 11,5cm", preco: 0 },
    { componente: "Caibros", nome: "Caibro", preco: 8 },
]
const naNova = sincronizarPrecosMadeira(calculado, nova)
assert.equal(naNova.atualizados, 3)
assert.equal(naNova.zerados, 0)
assert.deepEqual(linhasSemPreco(naNova.itens), [])

const deVoltaNaEpau = sincronizarPrecosMadeira(naNova.itens, epau)
assert.equal(deVoltaNaEpau.atualizados, 1, "só o Caibro tem preço novo")
assert.equal(deVoltaNaEpau.zerados, 2)
assert.deepEqual(deVoltaNaEpau.ausentes, ["Linha 11,5cm"])
assert.deepEqual(
    deVoltaNaEpau.itens.map((m) => m.preco),
    [0, 0, 8]
)
assert.equal(resumoSemPreco(deVoltaNaEpau.itens), "Linha 11,5cm (Travessa, Pérgola)")

// Linha já sem preço continua igual (mesma referência) e segue reportada.
const jaZerada: MadeiraSincronizavel[] = [{ nome: "Ipê 5x6", preco: 0 }]
const r6 = sincronizarPrecosMadeira(jaZerada, catalogo)
assert.equal(r6.zerados, 0)
assert.equal(r6.itens, jaZerada)
assert.deepEqual(r6.ausentes, ["Ipê 5x6"])

// Preço digitado à mão vale mesmo quando o fornecedor não vende o item.
const manualFora: MadeiraSincronizavel[] = [{ nome: "Ipê 5x6", preco: 90, precoManual: true }]
const r7 = sincronizarPrecosMadeira(manualFora, catalogo)
assert.equal(r7.zerados, 0)
assert.equal(r7.itens[0].preco, 90)
assert.deepEqual(r7.preservados, ["Ipê 5x6"])
assert.deepEqual(r7.ausentes, [])

// Linha ainda sem madeira (usuário montando à mão) não é tocada nem reportada.
const vazia: MadeiraSincronizavel[] = [{ nome: "", preco: 12 }]
const r8 = sincronizarPrecosMadeira(vazia, catalogo)
assert.equal(r8.itens, vazia)
assert.deepEqual(r8.ausentes, [])

// Espaço sobrando no nome não pode zerar um preço que existe na tabela.
const comEspaco: MadeiraSincronizavel[] = [{ nome: "Cambará 5x6 ", preco: 32.35 }]
const r9 = sincronizarPrecosMadeira(comEspaco, catalogo)
assert.equal(r9.zerados, 0)
assert.equal(r9.itens[0].preco, 32.35)

// Fornecedor sem nenhuma madeira cadastrada: tudo fica sem preço.
const r10 = sincronizarPrecosMadeira([{ nome: "Cambará 5x6", preco: 32.35 }], [])
assert.equal(r10.zerados, 1)
assert.equal(r10.itens[0].preco, 0)

// Nomes repetidos aparecem uma vez só nos avisos.
const repetidos: MadeiraSincronizavel[] = [
    { nome: "Ipê 5x6", preco: 88 },
    { nome: "Ipê 5x6", preco: 90 },
]
assert.deepEqual(sincronizarPrecosMadeira(repetidos, catalogo).ausentes, ["Ipê 5x6"])

const corte = [
    { descricao: "Linha", tamanho: "3,5", quantidade: 10 },
    { descricao: "Linha", tamanho: "2,0", quantidade: 1 },
    { descricao: "Ripa", tamanho: "1,0", quantidade: 1 },
]
const cotacao = (fornecedorId: number, descricao: string, preco_unitario: number, tipo = "madeira") =>
    ({ fornecedorId, descricao, preco_unitario, tipo })
const tabelas = [
    cotacao(1, "Linha", 4), cotacao(1, "Ripa", 1),
    cotacao(2, "Linha", 3), cotacao(2, "Ripa", 10),
    cotacao(3, "Linha", 1), cotacao(3, "Ripa", 1, "geral"),
    cotacao(4, "Linha", 1), cotacao(4, "Ripa", 0),
    cotacao(5, "Linha", 1), cotacao(5, "Ripa", NaN),
    cotacao(6, "Linha", 1), cotacao(6, "Ripa", 1),
]
const melhor = escolherMadeireira(corte, [1, 2, 3, 4, 5], tabelas)
assert.equal(melhor?.fornecedorId, 2)
assert.equal(melhor?.total, 121)
assert.equal(melhor?.completas, 2)
assert.equal(escolherMadeireira(corte, [3, 4, 5], tabelas), null)
assert.equal(escolherMadeireira([], [1], tabelas), null)
assert.equal(escolherMadeireira(corte, [7, 1], [
    ...tabelas, cotacao(7, "Linha", 4), cotacao(7, "Ripa", 1),
])?.fornecedorId, 7)

const peca = { nome: "Linha", componente: "Terça", tamanho: "3,5", preco: 20 }
const negociada = { ...peca, preco: 17, precoManual: true }
const outra = { ...peca, tamanho: "4,0" }
assert.deepEqual(manterPrecosNegociados([peca, outra], [{ ...negociada, tamanho: 3.5 }]), [negociada, outra])

async function validarCalculos() {
    const original = globalThis.fetch
    try {
        for (const tipo of ["Coluna 15", "Coberta em L"]) {
            const dimensoes = { larguraMaior: 7, comprimentoMaior: 6, larguraMenor: 3, comprimentoMenor: 2 }
            let consultas = 0
            let precos: ReturnType<typeof cotacao>[] = []
            globalThis.fetch = async url => {
                if (url === "/api/materiais") consultas++
                return Response.json(url === "/api/materiais" ? precos : [])
            }
            const manual = await calcularMateriais(tipo, 4, 5, { ...dimensoes, fornecedorId: 1 })
            assert.equal(manual.comparacao, null)
            assert.equal(consultas, 0)
            const itens = new Set(manual.madeira.map(m => m.descricao))
            precos = Array.from(itens).flatMap(nome => [cotacao(1, nome, 3), cotacao(2, nome, 2)])
            const auto = await calcularMateriais(tipo, 4, 5, { ...dimensoes, madeireiras: [1, 2] })
            assert.equal(consultas, 1)
            assert.equal(auto.comparacao?.fornecedorId, 2)
            assert.deepEqual(auto.madeira, manual.madeira.map(m => ({ ...m, preco_unitario: 2 })))
            const total = auto.madeira.reduce((s, m) => s + Number(m.tamanho?.replace(",", ".")) * m.quantidade * m.preco_unitario, 0)
            assert.equal(auto.comparacao?.total, total)
            precos = []
            await assert.rejects(calcularMateriais(tipo, 4, 5, { ...dimensoes, madeireiras: [1, 2] }), /Nenhuma madeireira/)
        }
    } finally {
        globalThis.fetch = original
    }
}

validarCalculos().then(() => console.log("madeira price sync: ok")).catch(err => {
    console.error(err)
    process.exitCode = 1
})
