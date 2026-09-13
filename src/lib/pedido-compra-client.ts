import type {
  ListarResult,
  PedidoCompraFinanceIntegrationInput,
  PedidoStatus,
  PurchaseOrderStatusSlug,
} from "@/types/pedido-compra"

type FetchListParams = {
  q?: string
  status?: PurchaseOrderStatusSlug
  obraId?: number | null
}

const PEDIDO_ERROR_BY_CODE: Record<string, string> = {
  PEDIDO_SEM_FORNECEDOR: "Selecione um fornecedor no pedido antes de integrar ao financeiro.",
  PEDIDO_SEM_VALOR: "O pedido não tem valor (itens/frete) para gerar a conta a pagar.",
  PEDIDO_JA_INTEGRADO: "Este pedido já está integrado ao financeiro.",
  PEDIDO_NAO_INTEGRADO: "Este pedido não está integrado ao financeiro.",
  PEDIDO_CANCELADO: "Pedido cancelado não pode ser integrado ao financeiro.",
  PEDIDO_INTEGRADO_FINANCEIRO: "Estorne a integração financeira antes de excluir o pedido.",
  DADOS_INTEGRACAO_INVALIDOS: "Informe fornecedor, data de emissão e data de vencimento.",
  FORNECEDOR_NAO_ENCONTRADO: "O fornecedor selecionado não foi encontrado.",
  CATEGORIA_FINANCEIRA_NAO_ENCONTRADA: "Categoria financeira não encontrada para o pedido.",
  PARAM_INVALID: "Pedido inválido.",
  UNEXPECTED_ERROR: "Algo deu errado no servidor. Tente de novo em instantes.",
}

/** Códigos crus que o backend devolve no campo `error` e não devem chegar ao usuário. */
const RAW_ERROR_FALLBACKS: Record<string, string> = {
  unauthorized: "Sua sessão expirou. Entre de novo para continuar.",
  Unauthorized: "Sua sessão expirou. Entre de novo para continuar.",
  UNEXPECTED_ERROR: "Algo deu errado no servidor. Tente de novo em instantes.",
  PAYLOAD_INVALIDO: "Pedido inválido.",
  INVALID_ID: "Pedido inválido.",
}

/** Erro de API que preserva o código, para a UI decidir o que fazer. */
export class PedidoCompraRequestError extends Error {
  code: string | null
  constructor(message: string, code: string | null) {
    super(message)
    this.name = "PedidoCompraRequestError"
    this.code = code
  }
}

function getErrorCode(body: unknown) {
  if (typeof body === "object" && body !== null && "code" in body) {
    const code = (body as { code?: unknown }).code
    if (typeof code === "string") return code
  }
  return null
}

function getErrorMessage(body: unknown, fallback: string) {
  if (typeof body === "object" && body !== null) {
    const maybeCode = "code" in body ? body.code : null
    if (typeof maybeCode === "string" && PEDIDO_ERROR_BY_CODE[maybeCode]) {
      return PEDIDO_ERROR_BY_CODE[maybeCode]
    }

    const maybeError = "error" in body ? body.error : null
    const maybeMessage = "message" in body ? body.message : null

    if (typeof maybeError === "string" && maybeError) {
      return RAW_ERROR_FALLBACKS[maybeError] ?? maybeError
    }
    if (typeof maybeMessage === "string" && maybeMessage) return maybeMessage
  }

  return fallback
}

export async function fetchPedidoCompraList(params: FetchListParams) {
  const searchParams = new URLSearchParams()
  searchParams.set("page", "1")
  searchParams.set("pageSize", "100")

  if (params.q) searchParams.set("q", params.q)
  if (params.status && params.status !== "todos") searchParams.set("status", params.status)
  if (params.obraId && params.obraId > 0) searchParams.set("obraId", String(params.obraId))

  const response = await fetch(`/api/pedido_compra/listar?${searchParams.toString()}`, { cache: "no-store" })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao listar pedidos"))
  }

  return (body?.data ?? { items: [], page: 1, pageSize: 100, total: 0, totalPages: 1 }) as ListarResult
}

export async function updatePedidoCompraStatusRequest(
  pedidoId: string | number,
  status: PedidoStatus,
  integracao?: PedidoCompraFinanceIntegrationInput
) {
  const response = await fetch(`/api/pedido_compra/status/${pedidoId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, integracao }),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao atualizar status"))
  }

  return body?.data
}

export async function updatePedidoCompraStatusBulkRequest(
  ids: Array<string | number>,
  status: PedidoStatus,
  integracao?: PedidoCompraFinanceIntegrationInput
) {
  const response = await fetch("/api/pedido_compra/status/bulk", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, status, integracao }),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao atualizar status em massa"))
  }

  return body?.data
}

export async function deletePedidoCompraRequest(pedidoId: string | number) {
  const response = await fetch(`/api/pedido_compra/excluir/${pedidoId}`, { method: "DELETE" })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao excluir pedido"))
  }

  return body?.data
}

export async function deletePedidoCompraBulkRequest(ids: Array<string | number>) {
  const response = await fetch("/api/pedido_compra/excluir/bulk", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao excluir pedidos"))
  }

  return body?.data
}

export async function integratePedidoCompraRequest(
  pedidoId: string | number,
  input: PedidoCompraFinanceIntegrationInput
) {
  const response = await fetch(`/api/pedido_compra/integrar/${pedidoId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao integrar pedido ao financeiro"))
  }

  return body?.data
}

export async function integratePedidoCompraBulkRequest(
  ids: Array<string | number>,
  integracao: PedidoCompraFinanceIntegrationInput
) {
  const response = await fetch("/api/pedido_compra/integrar/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, integracao }),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(getErrorMessage(body, "Falha ao integrar pedidos ao financeiro"))
  }

  return body?.data
}

export async function reversePedidoCompraIntegrationRequest(
  pedidoId: string | number,
  options?: { confirmarEstorno?: boolean }
) {
  const query = options?.confirmarEstorno ? "?confirmarEstorno=1" : ""
  const response = await fetch(`/api/pedido_compra/estornar/${pedidoId}${query}`, { method: "POST" })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new PedidoCompraRequestError(
      getErrorMessage(body, "Falha ao estornar integração financeira"),
      getErrorCode(body)
    )
  }

  return body?.data
}

export async function reversePedidoCompraIntegrationBulkRequest(
  ids: Array<string | number>,
  options?: { confirmarEstorno?: boolean }
) {
  const response = await fetch("/api/pedido_compra/estornar/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, confirmarEstorno: options?.confirmarEstorno === true }),
  })
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new PedidoCompraRequestError(
      getErrorMessage(body, "Falha ao estornar integrações financeiras"),
      getErrorCode(body)
    )
  }

  return body?.data
}
