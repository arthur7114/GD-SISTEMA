import assert from "node:assert/strict"
import { PDFDocument, StandardFonts } from "pdf-lib"

import {
    cobrancaNoCartao,
    formatTelefone,
    montarOrdemServico,
    type OrdemServicoObra,
} from "../src/services/ordem-servico/ordem-servico-dados"
import { paraWinAnsi, quebrarLinhas, renderOrdemServicoPdf } from "../src/services/ordem-servico/ordem-servico-pdf"

// Quitação em "Nx" é cartão de crédito; o aviso sai com o valor da parcela.
assert.deepEqual(cobrancaNoCartao({ forma: "10x", valorEmAberto: 4900 }), { valor: 4900, parcelas: 10, valorParcela: 490 })
assert.deepEqual(cobrancaNoCartao({ forma: "12x", valorEmAberto: 16086 }), { valor: 16086, parcelas: 12, valorParcela: 1340.5 })
assert.equal(cobrancaNoCartao({ forma: "1x", valorEmAberto: 2500 })?.parcelas, 1)

// Pix ou forma vazia não é cartão.
assert.equal(cobrancaNoCartao({ forma: "Pix", valorEmAberto: 4900 }), null)
assert.equal(cobrancaNoCartao({ forma: "", valorEmAberto: 4900 }), null)
assert.equal(cobrancaNoCartao({ forma: null, valorEmAberto: 4900 }), null)

// Quitação já recebida: a equipe não pode cobrar de novo.
assert.equal(cobrancaNoCartao({ forma: "10x", valorEmAberto: 0 }), null)

assert.equal(formatTelefone("8585972493"), "(85) 8597-2493")
assert.equal(formatTelefone("85985972493"), "(85) 98597-2493")

const obraBase: OrdemServicoObra = {
    id: 132,
    orcamento_id: 3752,
    tipo_obra: "Pontalete 15",
    largura: "5.5",
    comprimento: "6.5",
    largura_maior: null,
    largura_menor: null,
    comprimento_maior: null,
    comprimento_menor: null,
    telha_escolhida: "Romana marfim resinada",
    valor_mao_de_obra: "1800",
    endereco_obra: "Rua Onix, 279, Gererau, Itaitinga",
    maps_url: "https://share.google/uy1iZx1uOWhxqd3yy",
    forma_pagamento_quitacao: "Pix",
    cliente: { nome: "Ruan Silva Brito", telefone: "8585972493" },
    equipe: "Brito",
    pedidos: [
        {
            categoria: "MADEIRA",
            itens: [
                { descricao: "Linha 30cm", quantidade: "1", tamanho: "5.5", componente: "Pranchão" },
                { descricao: "Caibro", quantidade: "20", tamanho: "5.5", componente: "Pérgola" },
            ],
        },
        { categoria: "TELHA", itens: [{ descricao: "Romana marfim resinada", quantidade: "665", tamanho: null, componente: null }] },
        { categoria: "ANDAIMES", itens: [{ descricao: "Andaime", quantidade: "2", tamanho: null, componente: null }] },
    ],
}

const os = montarOrdemServico({ obra: obraBase, autor: "Arthur Brito", valorQuitacaoEmAberto: 4900, geradaEm: new Date("2026-10-31T15:00:00Z") })
assert.equal(os.titulo, "OS - Ruan Silva Brito #3752")
assert.equal(os.geradaEm, "31/10/2026 às 12:00")
assert.equal(os.cliente.telefone, "(85) 8597-2493")
assert.equal(os.cobrancaCartao, null)
assert.deepEqual(os.madeiras, [
    { componente: "Pranchão", madeira: "Linha 30cm", quantidade: "1", tamanho: "5,50 m" },
    { componente: "Pérgola", madeira: "Caibro", quantidade: "20", tamanho: "5,50 m" },
])
const especificacao = (rotulo: string) => os.especificacoes.find((e) => e.rotulo === rotulo)?.valor
assert.equal(especificacao("Dimensões"), "5,50 x 6,50")
assert.equal(especificacao("Quantidade de telhas"), "665")
assert.equal(especificacao("Queda (%)"), "")
assert.equal(especificacao("Largura maior / menor"), undefined)

// Coberta em L ganha as quatro medidas; quitação no cartão vira aviso.
const emL = montarOrdemServico({
    obra: {
        ...obraBase,
        tipo_obra: "Coberta em L",
        largura_maior: "5.6",
        largura_menor: "2.1",
        comprimento_maior: "11",
        comprimento_menor: "9.4",
        forma_pagamento_quitacao: "12x",
    },
    autor: "Arthur Brito",
    valorQuitacaoEmAberto: 16086,
    geradaEm: new Date(),
})
assert.equal(emL.especificacoes.find((e) => e.rotulo === "Largura maior / menor")?.valor, "5,60 / 2,10")
assert.equal(emL.especificacoes.find((e) => e.rotulo === "Comprimento maior / menor")?.valor, "11,00 / 9,40")
assert.deepEqual(emL.cobrancaCartao, { valor: 16086, parcelas: 12, valorParcela: 1340.5 })

// Fontes padrão do PDF só codificam Latin-1: acento fica, o resto é trocado ou cai.
assert.equal(paraWinAnsi("R$ 1.800,00 – ação “ok” 👍"), 'R$ 1.800,00 - ação "ok" ')

async function main() {
    const pdfCartao = await renderOrdemServicoPdf(emL)
    assert.equal(Buffer.from(pdfCartao.slice(0, 5)).toString(), "%PDF-")

    // O aviso tem dois parágrafos; a quebra não pode colar as frases ("operação.Passar").
    const helvetica = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
    assert.deepEqual(quebrarLinhas("Primeira frase.\nSegunda frase.", helvetica, 11, 400), ["Primeira frase.", "Segunda frase."])

    // Nome com emoji não pode derrubar a geração.
    await renderOrdemServicoPdf({ ...os, cliente: { ...os.cliente, nome: "Ruan 🏠 Brito" } })

    // Lista longa de madeiras quebra página e repete o cabeçalho da tabela.
    const longa = { ...os, madeiras: Array.from({ length: 60 }, () => os.madeiras[0]) }
    const pdfLongo = await PDFDocument.load(await renderOrdemServicoPdf(longa))
    assert.ok(pdfLongo.getPageCount() >= 2)

    console.log("ordem de servico: ok")
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
