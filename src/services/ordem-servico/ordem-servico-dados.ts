import { formatCurrency } from "@/lib/utils"

type Numerico = { toString(): string } | number | string | null | undefined

export type OrdemServicoObra = {
    id: number
    orcamento_id: number | null
    tipo_obra: string | null
    largura: Numerico
    comprimento: Numerico
    largura_maior: Numerico
    largura_menor: Numerico
    comprimento_maior: Numerico
    comprimento_menor: Numerico
    telha_escolhida: string | null
    valor_mao_de_obra: Numerico
    endereco_obra: string | null
    maps_url: string | null
    forma_pagamento_quitacao: string | null
    cliente: { nome: string | null; telefone: string | null } | null
    equipe: string | null
    pedidos: Array<{
        categoria: string | null
        itens: Array<{
            descricao: string | null
            quantidade: Numerico
            tamanho: Numerico
            componente: string | null
        }>
    }>
}

export type CobrancaCartao = {
    valor: number
    parcelas: number
    valorParcela: number
}

export type OrdemServico = {
    titulo: string
    numero: string
    geradaEm: string
    equipe: string
    autor: string
    pagamentoServico: string
    cobrancaCartao: CobrancaCartao | null
    cliente: { nome: string; telefone: string; endereco: string; localizacao: string }
    especificacoes: Array<{ rotulo: string; valor: string }>
    madeiras: Array<{ componente: string; madeira: string; quantidade: string; tamanho: string }>
}

function toNumber(value: Numerico) {
    if (value == null || value === "") return null
    const num = Number(value)
    return Number.isFinite(num) ? num : null
}

function formatMedida(value: Numerico) {
    const num = toNumber(value)
    if (num == null) return ""
    return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatQuantidade(value: Numerico) {
    const num = toNumber(value)
    if (num == null) return ""
    return num.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
}

export function formatTelefone(raw: string | null | undefined) {
    const d = String(raw ?? "").replace(/\D/g, "")
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    return String(raw ?? "").trim()
}

/**
 * A quitação é no cartão quando a forma é "1x" a "21x" (Pix é a única outra
 * opção da obra). Só vira aviso na OS se ainda houver saldo a receber: com a
 * quitação já recebida, a equipe não pode cobrar de novo.
 */
export function cobrancaNoCartao(params: {
    forma: string | null | undefined
    valorEmAberto: number
}): CobrancaCartao | null {
    const match = String(params.forma ?? "").trim().match(/^(\d{1,2})\s*x$/i)
    if (!match) return null

    const parcelas = Number(match[1])
    const valor = Math.round(params.valorEmAberto * 100) / 100
    if (!(parcelas > 0) || !(valor > 0)) return null

    return { valor, parcelas, valorParcela: Math.round((valor / parcelas) * 100) / 100 }
}

function categoria(pedido: { categoria: string | null }) {
    return String(pedido.categoria ?? "").trim().toUpperCase()
}

export function montarOrdemServico(params: {
    obra: OrdemServicoObra
    autor: string
    valorQuitacaoEmAberto: number
    geradaEm: Date
}): OrdemServico {
    const { obra } = params
    const nomeCliente = obra.cliente?.nome?.trim() || "Cliente sem nome"
    const numero = obra.orcamento_id ? `#${obra.orcamento_id}` : `Obra #${obra.id}`

    const madeiras = obra.pedidos
        .filter((pedido) => categoria(pedido) === "MADEIRA")
        .flatMap((pedido) =>
            pedido.itens.map((item) => {
                const tamanho = formatMedida(item.tamanho)
                return {
                    componente: item.componente?.trim() || "-",
                    madeira: item.descricao?.trim() || "-",
                    quantidade: formatQuantidade(item.quantidade) || "-",
                    tamanho: tamanho ? `${tamanho} m` : "-",
                }
            })
        )

    const quantidadeTelhas = obra.pedidos
        .filter((pedido) => ["TELHA", "TELHAS"].includes(categoria(pedido)))
        .flatMap((pedido) => pedido.itens)
        .reduce((total, item) => total + (toNumber(item.quantidade) ?? 0), 0)

    const especificacoes = [
        { rotulo: "Dimensões", valor: `${formatMedida(obra.largura) || "0,00"} x ${formatMedida(obra.comprimento) || "0,00"}` },
    ]

    // Coberta em L: as quatro medidas do L ajudam a equipe a marcar a estrutura.
    if ([obra.largura_maior, obra.largura_menor, obra.comprimento_maior, obra.comprimento_menor].some((v) => toNumber(v) != null)) {
        especificacoes.push(
            { rotulo: "Largura maior / menor", valor: `${formatMedida(obra.largura_maior) || "-"} / ${formatMedida(obra.largura_menor) || "-"}` },
            { rotulo: "Comprimento maior / menor", valor: `${formatMedida(obra.comprimento_maior) || "-"} / ${formatMedida(obra.comprimento_menor) || "-"}` },
        )
    }

    // Queda e altura saem em branco, como na OS do Google Docs: a equipe preenche na obra.
    especificacoes.push(
        { rotulo: "Tipo da obra", valor: obra.tipo_obra?.trim() || "-" },
        { rotulo: "Queda (%)", valor: "" },
        { rotulo: "Altura", valor: "" },
        { rotulo: "Tipo de telha", valor: obra.telha_escolhida?.trim() || "-" },
        { rotulo: "Quantidade de telhas", valor: quantidadeTelhas > 0 ? formatQuantidade(quantidadeTelhas) : "-" },
    )

    const fuso = { timeZone: "America/Sao_Paulo" } as const
    const data = params.geradaEm.toLocaleDateString("pt-BR", fuso)
    const hora = params.geradaEm.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" })

    return {
        titulo: `OS - ${nomeCliente} ${numero}`,
        numero,
        geradaEm: `${data} às ${hora}`,
        equipe: obra.equipe?.trim() || "Sem equipe definida",
        autor: params.autor.trim() || "-",
        pagamentoServico: formatCurrency(toNumber(obra.valor_mao_de_obra) ?? 0),
        cobrancaCartao: cobrancaNoCartao({
            forma: obra.forma_pagamento_quitacao,
            valorEmAberto: params.valorQuitacaoEmAberto,
        }),
        cliente: {
            nome: nomeCliente,
            telefone: formatTelefone(obra.cliente?.telefone) || "-",
            endereco: obra.endereco_obra?.trim() || "-",
            localizacao: obra.maps_url?.trim() || "-",
        },
        especificacoes,
        madeiras,
    }
}
