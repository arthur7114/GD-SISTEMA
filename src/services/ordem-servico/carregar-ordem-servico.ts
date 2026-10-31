import { readFile } from "node:fs/promises"
import path from "node:path"
import { PagamentoStatus, PedidoCompraStatus, StatusFinanceiro } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { montarOrdemServico } from "./ordem-servico-dados"
import { renderOrdemServicoPdf } from "./ordem-servico-pdf"

export async function carregarOrdemServico(obraId: number, autor: string) {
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
            contas_receber: {
                where: {
                    origem_obra_tipo: "QUITACAO",
                    auto_gerado: true,
                    status: { not: StatusFinanceiro.CANCELADO },
                },
                select: { valor_total: true, valor_recebido: true },
            },
        },
    })

    if (!obra) return null

    // O saldo da conta a receber é a fonte do que falta cobrar. Obra antiga,
    // sem a conta, cai no status de pagamento da própria obra.
    const valorQuitacaoEmAberto = obra.contas_receber.length > 0
        ? obra.contas_receber.reduce(
            (total, conta) => total + Math.max(0, Number(conta.valor_total) - Number(conta.valor_recebido ?? 0)),
            0
        )
        : obra.status_pagamento_quitacao === PagamentoStatus.EFETUADO
            ? 0
            : Number(obra.pagamento_quitacao ?? 0)

    return montarOrdemServico({
        obra: {
            ...obra,
            equipe: obra.segmentos[0]?.equipe?.nome ?? null,
            pedidos: obra.pedidos_compra,
        },
        autor,
        valorQuitacaoEmAberto,
        geradaEm: new Date(),
    })
}

export async function gerarPdfOrdemServico(obraId: number, autor: string) {
    const os = await carregarOrdemServico(obraId, autor)
    if (!os) return null

    const logoPng = await readFile(path.join(process.cwd(), "public", "images", "logo.png")).catch(() => null)
    return { os, pdf: await renderOrdemServicoPdf(os, { logoPng }) }
}
