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

    return null
}
