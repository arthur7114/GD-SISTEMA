import { readFile } from "node:fs/promises"
import path from "node:path"
import { PedidoCompraStatus, StatusFinanceiro, type Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ACRESCIMO_ORIGEM_PREFIXO, isOrigemAcrescimo } from "@/app/obras/lib/acrescimos"
import { acrescimosNoCartao, montarOrdemServico, valorQuitacaoEmAberto } from "./ordem-servico-dados"
import { renderOrdemServicoPdf } from "./ordem-servico-pdf"

/** Conta a receber da quitação, a que diz quanto ainda falta cobrar. */
const CONTA_QUITACAO = {
    origem_obra_tipo: "QUITACAO",
    auto_gerado: true,
    status: { not: StatusFinanceiro.CANCELADO },
} satisfies Prisma.ContaReceberWhereInput

/** Contas dos acréscimos da obra: os que estão no cartão e com saldo entram no aviso. */
const CONTA_ACRESCIMO = {
    origem_obra_tipo: { startsWith: `${ACRESCIMO_ORIGEM_PREFIXO}-` },
    status: { not: StatusFinanceiro.CANCELADO },
} satisfies Prisma.ContaReceberWhereInput

/**
 * Logo da OS: versão de 180 px (o PDF desenha em 62 pt, ~200 dpi na impressão).
 * O original de 494 px era 98% do arquivo. Lido do disco uma vez por processo.
 */
const LOGO_OS = path.join(process.cwd(), "public", "images", "logo-os.png")
let logoOs: Promise<Uint8Array | null> | null = null

function carregarLogo() {
    logoOs ??= readFile(LOGO_OS).catch(() => {
        // Sem o arquivo a OS sai sem logo; tenta de novo no próximo acesso.
        logoOs = null
        return null
    })
    return logoOs
}

export async function carregarOrdemServico(obraId: number, impressaPor: string) {
    const obra = await prisma.obras.findUnique({
        where: { id: obraId },
        select: {
            id: true,
            orcamento_id: true,
            tipo_obra: true,
            largura: true,
            comprimento: true,
            largura_maior: true,
            largura_menor: true,
            comprimento_maior: true,
            comprimento_menor: true,
            telha_escolhida: true,
            valor_mao_de_obra: true,
            endereco_obra: true,
            maps_url: true,
            pagamento_quitacao: true,
            forma_pagamento_quitacao: true,
            status_pagamento_quitacao: true,
            cliente: { select: { nome: true, telefone: true } },
            segmentos: {
                orderBy: { inicio: "asc" },
                take: 1,
                select: { equipe: { select: { nome: true } } },
            },
            // Pedido cancelado não vai para a obra: as madeiras dele não entram na OS.
            pedidos_compra: {
                where: { status: { not: PedidoCompraStatus.CANCELADO } },
                orderBy: { id: "asc" },
                select: {
                    categoria: true,
                    itens: {
                        orderBy: { id: "asc" },
                        select: { descricao: true, quantidade: true, tamanho: true, componente: true },
                    },
                },
            },
            // Quitação e acréscimos numa consulta só; separados logo abaixo.
            contas_receber: {
                where: { OR: [CONTA_QUITACAO, CONTA_ACRESCIMO] },
                orderBy: { id: "asc" },
                select: {
                    origem_obra_tipo: true,
                    descricao: true,
                    forma_pagamento_origem: true,
                    valor_total: true,
                    valor_recebido: true,
                },
            },
        },
    })

    if (!obra) return null

    const contasAcrescimo = obra.contas_receber.filter((conta) => isOrigemAcrescimo(conta.origem_obra_tipo))
    const contasQuitacao = obra.contas_receber.filter((conta) => !isOrigemAcrescimo(conta.origem_obra_tipo))

    return montarOrdemServico({
        obra: {
            ...obra,
            equipe: obra.segmentos[0]?.equipe?.nome ?? null,
            pedidos: obra.pedidos_compra,
        },
        impressaPor,
        valorQuitacaoEmAberto: valorQuitacaoEmAberto({
            contas: contasQuitacao,
            statusQuitacao: obra.status_pagamento_quitacao,
            valorQuitacao: obra.pagamento_quitacao,
        }),
        acrescimosCartao: acrescimosNoCartao(contasAcrescimo),
        impressaEm: new Date(),
    })
}

/** Quanto da quitação ainda falta receber; a tela da obra usa no aviso de cartão ao finalizar. */
export async function carregarSaldoQuitacao(obraId: number): Promise<number> {
    const obra = await prisma.obras.findUnique({
        where: { id: obraId },
        select: {
            pagamento_quitacao: true,
            status_pagamento_quitacao: true,
            contas_receber: { where: CONTA_QUITACAO, select: { valor_total: true, valor_recebido: true } },
        },
    })
    if (!obra) return 0

    return valorQuitacaoEmAberto({
        contas: obra.contas_receber,
        statusQuitacao: obra.status_pagamento_quitacao,
        valorQuitacao: obra.pagamento_quitacao,
    })
}

export async function gerarPdfOrdemServico(obraId: number, impressaPor: string) {
    const os = await carregarOrdemServico(obraId, impressaPor)
    if (!os) return null

    return { os, pdf: await renderOrdemServicoPdf(os, { logoPng: await carregarLogo() }) }
}
