/* ----------------------------------------------
   Estúdio de orçamento – motor por parâmetros
   Spec: docs/SPEC-estudio-de-orcamento.md

   Função pura: recebe o projeto (medidas + parâmetros) e devolve as peças
   com posição (para o desenho) e a lista de madeira, materiais e telhas
   (para as tabelas). Preço e receitas fixas entram depois, fora daqui.

   Com os parâmetros padrão, a lista tem que ser idêntica à do
   calcularMateriais atual: scripts/test-estudio-paridade.ts garante isso.
   ---------------------------------------------- */

export type ApoioTraseiro = "pranchao" | "linha-parede"
export type Apoio = "coluna" | "pontalete"
export type Espessura = "15" | "11,5"

export type ParametrosAvancados = {
    /** A partir deste comprimento a estrutura ganha um pranchão a mais. */
    comprimentoTerceiroPranchao: number
    colunasPorPranchao: number
    /** Cada coluna é feita de quantas peças de linha. */
    linhasPorColuna: number
    pecaColunaTraseira: number
    pecaColunaFrontal: number
    pontaletesPorPranchao: number
    pecaPontalete: number
    /** Uma terça a cada X metros de largura, mais uma. */
    espacamentoTerca: number
    /** Quanto a terça passa do comprimento (vira o beiral). */
    sobraTerca: number
    espacamentoCaibro: number
    /** Só desenho por enquanto: caimento da telha em vista (0,30 = 30%). */
    inclinacao: number
    /** Só desenho por enquanto: altura livre na frente, em metros. A confirmar com a equipe. */
    alturaFrente: number
}

export const PADRAO_AVANCADO: Readonly<ParametrosAvancados> = Object.freeze({
    comprimentoTerceiroPranchao: 6,
    colunasPorPranchao: 2,
    linhasPorColuna: 2,
    pecaColunaTraseira: 4.5,
    pecaColunaFrontal: 3.5,
    pontaletesPorPranchao: 2,
    pecaPontalete: 2.5,
    espacamentoTerca: 1,
    sobraTerca: 0.5,
    espacamentoCaibro: 0.32,
    inclinacao: 0.3,
    alturaFrente: 2.6,
})

export type Projeto = {
    versao: 1
    apoioTraseiro: ApoioTraseiro
    apoio: Apoio
    espessura: Espessura
    /** Ao longo da parede, em metros. */
    largura: number
    /** Da parede para a frente, em metros. */
    comprimento: number
    corStain?: string | null
    avancado?: Partial<ParametrosAvancados>
}

export type LinhaLista = {
    descricao: string
    componente: string
    quantidade: number
    tamanho?: string
}

export type TipoPeca = "linha-parede" | "pranchao" | "terca" | "caibro" | "beiral" | "coluna" | "pontalete"

/**
 * Peça em planta, em metros: x corre ao longo da parede (largura),
 * y vai da parede (y = 0) para a frente. Peças em pé (coluna, pontalete)
 * têm x1 = x2 e y1 = y2. `z` é a altura do topo da peça no desenho.
 * `componente` liga a peça à linha da lista.
 */
export type Peca = {
    id: string
    tipo: TipoPeca
    componente: string
    x1: number
    y1: number
    x2: number
    y2: number
    z: number
}

export type ResultadoMotor = {
    parametros: ParametrosAvancados
    pecas: Peca[]
    /** Quantas colunas a estrutura tem (cada uma usa `linhasPorColuna` peças). */
    colunas: number
    madeira: LinhaLista[]
    materiais: LinhaLista[]
    telhas: LinhaLista[]
}

/* ================= Predefinições (os tipos de obra de hoje) ================= */

export type Predefinicao = Pick<Projeto, "apoioTraseiro" | "apoio" | "espessura"> & { tipoObra: string }

export const PREDEFINICOES: readonly Predefinicao[] = Object.freeze([
    { tipoObra: "Coluna 15", apoioTraseiro: "pranchao", apoio: "coluna", espessura: "15" },
    { tipoObra: "Coluna 11,5", apoioTraseiro: "pranchao", apoio: "coluna", espessura: "11,5" },
    { tipoObra: "Pontalete 15", apoioTraseiro: "pranchao", apoio: "pontalete", espessura: "15" },
    { tipoObra: "Pontalete 11,5", apoioTraseiro: "pranchao", apoio: "pontalete", espessura: "11,5" },
    { tipoObra: "Linha na Parede 15", apoioTraseiro: "linha-parede", apoio: "pontalete", espessura: "15" },
    { tipoObra: "Linha na Parede 11,5", apoioTraseiro: "linha-parede", apoio: "pontalete", espessura: "11,5" },
    { tipoObra: "Linha na Parede + Coluna 15", apoioTraseiro: "linha-parede", apoio: "coluna", espessura: "15" },
    { tipoObra: "Linha na Parede + Coluna 11,5", apoioTraseiro: "linha-parede", apoio: "coluna", espessura: "11,5" },
] as const)

/** Nome do tipo de obra equivalente, para gravar `tipo_obra_id` como hoje. */
export function tipoObraDoProjeto(p: Pick<Projeto, "apoioTraseiro" | "apoio" | "espessura">): string {
    const achado = PREDEFINICOES.find(
        (d) => d.apoioTraseiro === p.apoioTraseiro && d.apoio === p.apoio && d.espessura === p.espessura,
    )
    if (!achado) throw new Error("Combinação de estrutura sem tipo de obra equivalente.")
    return achado.tipoObra
}

/* ================= Arredondamentos (os mesmos do cálculo atual) ================= */

const ROUND_HALF = (v: number) => Math.ceil(v / 0.5) * 0.5
const ROUND_INT = (v: number) => Math.ceil(v)
const toStr = (v: number) => v.toFixed(1).replace(".", ",")

const PONTALETE_DESCRICAO = "Linha 15cm"

const TELHAS = [
    { factor: 17, descricoes: ["Romana marfim resinada"] },
    { factor: 12, descricoes: ["Super romana vermelha natural"] },
    { factor: 12, descricoes: ["Americana marfim resinada", "Americana vermelha natural"] },
    { factor: 33, descricoes: ["Colonial"] },
    { factor: 8, descricoes: ["Maxxi"] },
] as const
const TELHA_OFFSET = 10

/* ================= Motor ================= */

export function calcularProjeto(projeto: Projeto): ResultadoMotor {
    const { largura: L, comprimento: C, apoioTraseiro, apoio, espessura } = projeto
    if (!(L > 0) || !(C > 0)) throw new Error("Informe largura e comprimento maiores que zero.")

    const par: ParametrosAvancados = { ...PADRAO_AVANCADO, ...(projeto.avancado ?? {}) }
    const linhaParede = apoioTraseiro === "linha-parede"
    const largArred = ROUND_HALF(L)
    const bitolaColuna = `Linha ${espessura}cm`

    const madeira: LinhaLista[] = []
    const pecas: Peca[] = []
    const add = (descricao: string, componente: string, quantidade: number, tamanho: number) => {
        if (quantidade > 0) madeira.push({ descricao, componente, quantidade, tamanho: toStr(tamanho) })
    }

    // Altura do topo da estrutura em cada ponto: cai da parede para a frente.
    const zEm = (y: number) => par.alturaFrente + Math.max(0, C - y) * par.inclinacao
    const espalhar = (n: number, de: number, ate: number) =>
        n <= 1 ? [de] : Array.from({ length: n }, (_, i) => de + ((ate - de) * i) / (n - 1))

    /* ---- Pranchões: a linha na parede toma o lugar do pranchão de trás ---- */
    const pranchoesBase = C >= par.comprimentoTerceiroPranchao ? 3 : 2
    const nPranchoes = linhaParede ? Math.max(0, pranchoesBase - 1) : pranchoesBase
    const yPranchoes = linhaParede
        ? Array.from({ length: nPranchoes }, (_, i) => (C * (i + 1)) / nPranchoes)
        : espalhar(nPranchoes, 0, C)

    if (linhaParede) {
        add("Linha 10cm", "Linha na Parede", 1, largArred)
        pecas.push({ id: "linha-parede", tipo: "linha-parede", componente: "Linha na Parede", x1: 0, y1: 0, x2: L, y2: 0, z: zEm(0) })
    }

    /* ---- Apoios dos pranchões ---- */
    const xApoios = (n: number) => espalhar(n, 0, L)
    if (apoio === "coluna") {
        const porPranchao = par.colunasPorPranchao * par.linhasPorColuna
        yPranchoes.forEach((y, i) => {
            const traseira = !linhaParede && i === 0
            const componente = linhaParede ? "Coluna" : traseira ? "Colunas Traseiras" : "Colunas Frontais"
            xApoios(par.colunasPorPranchao).forEach((x, j) =>
                pecas.push({ id: `coluna-${i}-${j}`, tipo: "coluna", componente, x1: x, y1: y, x2: x, y2: y, z: zEm(y) }),
            )
            if (linhaParede) return
            if (traseira) add(bitolaColuna, "Colunas Traseiras", porPranchao, par.pecaColunaTraseira)
        })
        if (linhaParede) {
            add(bitolaColuna, "Coluna", nPranchoes * porPranchao, par.pecaColunaFrontal)
        } else {
            add(bitolaColuna, "Colunas Frontais", (nPranchoes - 1) * porPranchao, par.pecaColunaFrontal)
        }
    }

    add("Linha 30cm", "Pranchão", nPranchoes, largArred)
    yPranchoes.forEach((y, i) =>
        pecas.push({ id: `pranchao-${i}`, tipo: "pranchao", componente: "Pranchão", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) }),
    )

    let qtdPontaletes = 0
    if (apoio === "pontalete") {
        qtdPontaletes = nPranchoes * par.pontaletesPorPranchao
        add(PONTALETE_DESCRICAO, "Pontalete", qtdPontaletes, par.pecaPontalete)
        yPranchoes.forEach((y, i) =>
            xApoios(par.pontaletesPorPranchao).forEach((x, j) =>
                pecas.push({ id: `pontalete-${i}-${j}`, tipo: "pontalete", componente: "Pontalete", x1: x, y1: y, x2: x, y2: y, z: zEm(y) }),
            ),
        )
    }

    /* ---- Terças: da parede para a frente, passam do comprimento ---- */
    let bitolaTerca = "Linha 11,5cm"
    if (C > 4.5) bitolaTerca = C >= 6 && C <= 7 ? "Linha 11,5cm" : "Linha 15cm"
    const qtdTercas = ROUND_INT(L / par.espacamentoTerca) + 1
    const pontaTerca = C + par.sobraTerca
    add(bitolaTerca, "Terças", qtdTercas, ROUND_HALF(pontaTerca))
    espalhar(qtdTercas, 0, L).forEach((x, i) =>
        pecas.push({ id: `terca-${i}`, tipo: "terca", componente: "Terças", x1: x, y1: 0, x2: x, y2: pontaTerca, z: zEm(0) }),
    )

    /* ---- Caibros: paralelos à parede, por cima das terças ---- */
    const qtdCaibros = ROUND_INT(C / par.espacamentoCaibro) + 1
    add("Caibro", "Caibros", qtdCaibros, largArred)
    espalhar(qtdCaibros, 0, C).forEach((y, i) =>
        pecas.push({ id: `caibro-${i}`, tipo: "caibro", componente: "Caibros", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) }),
    )

    /* ---- Beiral ---- */
    add("Beiral Trab. 15cm", "Beiral", 1, largArred)
    pecas.push({ id: "beiral", tipo: "beiral", componente: "Beiral", x1: 0, y1: pontaTerca, x2: L, y2: pontaTerca, z: zEm(pontaTerca) })

    /* ---- Materiais ---- */
    const materiais: LinhaLista[] = []
    const addMaterial = (descricao: string, quantidade: number) => {
        if (quantidade > 0) materiais.push({ descricao, componente: "", quantidade })
    }

    const linhasDeColuna = madeira
        .filter((m) => m.componente === "Colunas Traseiras" || m.componente === "Colunas Frontais" || m.componente === "Coluna")
        .reduce((s, m) => s + m.quantidade, 0)
    const colunas = linhasDeColuna / par.linhasPorColuna
    if (colunas > 0) {
        addMaterial("Parafusos Franceses", colunas * 3 + 3)
        addMaterial("Cimento, Areia e Brita", ROUND_INT(colunas / 2))
        addMaterial("Impermeabilizante", 1)
    }

    const sextavado = qtdPontaletes * 3 + (linhaParede ? ROUND_INT(L) : 0)
    if (sextavado > 0) addMaterial("Parafuso Sextavado", sextavado + 2)

    if (projeto.corStain) addMaterial(`Stain ${projeto.corStain}`, 0.5)

    /* ---- Telhas: pela área plana, como hoje ---- */
    const area = L * ROUND_HALF(C + 0.5)
    const telhas: LinhaLista[] = TELHAS.flatMap(({ factor, descricoes }) => {
        const quantidade = ROUND_INT(area * factor + TELHA_OFFSET)
        return descricoes.map((descricao) => ({ descricao, componente: "", quantidade }))
    })

    return { parametros: par, pecas, colunas, madeira, materiais, telhas }
}
