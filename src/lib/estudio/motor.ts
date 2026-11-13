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
export type Estrutura = "coberta" | "mao-francesa"

/**
 * Uma linha de apoio da coberta, de trás para a frente. A linha na parede
 * faz o papel do pranchão; os demais apoios são um pranchão com as peças
 * que o seguram, da esquerda para a direita (podem ser misturadas).
 */
export type LinhaApoio = { tipo: "linha-parede" } | { tipo: "pranchao"; pecas: Apoio[] }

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
    /** Sem valor, é coberta comum. Mão francesa não usa apoios. */
    estrutura?: Estrutura
    apoioTraseiro: ApoioTraseiro
    apoio: Apoio
    /**
     * Apoios montados à mão. Sem valor, valem os da regra atual
     * (`apoiosPadrao`), que saem de `apoioTraseiro`, `apoio` e do comprimento.
     */
    apoios?: LinhaApoio[]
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

export type TipoPeca =
    | "linha-parede"
    | "pranchao"
    | "terca"
    | "caibro"
    | "beiral"
    | "coluna"
    | "pontalete"
    | "mao-francesa"
    | "barrote"

/** Mão francesa: tamanho de cada peça como fração do comprimento (regra atual). */
/** Distância da parede ao apoio da frente: o comprimento menos o beiral, nunca menos que metade. */
export const apoioDaFrente = (comprimento: number, beiral: number) =>
    Math.max(comprimento / 2, comprimento - Math.max(0, beiral))

export const MAO_FRANCESA = Object.freeze({ vertical: 0.9, horizontal: 0.67, diagonal: 0.89, barroteInclinado: 1.3 })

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

export type Predefinicao = Pick<Projeto, "estrutura" | "apoioTraseiro" | "apoio" | "espessura"> & { tipoObra: string }

export const PREDEFINICOES: readonly Predefinicao[] = Object.freeze([
    { tipoObra: "Coluna 15", apoioTraseiro: "pranchao", apoio: "coluna", espessura: "15" },
    { tipoObra: "Coluna 11,5", apoioTraseiro: "pranchao", apoio: "coluna", espessura: "11,5" },
    { tipoObra: "Pontalete 15", apoioTraseiro: "pranchao", apoio: "pontalete", espessura: "15" },
    { tipoObra: "Pontalete 11,5", apoioTraseiro: "pranchao", apoio: "pontalete", espessura: "11,5" },
    { tipoObra: "Linha na Parede 15", apoioTraseiro: "linha-parede", apoio: "pontalete", espessura: "15" },
    { tipoObra: "Linha na Parede 11,5", apoioTraseiro: "linha-parede", apoio: "pontalete", espessura: "11,5" },
    { tipoObra: "Linha na Parede + Coluna 15", apoioTraseiro: "linha-parede", apoio: "coluna", espessura: "15" },
    { tipoObra: "Linha na Parede + Coluna 11,5", apoioTraseiro: "linha-parede", apoio: "coluna", espessura: "11,5" },
    // Mão francesa não tem apoio no chão: os campos de apoio ficam sem uso.
    { tipoObra: "Mão Francesa", estrutura: "mao-francesa", apoioTraseiro: "linha-parede", apoio: "pontalete", espessura: "15" },
] as const)

const ehMaoFrancesa = (p: Pick<Projeto, "estrutura">) => p.estrutura === "mao-francesa"

/** Apoios da regra atual: 2 pranchões, 3 a partir de 6 m; a linha na parede toma o lugar do de trás. */
export function apoiosPadrao(
    p: Pick<Projeto, "apoioTraseiro" | "apoio" | "comprimento" | "avancado">,
): LinhaApoio[] {
    const par = { ...PADRAO_AVANCADO, ...(p.avancado ?? {}) }
    const linhaParede = p.apoioTraseiro === "linha-parede"
    const base = p.comprimento >= par.comprimentoTerceiroPranchao ? 3 : 2
    const porPranchao = p.apoio === "coluna" ? par.colunasPorPranchao : par.pontaletesPorPranchao
    const pranchao = (): LinhaApoio => ({ tipo: "pranchao", pecas: Array.from({ length: porPranchao }, () => p.apoio) })
    const pranchoes = Array.from({ length: linhaParede ? base - 1 : base }, pranchao)
    return linhaParede ? [{ tipo: "linha-parede" }, ...pranchoes] : pranchoes
}

export function apoiosDoProjeto(
    p: Pick<Projeto, "apoios" | "apoioTraseiro" | "apoio" | "comprimento" | "avancado">,
): LinhaApoio[] {
    return p.apoios ?? apoiosPadrao(p)
}

/**
 * Nome do tipo de obra equivalente, para gravar `tipo_obra_id` como hoje.
 * Apoios montados à mão caem no tipo mais próximo: tem linha na parede ou
 * não, tem coluna ou não.
 */
export function tipoObraDoProjeto(p: Pick<Projeto, "estrutura" | "apoioTraseiro" | "apoio" | "espessura" | "apoios">): string {
    if (ehMaoFrancesa(p)) return "Mão Francesa"
    let linhaParede = p.apoioTraseiro === "linha-parede"
    let coluna = p.apoio === "coluna"
    if (p.apoios) {
        linhaParede = p.apoios.some((a) => a.tipo === "linha-parede")
        coluna = p.apoios.some((a) => a.tipo === "pranchao" && a.pecas.includes("coluna"))
    }
    const base = linhaParede ? (coluna ? "Linha na Parede + Coluna" : "Linha na Parede") : coluna ? "Coluna" : "Pontalete"
    return `${base} ${p.espessura}`
}

/* ================= Projeto que veio de fora (banco, navegador) ================= */

/** Uma coberta se apoia em pelo menos duas linhas: uma atrás e uma na frente. */
export const MIN_APOIOS = 2
const MAX_APOIOS = 12
const MAX_PECAS_POR_APOIO = 12

/**
 * Confere e limpa um projeto que veio do banco ou do navegador. Devolve só
 * os campos conhecidos; qualquer coisa fora do formato vira `null`, e o
 * orçamento segue sem desenho em vez de quebrar.
 */
export function normalizarProjeto(valor: unknown): Projeto | null {
    if (!valor || typeof valor !== "object") return null
    const v = valor as Record<string, unknown>
    const positivo = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100
    if (v.versao !== 1 || !positivo(v.largura) || !positivo(v.comprimento)) return null
    if (v.apoioTraseiro !== "pranchao" && v.apoioTraseiro !== "linha-parede") return null
    if (v.apoio !== "coluna" && v.apoio !== "pontalete") return null
    if (v.espessura !== "15" && v.espessura !== "11,5") return null

    const projeto: Projeto = {
        versao: 1,
        apoioTraseiro: v.apoioTraseiro,
        apoio: v.apoio,
        espessura: v.espessura,
        largura: v.largura,
        comprimento: v.comprimento,
    }
    if (v.estrutura === "mao-francesa") projeto.estrutura = "mao-francesa"

    if (v.apoios != null) {
        if (!Array.isArray(v.apoios) || v.apoios.length < MIN_APOIOS || v.apoios.length > MAX_APOIOS) return null
        const apoios: LinhaApoio[] = []
        for (const a of v.apoios as Array<Record<string, unknown> | null>) {
            if (a?.tipo === "linha-parede") apoios.push({ tipo: "linha-parede" })
            else if (a?.tipo === "pranchao" && Array.isArray(a.pecas) && a.pecas.length <= MAX_PECAS_POR_APOIO) {
                if (!a.pecas.every((p) => p === "coluna" || p === "pontalete")) return null
                apoios.push({ tipo: "pranchao", pecas: [...(a.pecas as Apoio[])] })
            } else return null
        }
        projeto.apoios = apoios
    }

    if (v.avancado && typeof v.avancado === "object") {
        const avancado: Partial<ParametrosAvancados> = {}
        for (const chave of Object.keys(PADRAO_AVANCADO) as Array<keyof ParametrosAvancados>) {
            const n = (v.avancado as Record<string, unknown>)[chave]
            if (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100) avancado[chave] = n
        }
        if (Object.keys(avancado).length) projeto.avancado = avancado
    }
    return projeto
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
    const { largura: L, comprimento: C, espessura } = projeto
    if (!(L > 0) || !(C > 0)) throw new Error("Informe largura e comprimento maiores que zero.")

    const par: ParametrosAvancados = { ...PADRAO_AVANCADO, ...(projeto.avancado ?? {}) }
    const maoFrancesa = ehMaoFrancesa(projeto)
    const apoios = maoFrancesa ? [] : apoiosDoProjeto(projeto)
    if (!maoFrancesa && apoios.length < MIN_APOIOS) throw new Error("A coberta precisa de pelo menos dois apoios.")
    const linhaParede = apoios.some((a) => a.tipo === "linha-parede")
    const largArred = ROUND_HALF(L)
    const bitolaColuna = `Linha ${espessura}cm`

    const madeira: LinhaLista[] = []
    const pecas: Peca[] = []
    // Linhas iguais (mesma peça, componente e tamanho) somam, como na lista de hoje.
    const add = (descricao: string, componente: string, quantidade: number, tamanho: number) => {
        if (quantidade <= 0) return
        const tam = toStr(tamanho)
        const igual = madeira.find((m) => m.descricao === descricao && m.componente === componente && m.tamanho === tam)
        if (igual) igual.quantidade += quantidade
        else madeira.push({ descricao, componente, quantidade, tamanho: tam })
    }

    // Altura do topo da estrutura em cada ponto: cai da parede para a frente.
    // O comprimento vai da parede até a ponta da coberta. O apoio da frente fica
    // recuado pelo beiral; a altura da frente é medida nesse apoio.
    const yFrente = maoFrancesa ? C : apoioDaFrente(C, par.sobraTerca)
    const zEm = (y: number) => par.alturaFrente + Math.max(0, yFrente - y) * par.inclinacao
    const espalhar = (n: number, de: number, ate: number) =>
        n <= 1 ? [de] : Array.from({ length: n }, (_, i) => de + ((ate - de) * i) / (n - 1))
    // Peça de apoio sozinha fica no meio do pranchão.
    const espalharApoios = (n: number) => (n === 1 ? [L / 2] : espalhar(n, 0, L))

    let qtdPontaletes = 0
    let qtdMaoFrancesa = 0

    if (maoFrancesa) {
        /* ---- Mão francesa: triângulos na parede e barrotes, sem apoio no chão ---- */
        qtdMaoFrancesa = ROUND_INT(L / 2)
        const tamanho = (fracao: number) => Math.max(1, ROUND_HALF(fracao * C))
        add("Linha 15cm", "mão francesa", qtdMaoFrancesa, tamanho(MAO_FRANCESA.vertical))
        add("Linha 15cm", "mão francesa", qtdMaoFrancesa, tamanho(MAO_FRANCESA.horizontal))
        add("Linha 15cm", "mão francesa", qtdMaoFrancesa, tamanho(MAO_FRANCESA.diagonal))

        const barroteParede = Math.max(1, ROUND_HALF(L))
        const qtdBarrotesTelha = ROUND_INT(ROUND_INT(C) / par.espacamentoCaibro) + 1
        add("Barrote", "barrote", 2, barroteParede)
        add("Barrote", "barrote", qtdMaoFrancesa, tamanho(MAO_FRANCESA.barroteInclinado))
        add("Barrote", "barrote", qtdBarrotesTelha, barroteParede)

        const yBraco = MAO_FRANCESA.horizontal * C
        const xMaos = qtdMaoFrancesa === 1 ? [L / 2] : espalhar(qtdMaoFrancesa, 0, L)
        xMaos.forEach((x, i) => {
            pecas.push({ id: `mao-francesa-${i}`, tipo: "mao-francesa", componente: "mão francesa", x1: x, y1: 0, x2: x, y2: yBraco, z: zEm(yBraco) })
            pecas.push({ id: `barrote-inclinado-${i}`, tipo: "barrote", componente: "barrote", x1: x, y1: 0, x2: x, y2: C, z: zEm(0) })
        })
        ;[0, yBraco].forEach((y, i) =>
            pecas.push({ id: `barrote-estrutural-${i}`, tipo: "barrote", componente: "barrote", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) }),
        )
        espalhar(qtdBarrotesTelha, 0, C).forEach((y, i) =>
            pecas.push({ id: `barrote-telha-${i}`, tipo: "barrote", componente: "barrote", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) }),
        )
    } else {
        /* ---- Apoios: de trás (parede) para a frente, espaçados por igual ---- */
        const yApoios = espalhar(apoios.length, 0, yFrente)
        let linhasParede = 0
        let pranchoes = 0
        let colunasTraseiras = 0
        let colunasDemais = 0

        apoios.forEach((apoio, i) => {
            // A linha na parede fica sempre na parede.
            const y = apoio.tipo === "linha-parede" ? 0 : yApoios[i]
            if (apoio.tipo === "linha-parede") {
                pecas.push({ id: `linha-parede-${i}`, tipo: "linha-parede", componente: "Linha na Parede", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) })
                linhasParede++
                return
            }
            // Sem linha na parede, as colunas do primeiro apoio são as traseiras (peça mais alta).
            const traseira = !linhaParede && i === 0
            const componenteColuna = linhaParede ? "Coluna" : traseira ? "Colunas Traseiras" : "Colunas Frontais"
            pecas.push({ id: `pranchao-${pranchoes}`, tipo: "pranchao", componente: "Pranchão", x1: 0, y1: y, x2: L, y2: y, z: zEm(y) })
            espalharApoios(apoio.pecas.length).forEach((x, j) => {
                const tipo = apoio.pecas[j]
                const componente = tipo === "coluna" ? componenteColuna : "Pontalete"
                pecas.push({ id: `${tipo}-${i}-${j}`, tipo, componente, x1: x, y1: y, x2: x, y2: y, z: zEm(y) })
                if (tipo === "pontalete") qtdPontaletes++
                else if (traseira) colunasTraseiras++
                else colunasDemais++
            })
            pranchoes++
        })

        add("Linha 10cm", "Linha na Parede", linhasParede, largArred)
        add(bitolaColuna, "Colunas Traseiras", colunasTraseiras * par.linhasPorColuna, par.pecaColunaTraseira)
        add(bitolaColuna, linhaParede ? "Coluna" : "Colunas Frontais", colunasDemais * par.linhasPorColuna, par.pecaColunaFrontal)
        add("Linha 30cm", "Pranchão", pranchoes, largArred)
        add(PONTALETE_DESCRICAO, "Pontalete", qtdPontaletes, par.pecaPontalete)

        /* ---- Terças: da parede para a frente, passam do comprimento ---- */
        let bitolaTerca = "Linha 11,5cm"
        if (C > 4.5) bitolaTerca = C >= 6 && C <= 7 ? "Linha 11,5cm" : "Linha 15cm"
        const qtdTercas = ROUND_INT(L / par.espacamentoTerca) + 1
        // A peça comprada segue a regra de hoje (comprimento + beiral); no desenho a terça acaba na ponta.
        const pontaTerca = C
        add(bitolaTerca, "Terças", qtdTercas, ROUND_HALF(C + par.sobraTerca))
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
    }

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

    if (maoFrancesa) {
        addMaterial("Parafuso Sextavado", qtdMaoFrancesa * 3)
    } else {
        const sextavado = qtdPontaletes * 3 + (linhaParede ? ROUND_INT(L) : 0)
        if (sextavado > 0) addMaterial("Parafuso Sextavado", sextavado + 2)
    }

    if (projeto.corStain) addMaterial(`Stain ${projeto.corStain}`, maoFrancesa ? 0.3 : 0.5)

    /* ---- Telhas: pela área plana, como hoje ---- */
    const area = L * ROUND_HALF(C + 0.5)
    const telhas: LinhaLista[] = TELHAS.flatMap(({ factor, descricoes }) => {
        const quantidade = ROUND_INT(area * factor + TELHA_OFFSET)
        return descricoes.map((descricao) => ({ descricao, componente: "", quantidade }))
    })

    return { parametros: par, pecas, colunas, madeira, materiais, telhas }
}
