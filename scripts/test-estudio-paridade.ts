import assert from "node:assert/strict"

import { calcularMateriais } from "../src/actions/calcular-materiais/calcularMateriais"
import { precificarProjeto } from "../src/lib/estudio/precificar"
import {
    PREDEFINICOES,
    calcularProjeto,
    normalizarProjeto,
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

    // Com catálogo e receitas fixas de verdade, o resultado final (preço e
    // fornecedor incluídos) também tem que ser o mesmo do cálculo atual.
    const catalogo = [
        { id: 1, descricao: "Linha 30cm", tipo: "madeira", preco_unitario: 210.5 },
        { id: 2, descricao: "Linha 15cm", tipo: "madeira", preco_unitario: 98 },
        { id: 3, descricao: "Linha 11,5cm", tipo: "madeira", preco_unitario: 71.25 },
        { id: 4, descricao: "Linha 10cm", tipo: "madeira", preco_unitario: 60 },
        { id: 5, descricao: "Caibro", tipo: "madeira", preco_unitario: 12.3 },
        { id: 6, descricao: "Impermeabilizante", tipo: "material", preco_unitario: 35 },
        { id: 7, descricao: "Parafusos Franceses", tipo: "material", preco_unitario: 4.5 },
        { id: 8, descricao: "Stain Imbuia", tipo: "material", preco_unitario: 180 },
        { id: 9, descricao: "Stain Proteção UV", tipo: "material", preco_unitario: 150 },
        { id: 10, descricao: "Prego", tipo: "material", preco_unitario: 22 },
        { id: 11, descricao: "Parafuso Sextavado", tipo: "material", preco_unitario: 3 },
        { id: 20, descricao: "Colonial", tipo: "Telha", preco_unitario: 1.9, fornecedorId: 50, fornecedorNome: "Cerâmica A" },
        { id: 21, descricao: "Colonial", tipo: "Telha", preco_unitario: 2.1, fornecedorId: 51, fornecedorNome: "Cerâmica B" },
        { id: 22, descricao: "Maxxi", tipo: "telha", preco_unitario: 7.4, fornecedorId: 50, fornecedorNome: "Cerâmica A" },
    ].map((m) => ({ unidade_de_medida: "un", fornecedorId: null, fornecedorNome: null, ...m }))
    const receitas = [
        { material_id: 10, quantidade: 2 },
        { material_id: 9, quantidade: 1 },
        { material_id: 11, quantidade: 99 },
    ]
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        const alvo = String(url)
        const body = init?.body ? JSON.parse(String(init.body)) : {}
        let data: unknown = []
        if (alvo.includes("ReceitasFixas")) data = receitas
        else if (alvo.includes("ByIds")) data = catalogo.filter((m) => body.ids.includes(m.id))
        else if (alvo.includes("ByDescricoes")) data = catalogo.filter((m) => body.descricoes.includes(m.descricao))
        return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch

    let casosComPreco = 0
    for (const pre of PREDEFINICOES) {
        for (const [largura, comprimento] of [[3, 4], [6, 6], [5.5, 7.5], [9, 4.6], [2.3, 11.95]]) {
            for (const corStain of [null, "Imbuia"]) {
                const antigo = await calcularMateriais(pre.tipoObra, largura, comprimento, { fornecedorId: 1, corStain })
                const novo = await precificarProjeto({ versao: 1, ...pre, largura, comprimento, corStain }, 1)
                const ctx = `com preço: ${pre.tipoObra} ${largura} x ${comprimento} stain=${corStain}`
                assert.deepEqual(novo.madeira, antigo.madeira, ctx)
                assert.deepEqual(novo.materiais, antigo.materiais, ctx)
                assert.deepEqual(novo.telhas, antigo.telhas, ctx)
                casosComPreco++
            }
        }
    }
    assert.equal(casosComPreco, 90)

    // Toda predefinição volta ao tipo de obra de origem.
    for (const pre of PREDEFINICOES) assert.equal(tipoObraDoProjeto(pre), pre.tipoObra)

    // O desenho tem uma peça para cada unidade da lista.
    const base: Projeto = { versao: 1, apoioTraseiro: "pranchao", apoio: "coluna", espessura: "15", largura: 6, comprimento: 7 }
    const r = calcularProjeto(base)
    const qtdDe = (res: typeof r, componente: string) =>
        res.madeira.filter((m) => m.componente === componente).reduce((s, m) => s + m.quantidade, 0)
    const qtd = (componente: string) => qtdDe(r, componente)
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
    assert.equal(tipoObraDoProjeto({ ...base, apoioTraseiro: "linha-parede", apoio: "pontalete" }), "Linha na Parede 15")
    assert.equal(lp.pecas.filter((p) => p.tipo === "pontalete").length, 4)
    assert.ok(lp.pecas.filter((p) => p.tipo === "pranchao").every((p) => p.y1 > 0))

    // A estrutura cai da parede para a frente.
    const zParede = r.pecas.find((p) => p.id === "pranchao-0")!.z
    const zFrente = r.pecas.find((p) => p.id === "pranchao-2")!.z
    assert.ok(zParede > zFrente)
    // O comprimento (7 m) vai até a ponta da coberta: o apoio da frente recua o beiral (0,5 m).
    assert.equal(r.pecas.find((p) => p.id === "pranchao-2")!.y1, 6.5)
    assert.ok(r.pecas.filter((p) => p.tipo === "terca").every((p) => p.y2 === 7))
    assert.equal(r.pecas.find((p) => p.tipo === "beiral")!.y1, 7)
    assert.equal(Number((zParede - zFrente).toFixed(2)), Number((6.5 * 0.3).toFixed(2)))

    // Parâmetro avançado muda a lista e o desenho juntos.
    const espacado = calcularProjeto({ ...base, avancado: { espacamentoCaibro: 0.5 } })
    assert.equal(espacado.madeira.find((m) => m.componente === "Caibros")?.quantidade, 15)
    assert.equal(espacado.pecas.filter((p) => p.tipo === "caibro").length, 15)
    const tresColunas = calcularProjeto({ ...base, avancado: { colunasPorPranchao: 3 } })
    assert.equal(tresColunas.pecas.filter((p) => p.tipo === "coluna").length, 9)
    assert.equal(tresColunas.materiais.find((m) => m.descricao === "Parafusos Franceses")?.quantidade, 9 * 3 + 3)

    // Apoios montados à mão: linha na parede atrás, pontalete com coluna no meio, colunas na frente.
    const misto = calcularProjeto({
        ...base,
        apoios: [
            { tipo: "linha-parede" },
            { tipo: "pranchao", pecas: ["pontalete", "coluna", "pontalete"] },
            { tipo: "pranchao", pecas: ["coluna", "coluna"] },
        ],
    })
    assert.equal(misto.colunas, 3)
    assert.equal(qtdDe(misto, "Pranchão"), 2)
    assert.equal(qtdDe(misto, "Pontalete"), 2)
    assert.equal(qtdDe(misto, "Coluna"), 3 * 2)
    assert.equal(qtdDe(misto, "Linha na Parede"), 1)
    assert.equal(misto.pecas.filter((p) => p.tipo === "coluna").length, 3)
    assert.deepEqual(misto.pecas.filter((p) => p.tipo === "pranchao").map((p) => p.y1), [3.25, 6.5])
    assert.equal(misto.materiais.find((m) => m.descricao === "Parafusos Franceses")?.quantidade, 3 * 3 + 3)
    assert.equal(misto.materiais.find((m) => m.descricao === "Parafuso Sextavado")?.quantidade, 2 * 3 + 6 + 2)
    assert.equal(
        tipoObraDoProjeto({ ...base, apoios: [{ tipo: "linha-parede" }, { tipo: "pranchao", pecas: ["pontalete", "coluna"] }] }),
        "Linha na Parede + Coluna 15",
    )
    assert.equal(tipoObraDoProjeto({ ...base, apoios: [{ tipo: "pranchao", pecas: ["pontalete"] }] }), "Pontalete 15")
    // Sem linha na parede, só o primeiro apoio tem coluna traseira.
    const semParede = calcularProjeto({
        ...base,
        apoios: [
            { tipo: "pranchao", pecas: ["coluna", "coluna", "coluna"] },
            { tipo: "pranchao", pecas: ["pontalete", "coluna"] },
        ],
    })
    assert.equal(qtdDe(semParede, "Colunas Traseiras"), 6)
    assert.equal(qtdDe(semParede, "Colunas Frontais"), 2)
    assert.equal(semParede.pecas.find((p) => p.id === "coluna-1-1")?.x1, 6)
    // Menos de dois apoios não é coberta.
    assert.throws(() => calcularProjeto({ ...base, apoios: [] }))
    assert.throws(() => calcularProjeto({ ...base, apoios: [{ tipo: "pranchao", pecas: ["coluna", "coluna"] }] }))

    // Mão francesa: um triângulo a cada 2 m, sem apoio no chão.
    const mf = calcularProjeto({ ...base, estrutura: "mao-francesa", largura: 5, comprimento: 2 })
    assert.equal(mf.pecas.filter((p) => p.tipo === "mao-francesa").length, 3)
    assert.equal(mf.pecas.filter((p) => p.tipo === "barrote").length, qtdDe(mf, "barrote"))
    assert.equal(mf.pecas.some((p) => p.tipo === "coluna" || p.tipo === "pranchao" || p.tipo === "terca"), false)
    assert.equal(mf.colunas, 0)

    // Projeto que volta do banco: só passa o que está no formato, e só os campos conhecidos.
    const guardado = {
        ...base,
        intruso: "x",
        apoios: [{ tipo: "linha-parede" }, { tipo: "pranchao", pecas: ["pontalete", "coluna"] }],
        avancado: { espacamentoCaibro: 0.4, inventado: 3 },
    }
    assert.deepEqual(normalizarProjeto(JSON.parse(JSON.stringify(guardado))), {
        ...base,
        apoios: [{ tipo: "linha-parede" }, { tipo: "pranchao", pecas: ["pontalete", "coluna"] }],
        avancado: { espacamentoCaibro: 0.4 },
    })
    assert.equal(normalizarProjeto({ ...base, estrutura: "mao-francesa" })?.estrutura, "mao-francesa")
    assert.equal(normalizarProjeto(null), null)
    assert.equal(normalizarProjeto({ ...base, versao: 2 }), null)
    assert.equal(normalizarProjeto({ ...base, largura: "8" }), null)
    assert.equal(normalizarProjeto({ ...base, apoios: [{ tipo: "pranchao", pecas: ["viga"] }] }), null)
    assert.equal(normalizarProjeto({ ...base, apoios: [{ tipo: "pranchao", pecas: ["coluna"] }] }), null)

    // Medida inválida não passa calada.
    assert.throws(() => calcularProjeto({ ...base, largura: 0 }))

    console.log(`test-estudio-paridade: ok (${casos} casos de lista, ${casosComPreco} com preço)`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
