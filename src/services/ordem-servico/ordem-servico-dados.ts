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

/** Acréscimo no cartão ainda com saldo: vira uma linha no aviso de cartão da OS. */
export type AcrescimoNoCartao = {
    descricao: string
    /** Valor do acréscimo, como foi lançado. */
    valor: number
    parcelas: number
    /** Quanto ainda falta receber dele. */
    saldo: number
}

export type OrdemServico = {
    titulo: string
    numero: string
    /** Data e hora em que o PDF foi montado: cada acesso ao link monta de novo. */
    impressaEm: string
    /** Quem abriu o link agora, não quem "criou" a OS. */
    impressaPor: string
    equipe: string
    /** Mão de obra paga à equipe: não é valor a cobrar do cliente. */
    maoDeObraEquipe: string
    cobrancaCartao: CobrancaCartao | null
    /** Uma linha por acréscimo, abaixo da quitação; sem quitação no cartão, o aviso sai só com eles. */
    acrescimosCartao: AcrescimoNoCartao[]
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

type ContaAReceber = { valor_total: Numerico; valor_recebido: Numerico }

function saldo(conta: ContaAReceber) {
    return Math.max(0, (toNumber(conta.valor_total) ?? 0) - (toNumber(conta.valor_recebido) ?? 0))
}

/**
 * O saldo da conta a receber da quitação é a fonte do que falta cobrar. Obra
 * antiga, sem a conta, cai no status de pagamento da própria obra.
 */
export function valorQuitacaoEmAberto(params: {
    contas: ContaAReceber[]
    statusQuitacao: string | null | undefined
    valorQuitacao: Numerico
}): number {
    if (params.contas.length > 0) {
        return Math.round(params.contas.reduce((total, conta) => total + saldo(conta), 0) * 100) / 100
    }
    return String(params.statusQuitacao ?? "").toUpperCase() === "EFETUADO" ? 0 : toNumber(params.valorQuitacao) ?? 0
}

/**
 * Acréscimos no cartão ("Nx") com saldo a receber: a equipe passa esse cartão na
 * obra, junto com a quitação. Pix e acréscimo já recebido ficam de fora.
 */
export function acrescimosNoCartao(
    contas: Array<ContaAReceber & { descricao: string | null; forma_pagamento_origem: string | null }>
): AcrescimoNoCartao[] {
    return contas.flatMap((conta) => {
        const cobranca = cobrancaNoCartao({ forma: conta.forma_pagamento_origem, valorEmAberto: saldo(conta) })
        if (!cobranca) return []
        return [{
            descricao: conta.descricao?.trim() || "Acréscimo",
            valor: Math.round((toNumber(conta.valor_total) ?? 0) * 100) / 100,
            parcelas: cobranca.parcelas,
            saldo: cobranca.valor,
        }]
    })
}

function categoria(pedido: { categoria: string | null }) {
    return String(pedido.categoria ?? "").trim().toUpperCase()
}

export function formatarDataHora(data: Date) {
    const fuso = { timeZone: "America/Sao_Paulo" } as const
    const dia = data.toLocaleDateString("pt-BR", fuso)
    const hora = data.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" })
    return `${dia} às ${hora}`
}

export function montarOrdemServico(params: {
    obra: OrdemServicoObra
    impressaPor: string
    valorQuitacaoEmAberto: number
    /** Já filtrados por acrescimosNoCartao. */
    acrescimosCartao?: AcrescimoNoCartao[]
    impressaEm: Date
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

    return {
        titulo: `OS - ${nomeCliente} ${numero}`,
        numero,
        impressaEm: formatarDataHora(params.impressaEm),
        impressaPor: params.impressaPor.trim() || "-",
        equipe: obra.equipe?.trim() || "Sem equipe definida",
        maoDeObraEquipe: formatCurrency(toNumber(obra.valor_mao_de_obra) ?? 0),
        cobrancaCartao: cobrancaNoCartao({
            forma: obra.forma_pagamento_quitacao,
            valorEmAberto: params.valorQuitacaoEmAberto,
        }),
        acrescimosCartao: params.acrescimosCartao ?? [],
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
