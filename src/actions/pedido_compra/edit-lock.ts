/**
 * Quando a edição de um pedido de compra fica travada pelo financeiro.
 *
 * A regra vive aqui porque a tela e o backend já divergiram uma vez: o backend passou
 * a sincronizar a conta não paga em vez de exigir estorno (4f59a29), mas a tela
 * continuou travando por "integrado". O resultado era ter que desintegrar, editar e
 * reintegrar para mudar um valor, deixando uma conta cancelada de lixo e criando
 * outra no lugar.
 *
 * Trava de verdade só existe quando há pagamento registrado: aí mexer no valor do
 * pedido mexeria em dinheiro já movimentado.
 */

export type PedidoEditLockInput = {
    integracaoStatus: string | null | undefined
    /** Valor já pago da conta ativa (não cancelada) vinculada ao pedido. */
    contaAtivaValorPago: number | null | undefined
}

export const PEDIDO_EDIT_LOCK_MESSAGE =
    "Este pedido tem pagamento registrado na conta vinculada. Ajuste o valor direto na conta a pagar, ou estorne o pagamento antes de editar o pedido."

export function isPedidoIntegrado(integracaoStatus: string | null | undefined) {
    return String(integracaoStatus ?? "").toUpperCase() === "INTEGRADO"
}

export function isPedidoEditLocked(input: PedidoEditLockInput) {
    if (!isPedidoIntegrado(input.integracaoStatus)) return false
    return Number(input.contaAtivaValorPago ?? 0) > 0
}
