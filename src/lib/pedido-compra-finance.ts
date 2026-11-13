import type { FinanceiroContaPagarStatus, PedidoFinanceIntegrationStatus, PedidoStatus } from "@/types/pedido-compra"

const FINANCIAL_STATUS: PedidoStatus[] = ["AGUARDANDO_PAGAMENTO", "AGUARDANDO_ENTREGA", "ENTREGUE"]

export function statusRequiresFinanceIntegration(status: PedidoStatus) {
  return FINANCIAL_STATUS.includes(status)
}

export function isPedidoIntegrated(status: PedidoFinanceIntegrationStatus | null | undefined) {
  return status === "INTEGRADO"
}

export function canIntegratePedido(status: PedidoFinanceIntegrationStatus | null | undefined) {
  return status !== "INTEGRADO"
}

export function canReversePedidoIntegration(status: PedidoFinanceIntegrationStatus | null | undefined) {
  return status === "INTEGRADO"
}

export function getPedidoFinanceLabel(status: PedidoFinanceIntegrationStatus | null | undefined) {
  if (status === "INTEGRADO") return "Integrado"
  if (status === "ESTORNADO") return "Estornado"
  return "Não integrado"
}

export function getPedidoFinanceBadgeClass(status: PedidoFinanceIntegrationStatus | null | undefined) {
  if (status === "INTEGRADO") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700"
  }

  if (status === "ESTORNADO") {
    return "border-amber-200 bg-amber-50 text-amber-700"
  }

  // Tokens do guia (borda de badge, superfície sutil, texto secundário): 5,4:1.
  // O texto "muito mudo" de antes dava 3,1:1 em 11px.
  return "border-[var(--border-badge)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
}

export function getPayableStatusLabel(status: FinanceiroContaPagarStatus | null | undefined) {
  if (!status) return "Sem conta vinculada"

  const labels: Record<FinanceiroContaPagarStatus, string> = {
    PENDENTE: "Pendente",
    PAGO: "Pago",
    PARCIAL: "Parcial",
    ATRASADO: "Atrasado",
    CANCELADO: "Cancelado",
  }

  return labels[status]
}
