/**
 * Regras do plano de pagamento da obra.
 *
 * O padrão é 60% de entrada e 40% de quitação, mas parte dos clientes paga 100%
 * na entrada. Como a tela exigia quitação > 0, o comercial vinha lançando R$ 1,00
 * de quitação para conseguir salvar — o que criava uma conta a receber de R$ 1,00
 * que nunca fecha. Quando a entrada cobre o valor da obra, a quitação é zero e
 * forma/status deixam de ser obrigatórios.
 */

export type PaymentPlanInput = {
    valorObra: number
    entradaValor: number
    quitacaoValor: number
}

export function quitacaoRestante(input: PaymentPlanInput) {
    const restante = Number(input.valorObra) - Number(input.entradaValor)
    return restante > 0 ? restante : 0
}

/** True quando a entrada cobre o valor da obra e não há saldo a quitar. */
export function isPagamentoIntegralNaEntrada(input: Pick<PaymentPlanInput, "valorObra" | "entradaValor">) {
    return Number(input.entradaValor) > 0 && Number(input.entradaValor) >= Number(input.valorObra)
}

export function isQuitacaoObrigatoria(input: Pick<PaymentPlanInput, "valorObra" | "entradaValor">) {
    return !isPagamentoIntegralNaEntrada(input)
}

/** Divisões que o comercial usa: 60/40 é o padrão, 50/50 e 100% na entrada também acontecem. */
export const DIVISOES_PAGAMENTO = [
    { id: "60-40", rotulo: "60/40", percentualEntrada: 60 },
    { id: "50-50", rotulo: "50/50", percentualEntrada: 50 },
    { id: "100", rotulo: "100% na entrada", percentualEntrada: 100 },
] as const

export type DivisaoPagamentoId = (typeof DIVISOES_PAGAMENTO)[number]["id"]

/**
 * Valores de entrada e quitação para uma divisão. A entrada é arredondada em
 * centavos e a quitação fica com o resto, para os dois sempre somarem o valor da obra.
 */
export function dividirPagamento(valorObra: number, percentualEntrada: number) {
    const total = Math.round(Number(valorObra) * 100)
    if (!(total > 0)) return { entrada: 0, quitacao: 0 }
    const pct = Math.min(Math.max(Number(percentualEntrada), 0), 100)
    const entrada = Math.round((total * pct) / 100)
    return { entrada: entrada / 100, quitacao: (total - entrada) / 100 }
}

/** Qual divisão os valores atuais formam, ou null se for uma divisão própria. */
export function divisaoAtual(input: PaymentPlanInput): DivisaoPagamentoId | null {
    const total = Math.round(Number(input.valorObra) * 100)
    const entrada = Math.round(Number(input.entradaValor) * 100)
    const quitacao = Math.round(Number(input.quitacaoValor) * 100)
    if (!(total > 0) || entrada + quitacao !== total) return null
    const achada = DIVISOES_PAGAMENTO.find((d) => {
        const v = dividirPagamento(input.valorObra, d.percentualEntrada)
        return Math.round(v.entrada * 100) === entrada
    })
    return achada?.id ?? null
}

type Parcela<F, S> = { valor?: number; forma?: F | null; status?: S | null }

/**
 * Quitação depois de a entrada mudar: o valor é sempre o contrato menos a entrada.
 * Sem saldo, forma e status saem (não existe quitação). Quando o saldo volta
 * (100% na entrada → 60/40, ou entrada digitada a mais e corrigida), voltam a
 * forma e o status que a pessoa tinha escolhido, guardados em `guardada`.
 */
export function quitacaoParaEntrada<F, S>(
    valorObra: number,
    novaEntrada: number,
    atual: Parcela<F, S>,
    guardada: { forma?: F | null; status?: S | null } | null,
): { valor: number; forma: F | null; status: S | null } {
    const saldo = quitacaoRestante({ valorObra, entradaValor: novaEntrada, quitacaoValor: 0 })
    if (!(saldo > 0)) return { valor: 0, forma: null, status: null }
    return {
        valor: saldo,
        forma: atual.forma ?? guardada?.forma ?? null,
        status: atual.status ?? guardada?.status ?? null,
    }
}

export type PaymentPlanIssue = {
    field: "entrada.valor" | "quitacao.valor"
    message: string
}

/**
 * Valida apenas os valores do plano. Forma e status continuam sendo validados na
 * tela, mas só quando a quitação for obrigatória.
 */
export function validatePaymentPlan(input: PaymentPlanInput): PaymentPlanIssue | null {
    const valorObra = Number(input.valorObra)
    const entrada = Number(input.entradaValor)
    const quitacao = Number(input.quitacaoValor)

    if (!(entrada > 0)) {
        return { field: "entrada.valor", message: "Valor de entrada é obrigatório." }
    }

    if (entrada > valorObra) {
        return {
            field: "entrada.valor",
            message: "Entrada não pode ser maior que o valor da obra.",
        }
    }

    if (isQuitacaoObrigatoria({ valorObra, entradaValor: entrada }) && !(quitacao > 0)) {
        return {
            field: "quitacao.valor",
            message: "Valor da quitação é obrigatório quando a entrada não cobre o valor da obra.",
        }
    }

    // Entrada + quitação têm de fechar o contrato: um saldo a mais ou a menos vira
    // conta a receber errada (era o caso da quitação de R$ 1,00 com entrada cheia).
    if (!somaFechaContrato(input)) {
        return {
            field: "entrada.valor",
            message: `Entrada e quitação somam ${formatarReais(entrada + quitacao)}, mas o contrato é ${formatarReais(valorObra)}. Use "Recalcular a quitação", em Pagamento.`,
        }
    }

    return null
}

const centavos = (v: number) => Math.round(Number(v) * 100)

function formatarReais(v: number) {
    return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ")
}

/** True quando entrada + quitação somam exatamente o valor do contrato (em centavos). */
export function somaFechaContrato(input: PaymentPlanInput) {
    return centavos(input.entradaValor) + centavos(input.quitacaoValor) === centavos(input.valorObra)
}

/** Percentual de uma parte sobre o contrato, como o contrato imprime: "40%", "33,3%". */
export function percentualDoContrato(parte: number, valorObra: number) {
    if (!(Number(valorObra) > 0)) return ""
    const pct = Math.round((Number(parte) / Number(valorObra)) * 1000) / 10
    return `${String(pct).replace(".", ",")}%`
}
