/**
 * Excluir uma conta a pagar vinculada a pedido de compra não apaga a conta: dispara
 * o estorno da integração financeira do pedido. Quando a conta já tem pagamento
 * registrado, esse estorno cria lançamentos reversos, zera o valor pago e devolve o
 * dinheiro ao saldo da conta bancária.
 *
 * Isso não pode acontecer como efeito colateral de um clique em "excluir". O guard
 * abaixo exige intenção explícita (`estornar=1`) e autorização de ADMIN/DEV antes de
 * deixar o estorno seguir.
 */

export type ReversalGuardInput = {
    status: string
    valorPago: number
    hasLancamentos: boolean
    /** Usuário confirmou o estorno explicitamente (query `estornar=1`). */
    confirmed: boolean
    isAdminOrDev: boolean
}

export type ReversalGuardResult =
    | { allowed: true }
    | { allowed: false; code: string; message: string; httpStatus: number }

export function hasFinancialImpact(input: Pick<ReversalGuardInput, "valorPago" | "hasLancamentos">) {
    return Number(input.valorPago) > 0 || input.hasLancamentos
}

export function checkPurchaseOrderReversal(input: ReversalGuardInput): ReversalGuardResult {
    if (input.status === "CANCELADO") {
        return {
            allowed: false,
            code: "INTEGRACAO_JA_CANCELADA",
            message: "A integração financeira desta conta já está cancelada.",
            httpStatus: 400,
        }
    }

    // Pedido integrado sem pagamento: desintegrar é reversível e não mexe em caixa.
    if (!hasFinancialImpact(input)) return { allowed: true }

    if (!input.confirmed) {
        return {
            allowed: false,
            code: "ESTORNO_REQUER_CONFIRMACAO",
            message:
                "Esta conta tem pagamento registrado. Excluí-la estornaria os lançamentos e devolveria o valor ao saldo da conta bancária. Confirme o estorno para continuar.",
            httpStatus: 409,
        }
    }

    if (!input.isAdminOrDev) {
        return {
            allowed: false,
            code: "ESTORNO_REQUER_AUTORIZACAO",
            message: "Apenas ADMIN/DEV podem estornar uma conta já paga. Peça autorização antes de continuar.",
            httpStatus: 403,
        }
    }

    return { allowed: true }
}
