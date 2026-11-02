import { PDFArray, PDFDocument, PDFFont, PDFImage, PDFName, PDFPage, PDFString, StandardFonts, rgb } from "pdf-lib"
import { formatCurrency } from "@/lib/utils"
import type { OrdemServico } from "./ordem-servico-dados"

// IDV da GD: espresso, bronze e creme. O vermelho fica só para o aviso de cartão.
const ESPRESSO = rgb(0x38 / 255, 0x2e / 255, 0x2a / 255)
const BRONZE = rgb(0xb8 / 255, 0x8b / 255, 0x61 / 255)
const CREME = rgb(0xf3 / 255, 0xee / 255, 0xe7 / 255)
const ZEBRA = rgb(0xfa / 255, 0xf7 / 255, 0xf3 / 255)
const MUTED = rgb(0x6b / 255, 0x5f / 255, 0x58 / 255)
const LINHA = rgb(0xe2 / 255, 0xd9 / 255, 0xce / 255)
const ALERTA = rgb(0xb4 / 255, 0x23 / 255, 0x18 / 255)
const BRANCO = rgb(1, 1, 1)

const A4: [number, number] = [595.28, 841.89]
const MARGEM = 40
const LARGURA = A4[0] - MARGEM * 2
const RODAPE = 28

/**
 * As fontes padrão do PDF só codificam WinAnsi (Latin-1). Acentos do português
 * passam; o resto (emoji, aspas curvas, espaço fino do Intl) é trocado ou
 * removido para o pdf-lib não estourar no meio da geração.
 */
export function paraWinAnsi(texto: string) {
    return texto
        .replace(/[   ]/g, " ")
        .replace(/[‘’]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[–—]/g, "-")
        .replace(/…/g, "...")
        .replace(/[^\x20-\x7e\xa1-\xff]/g, "")
}

export function quebrarLinhas(texto: string, font: PDFFont, size: number, largura: number) {
    const linhas: string[] = []
    // Quebra de parágrafo antes de limpar: o "\n" não é WinAnsi e sumiria.
    for (const paragrafo of texto.split("\n")) {
        let atual = ""
        for (const palavra of paraWinAnsi(paragrafo).split(/\s+/).filter(Boolean)) {
            const tentativa = atual ? `${atual} ${palavra}` : palavra
            if (font.widthOfTextAtSize(tentativa, size) <= largura) {
                atual = tentativa
                continue
            }
            if (atual) linhas.push(atual)
            // Palavra maior que a coluna (um link, por exemplo): corta por caractere.
            let resto = palavra
            while (font.widthOfTextAtSize(resto, size) > largura && resto.length > 1) {
                let corte = resto.length - 1
                while (corte > 1 && font.widthOfTextAtSize(resto.slice(0, corte), size) > largura) corte--
                linhas.push(resto.slice(0, corte))
                resto = resto.slice(corte)
            }
            atual = resto
        }
        linhas.push(atual)
    }
    return linhas
}

/** Uma linha só: o que não cabe termina em reticências, para ninguém ler um valor cortado como inteiro. */
export function cortarComReticencias(texto: string, font: PDFFont, size: number, largura: number) {
    const limpo = paraWinAnsi(texto).replace(/\s+/g, " ").trim()
    if (font.widthOfTextAtSize(limpo, size) <= largura) return limpo

    const reticencias = "..."
    let corte = limpo.length
    while (corte > 0 && font.widthOfTextAtSize(`${limpo.slice(0, corte).trimEnd()}${reticencias}`, size) > largura) corte--
    return `${limpo.slice(0, corte).trimEnd()}${reticencias}`
}

type Fontes = { regular: PDFFont; negrito: PDFFont }

class Layout {
    page!: PDFPage
    y = 0
    private links: Array<{ page: PDFPage; rect: [number, number, number, number]; url: string }> = []

    constructor(private pdf: PDFDocument, private fontes: Fontes) {
        this.novaPagina()
    }

    novaPagina() {
        this.page = this.pdf.addPage(A4)
        this.y = A4[1] - MARGEM
    }

    garantir(altura: number) {
        if (this.y - altura < MARGEM + RODAPE) {
            this.novaPagina()
            return true
        }
        return false
    }

    texto(texto: string, x: number, y: number, size: number, opts: { negrito?: boolean; cor?: ReturnType<typeof rgb> } = {}) {
        this.page.drawText(paraWinAnsi(texto), {
            x,
            y,
            size,
            font: opts.negrito ? this.fontes.negrito : this.fontes.regular,
            color: opts.cor ?? ESPRESSO,
        })
    }

    link(rect: [number, number, number, number], url: string) {
        this.links.push({ page: this.page, rect, url })
    }

    secao(titulo: string) {
        this.garantir(26 + 40)
        this.y -= 14
        this.page.drawRectangle({ x: MARGEM, y: this.y - 20, width: LARGURA, height: 20, color: CREME })
        this.page.drawRectangle({ x: MARGEM, y: this.y - 20, width: 3, height: 20, color: BRONZE })
        this.texto(titulo.toUpperCase(), MARGEM + 10, this.y - 14, 9.5, { negrito: true })
        this.y -= 28
    }

    campo(rotulo: string, valor: string, opts: { link?: boolean } = {}) {
        const xValor = MARGEM + 150
        const larguraValor = LARGURA - 150
        const size = 10
        const linhas = valor ? quebrarLinhas(valor, this.fontes.regular, size, larguraValor) : []
        const altura = Math.max(1, linhas.length) * 13 + 3
        this.garantir(altura)

        this.texto(rotulo, MARGEM + 10, this.y - 10, 9.5, { negrito: true, cor: MUTED })
        if (linhas.length === 0) {
            // Campo para a equipe preencher à mão.
            this.page.drawLine({
                start: { x: xValor, y: this.y - 12 },
                end: { x: xValor + 120, y: this.y - 12 },
                thickness: 0.6,
                color: LINHA,
            })
        }
        linhas.forEach((linha, i) => this.texto(linha, xValor, this.y - 10 - i * 13, size))
        if (opts.link && valor.startsWith("http")) {
            this.link([xValor, this.y - 13 - (linhas.length - 1) * 13, xValor + larguraValor, this.y], valor)
        }
        this.y -= altura
    }

    aplicarLinks() {
        for (const { page, rect, url } of this.links) {
            const annot = this.pdf.context.register(
                this.pdf.context.obj({
                    Type: "Annot",
                    Subtype: "Link",
                    Rect: rect,
                    Border: [0, 0, 0],
                    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
                })
            )
            const existentes = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)
            if (existentes) existentes.push(annot)
            else page.node.set(PDFName.of("Annots"), this.pdf.context.obj([annot]))
        }
    }
}

function desenharCabecalho(layout: Layout, os: OrdemServico, logo: PDFImage | null, fontes: Fontes) {
    const topo = layout.y
    let xTitulo = MARGEM

    if (logo) {
        const dims = logo.scaleToFit(62, 62)
        layout.page.drawImage(logo, { x: MARGEM, y: topo - dims.height, width: dims.width, height: dims.height })
        xTitulo = MARGEM + dims.width + 14
    }

    layout.texto("Ordem de serviço", xTitulo, topo - 26, 22, { negrito: true })
    layout.texto("Construção de telhado", xTitulo, topo - 44, 11.5, { cor: MUTED })

    const numeroSize = 15
    const numeroLargura = fontes.negrito.widthOfTextAtSize(paraWinAnsi(os.numero), numeroSize)
    layout.texto(os.numero, MARGEM + LARGURA - numeroLargura, topo - 24, numeroSize, { negrito: true, cor: BRONZE })

    // O PDF é montado a cada acesso ao link: vale quem imprimiu e quando, não um "autor".
    // Nome comprido encurta; a data fica sempre inteira.
    const impressaSize = 8.5
    const larguraMaxima = 300
    const moldura = (nome: string) => `Impressa por ${nome} em ${os.impressaEm}`
    const larguraNome = larguraMaxima - fontes.regular.widthOfTextAtSize(paraWinAnsi(moldura("")), impressaSize)
    const impressa = moldura(cortarComReticencias(os.impressaPor, fontes.regular, impressaSize, larguraNome))
    const impressaLargura = fontes.regular.widthOfTextAtSize(paraWinAnsi(impressa), impressaSize)
    layout.texto(impressa, MARGEM + LARGURA - impressaLargura, topo - 40, impressaSize, { cor: MUTED })

    layout.y = topo - 70
    layout.page.drawLine({
        start: { x: MARGEM, y: layout.y },
        end: { x: MARGEM + LARGURA, y: layout.y },
        thickness: 1.5,
        color: BRONZE,
    })
    layout.y -= 14
}

/**
 * Texto do aviso de cartão: a quitação e, abaixo dela, uma linha por acréscimo
 * no cartão com saldo. Sem a quitação no cartão, o aviso sai só com os acréscimos.
 */
export function textoAvisoCartao(os: Pick<OrdemServico, "cobrancaCartao" | "acrescimosCartao">) {
    const cobranca = os.cobrancaCartao
    const acrescimos = os.acrescimosCartao
    if (!cobranca && acrescimos.length === 0) return null

    const titulo = cobranca
        ? "ATENÇÃO: QUITAÇÃO NO CARTÃO DE CRÉDITO"
        : `ATENÇÃO: ${acrescimos.length === 1 ? "ACRÉSCIMO" : "ACRÉSCIMOS"} NO CARTÃO DE CRÉDITO`

    const paragrafos: string[] = []
    if (cobranca) {
        const parcelas = cobranca.parcelas === 1
            ? "à vista (1x)"
            : `em ${cobranca.parcelas}x de ${formatCurrency(cobranca.valorParcela)}`
        paragrafos.push(
            `Cobrar ${formatCurrency(cobranca.valor)} no cartão de crédito ${parcelas}, numa única operação.`,
            "Passar o cartão ao concluir a obra, depois da aprovação do cliente. Levar a maquininha.",
        )
    }
    for (const acrescimo of acrescimos) {
        paragrafos.push(`Acréscimo: ${formatCurrency(acrescimo.valor)} em ${acrescimo.parcelas}x, saldo ${formatCurrency(acrescimo.saldo)}`)
    }

    return { titulo, paragrafos }
}

function desenharAvisoCartao(layout: Layout, os: OrdemServico, fontes: Fontes) {
    const aviso = textoAvisoCartao(os)
    if (!aviso) return

    const { titulo } = aviso
    const corpo = aviso.paragrafos.join("\n")

    // A OS impressa pode ficar dias com a equipe: o valor é o do momento da impressão.
    const validade = `Valores de ${os.impressaEm}. Na dúvida, ligue para o escritório.`

    const padding = 14
    const larguraTexto = LARGURA - padding * 2 - 6
    const linhas = quebrarLinhas(corpo, fontes.negrito, 11.5, larguraTexto)
    const linhasValidade = quebrarLinhas(validade, fontes.regular, 10, larguraTexto)
    const altura = padding * 2 + 20 + linhas.length * 15 + 3 + linhasValidade.length * 13

    layout.garantir(altura + 8)
    const base = layout.y - altura
    layout.page.drawRectangle({ x: MARGEM, y: base, width: LARGURA, height: altura, color: ALERTA })
    layout.page.drawRectangle({ x: MARGEM, y: base, width: 6, height: altura, color: ESPRESSO })

    const x = MARGEM + padding + 6
    layout.texto(titulo, x, layout.y - padding - 14, 15, { negrito: true, cor: BRANCO })
    linhas.forEach((linha, i) => layout.texto(linha, x, layout.y - padding - 36 - i * 15, 11.5, { negrito: true, cor: BRANCO }))
    const yValidade = layout.y - padding - 37 - linhas.length * 15
    linhasValidade.forEach((linha, i) => layout.texto(linha, x, yValidade - i * 13, 10, { cor: BRANCO }))

    layout.y = base - 8
}

function desenharResumo(layout: Layout, os: OrdemServico, fontes: Fontes) {
    // A mão de obra fica logo abaixo do "Cobrar R$ ..." do cartão: o rótulo diz
    // com todas as letras que esse valor não é do cliente.
    const colunas: Array<[string, string]> = [
        ["Equipe responsável", os.equipe],
        ["Mão de obra da equipe (não cobrar do cliente)", os.maoDeObraEquipe],
    ]
    const larguraColuna = LARGURA / colunas.length
    layout.garantir(40)
    colunas.forEach(([rotulo, valor], i) => {
        const x = MARGEM + i * larguraColuna
        layout.texto(cortarComReticencias(rotulo, fontes.negrito, 8.5, larguraColuna - 12), x, layout.y - 10, 8.5, { negrito: true, cor: MUTED })
        layout.texto(cortarComReticencias(valor, fontes.negrito, 12, larguraColuna - 12), x, layout.y - 26, 12, { negrito: true })
    })
    layout.y -= 34
}

function desenharMadeiras(layout: Layout, os: OrdemServico, fontes: Fontes) {
    layout.secao("Lista de madeiras")

    if (os.madeiras.length === 0) {
        layout.texto("Nenhum pedido de madeira lançado para esta obra.", MARGEM + 10, layout.y - 10, 10, { cor: MUTED })
        layout.y -= 18
        return
    }

    const colunas = [
        { titulo: "Componente", largura: LARGURA * 0.34, alinhar: "esquerda" as const, campo: "componente" as const },
        { titulo: "Madeira", largura: LARGURA * 0.32, alinhar: "esquerda" as const, campo: "madeira" as const },
        { titulo: "Quantidade", largura: LARGURA * 0.16, alinhar: "direita" as const, campo: "quantidade" as const },
        { titulo: "Tamanho", largura: LARGURA * 0.18, alinhar: "direita" as const, campo: "tamanho" as const },
    ]
    const alturaLinha = 20

    const desenharLinha = (valores: string[], opts: { cabecalho?: boolean; zebra?: boolean }) => {
        const fundo = opts.cabecalho ? CREME : opts.zebra ? ZEBRA : null
        if (fundo) {
            layout.page.drawRectangle({ x: MARGEM, y: layout.y - alturaLinha, width: LARGURA, height: alturaLinha, color: fundo })
        }
        let x = MARGEM
        colunas.forEach((coluna, i) => {
            const font = opts.cabecalho ? fontes.negrito : fontes.regular
            const size = opts.cabecalho ? 9 : 10
            const valor = paraWinAnsi(valores[i])
            const larguraValor = font.widthOfTextAtSize(valor, size)
            const xTexto = coluna.alinhar === "direita" ? x + coluna.largura - 10 - larguraValor : x + 10
            layout.texto(valor, xTexto, layout.y - 13.5, size, { negrito: opts.cabecalho })
            x += coluna.largura
        })
        layout.page.drawLine({
            start: { x: MARGEM, y: layout.y - alturaLinha },
            end: { x: MARGEM + LARGURA, y: layout.y - alturaLinha },
            thickness: 0.5,
            color: LINHA,
        })
        layout.y -= alturaLinha
    }

    const cabecalho = colunas.map((c) => c.titulo)
    desenharLinha(cabecalho, { cabecalho: true })
    os.madeiras.forEach((madeira, i) => {
        if (layout.garantir(alturaLinha)) desenharLinha(cabecalho, { cabecalho: true })
        desenharLinha(colunas.map((c) => madeira[c.campo]), { zebra: i % 2 === 1 })
    })
}

function desenharRodapes(pdf: PDFDocument, os: OrdemServico, fonte: PDFFont) {
    const paginas = pdf.getPages()
    paginas.forEach((page, i) => {
        const texto = paraWinAnsi(`Grand Design · Ordem de serviço ${os.numero} · página ${i + 1} de ${paginas.length}`)
        const largura = fonte.widthOfTextAtSize(texto, 8)
        page.drawText(texto, { x: (A4[0] - largura) / 2, y: MARGEM - 14, size: 8, font: fonte, color: MUTED })
    })
}

export async function renderOrdemServicoPdf(os: OrdemServico, opts: { logoPng?: Uint8Array | null } = {}) {
    const pdf = await PDFDocument.create()
    pdf.setTitle(paraWinAnsi(os.titulo))
    pdf.setAuthor("Grand Design")
    pdf.setCreator("Sistema Grand Design")
    pdf.setLanguage("pt-BR")

    const fontes: Fontes = {
        regular: await pdf.embedFont(StandardFonts.Helvetica),
        negrito: await pdf.embedFont(StandardFonts.HelveticaBold),
    }

    let logo: PDFImage | null = null
    if (opts.logoPng) {
        try {
            logo = await pdf.embedPng(opts.logoPng)
        } catch {
            logo = null
        }
    }

    const layout = new Layout(pdf, fontes)
    desenharCabecalho(layout, os, logo, fontes)
    desenharAvisoCartao(layout, os, fontes)
    desenharResumo(layout, os, fontes)

    layout.secao("Dados do cliente")
    layout.campo("Nome", os.cliente.nome)
    layout.campo("Telefone", os.cliente.telefone)
    layout.campo("Endereço", os.cliente.endereco)
    layout.campo("Localização", os.cliente.localizacao, { link: true })

    layout.secao("Especificações da obra")
    os.especificacoes.forEach((esp) => layout.campo(esp.rotulo, esp.valor))

    desenharMadeiras(layout, os, fontes)

    layout.aplicarLinks()
    desenharRodapes(pdf, os, fontes.regular)

    return pdf.save()
}
