/**
 * O que muda quando a obra passa para "Finalizado". A mesma função decide o que
 * o servidor grava e o que o diálogo de finalizar mostra, para a regra e o aviso
 * nunca divergirem: mudou aqui, mudam os dois.
 *
 * Regra (decidida em 02/11/2026): entrada e quitação ficam "Efetuado" na obra e
 * só o pedido em "Aguardando entrega" passa para "Entregue". Pedido em rascunho,
 * aguardando pagamento ou em qualquer outra etapa fica como está, e o diálogo
 * lista esses à parte, para ninguém achar que foram fechados. As contas a
 * receber do Financeiro não mudam: a baixa delas continua sendo feita lá.
 */

export type ParcelaObra = "entrada" | "quitacao"

export const PAGAMENTO_EFETUADO = "EFETUADO"
export const PEDIDO_ENTREGUE = "ENTREGUE"
const PEDIDO_AGUARDANDO_ENTREGA = "AGUARDANDO_ENTREGA"
const PEDIDO_CANCELADO = "CANCELADO"

type PagamentoAtual = {
    valor?: number | string | null
    forma?: string | null
    /** Aceita o enum do banco ("EFETUADO") e o rótulo da tela ("Efetuado"). */
    status?: string | null
}

type PedidoAtual = {
    id: number
    status: string | null | undefined
    valor: number | string | null | undefined
}

export type EfeitoPagamento = {
    parcela: ParcelaObra
    valor: number
    forma: string | null
    statusAtual: string
    statusNovo: typeof PAGAMENTO_EFETUADO
}

export type EfeitoPedido = {
    id: number
    valor: number
    statusAtual: string
    statusNovo: typeof PEDIDO_ENTREGUE
}

/** Pedido em aberto que a finalização não toca. */
export type PedidoMantido = {
    id: number
    valor: number
    status: string
}

export type EfeitosDaFinalizacao = {
    pagamentos: EfeitoPagamento[]
    /** Os que passam para "Entregue". */
    pedidos: EfeitoPedido[]
    /** Os que continuam em aberto, como estão. Entregues e cancelados não entram. */
    pedidosMantidos: PedidoMantido[]
}

/** "Aguardando entrega", "AGUARDANDO_ENTREGA" e "aguardando_entrega" viram a mesma chave. */
export function chaveStatus(status: string | null | undefined): string {
    return String(status ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "_")
}

function numero(valor: number | string | null | undefined): number {
    const n = Number(valor)
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

export function efeitosDaFinalizacao(obra: {
    entrada: PagamentoAtual
    quitacao: PagamentoAtual
    pedidos: PedidoAtual[]
}): EfeitosDaFinalizacao {
    const pagamentos: EfeitoPagamento[] = []
    for (const parcela of ["entrada", "quitacao"] as const) {
        const atual = obra[parcela]
        const status = chaveStatus(atual.status) || "PENDENTE"
        if (status === PAGAMENTO_EFETUADO) continue
        pagamentos.push({
            parcela,
            valor: numero(atual.valor),
            forma: atual.forma?.trim() || null,
            statusAtual: status,
            statusNovo: PAGAMENTO_EFETUADO,
        })
    }

    const pedidos: EfeitoPedido[] = []
    const pedidosMantidos: PedidoMantido[] = []
    for (const pedido of obra.pedidos) {
        const status = chaveStatus(pedido.status) || "RASCUNHO"
        if (status === PEDIDO_AGUARDANDO_ENTREGA) {
            pedidos.push({ id: pedido.id, valor: numero(pedido.valor), statusAtual: status, statusNovo: PEDIDO_ENTREGUE })
        } else if (status !== PEDIDO_ENTREGUE && status !== PEDIDO_CANCELADO) {
            pedidosMantidos.push({ id: pedido.id, valor: numero(pedido.valor), status })
        }
    }

    return { pagamentos, pedidos, pedidosMantidos }
}

/**
 * Data de conclusão ao finalizar: a escolhida no diálogo; sem ela, a que ficou
 * gravada (obra reaberta e finalizada de novo); sem nenhuma, hoje.
 */
export function dataConclusaoAoFinalizar<T>(escolhida: T | null | undefined, gravada: T | null | undefined, hoje: T): T {
    return escolhida ?? gravada ?? hoje
}
