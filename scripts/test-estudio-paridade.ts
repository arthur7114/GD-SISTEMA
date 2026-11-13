import assert from "node:assert/strict"

import { calcularMateriais } from "../src/actions/calcular-materiais/calcularMateriais"
import {
    PREDEFINICOES,
    calcularProjeto,
    tipoObraDoProjeto,
    type LinhaLista,
    type Projeto,
} from "../src/lib/estudio/motor"

// O cálculo atual busca preços e receitas fixas por fetch. Aqui o catálogo
// volta vazio: a paridade é de peças, quantidades e tamanhos, não de preço.
globalThis.fetch = (async () =>
    new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch

const semPreco = (r: { descricao: string; componente: string; quantidade: number; tamanho?: string }): LinhaLista =>
    r.tamanho === undefined
        ? { descricao: r.descricao, componente: r.componente, quantidade: r.quantidade }
        : { descricao: r.descricao, componente: r.componente, quantidade: r.quantidade, tamanho: r.tamanho }

// Grade de 1,5 a 12 m de 0,25 em 0,25, mais as bordas das regras (4,5 / 6 / 7 m) e medidas quebradas.
const medidas = [
    ...Array.from({ length: 43 }, (_, i) => 1.5 + i * 0.25),
    2.3, 3.33, 4.49, 4.51, 5.99, 6.01, 6.99, 7.01, 8.4, 10.1, 11.95,
]

async function main() {
    let casos = 0
    for (const pre of PREDEFINICOES) {
        for (const largura of medidas) {
            for (const comprimento of medidas) {
                for (const corStain of [null, "Imbuia"]) {
                    const antigo = await calcularMateriais(pre.tipoObra, largura, comprimento, { fornecedorId: 1, corStain })
                    const novo = calcularProjeto({ versao: 1, ...pre, largura, comprimento, corStain })
                    const ctx = `${pre.tipoObra} ${largura} x ${comprimento} stain=${corStain}`

                    assert.deepEqual(novo.madeira, antigo.madeira.map(semPreco), `madeira: ${ctx}`)
                    assert.deepEqual(novo.materiais, antigo.materiais.map(semPreco), `materiais: ${ctx}`)
                    assert.deepEqual(novo.telhas, antigo.telhas.map(semPreco), `telhas: ${ctx}`)
                    casos++
                }
            }
        }
    }
    assert.ok(casos > 30000)

    // Toda predefinição volta ao tipo de obra de origem.
    for (const pre of PREDEFINICOES) assert.equal(tipoObraDoProjeto(pre), pre.tipoObra)

    // O desenho tem uma peça para cada unidade da lista.
    const base: Projeto = { versao: 1, apoioTraseiro: "pranchao", apoio: "coluna", espessura: "15", largura: 6, comprimento: 7 }
    const r = calcularProjeto(base)
    const qtd = (componente: string) => r.madeira.filter((m) => m.componente === componente).reduce((s, m) => s + m.quantidade, 0)
    const pecas = (tipo: string) => r.pecas.filter((p) => p.tipo === tipo).length
    assert.equal(pecas("pranchao"), qtd("Pranchão"))
    assert.equal(pecas("terca"), qtd("Terças"))
    assert.equal(pecas("caibro"), qtd("Caibros"))
    assert.equal(pecas("coluna") * 2, qtd("Colunas Traseiras") + qtd("Colunas Frontais"))
    assert.equal(pecas("pranchao"), 3)

    // Linha na parede toma o lugar do pranchão de trás, que fica colado na parede.
    const lp = calcularProjeto({ ...base, apoioTraseiro: "linha-parede", apoio: "pontalete" })
    assert.equal(lp.pecas.filter((p) => p.tipo === "pranchao").length, 2)
    assert.equal(lp.pecas.find((p) => p.tipo === "linha-parede")?.y1, 0)
    assert.equal(lp.pecas.filter((p) => p.tipo === "pontalete").length, 4)
    assert.ok(lp.pecas.filter((p) => p.tipo === "pranchao").every((p) => p.y1 > 0))

    // A estrutura cai da parede para a frente.
    const zParede = r.pecas.find((p) => p.id === "pranchao-0")!.z
    const zFrente = r.pecas.find((p) => p.id === "pranchao-2")!.z
    assert.ok(zParede > zFrente)
    assert.equal(Number((zParede - zFrente).toFixed(2)), Number((7 * 0.3).toFixed(2)))

    // Parâmetro avançado muda a lista e o desenho juntos.
    const espacado = calcularProjeto({ ...base, avancado: { espacamentoCaibro: 0.5 } })
    assert.equal(espacado.madeira.find((m) => m.componente === "Caibros")?.quantidade, 15)
    assert.equal(espacado.pecas.filter((p) => p.tipo === "caibro").length, 15)
    const tresColunas = calcularProjeto({ ...base, avancado: { colunasPorPranchao: 3 } })
    assert.equal(tresColunas.pecas.filter((p) => p.tipo === "coluna").length, 9)
    assert.equal(tresColunas.materiais.find((m) => m.descricao === "Parafusos Franceses")?.quantidade, 9 * 3 + 3)

    // Medida inválida não passa calada.
    assert.throws(() => calcularProjeto({ ...base, largura: 0 }))

    console.log(`test-estudio-paridade: ok (${casos} casos de paridade)`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
