import { fromDateOnlyDb } from "@/lib/date-only"
import { statusConfig, statusList, type StatusSlug } from "@/lib/pedido-compra-theme"
import { asNumber, formatPedidoId, toCategoryLabel, toSlugStatus } from "@/lib/pedido-compra-utils"
import type {
  FornecedorOption,
  ObraSearchItem,
  PedidoCompraListItem,
  PurchaseOrder,
  PurchaseOrderCategoryLabel,
  PurchaseOrderStatusSlug,
} from "@/types/pedido-compra"

// Regras da lista de pedidos de compra, fora do React: filtro, contagem, o que
// "Limpar filtros" mexe, chips, seleção e estado guardado. O teste
// (scripts/test-pedido-compra-lista.ts) usa estas mesmas funções.

export type PedidoCompraSortBy = "date" | "number" | "description" | "category" | "value" | "delivery" | "status" | "integration"

export type PedidoCompraFilters = {
  searchTerm: string
  selectedStatus: PurchaseOrderStatusSlug
  selectedCategory: PurchaseOrderCategoryLabel | "todas"
  selectedSupplierId: number | "all"
  selectedProjectId: number | null
  onlyActiveObras: boolean
}

export type PedidoCompraView = {
  viewMode: "list" | "kanban"
  kanbanGroupBy: "category" | "status"
  showEmptyColumns: boolean
  sortBy: PedidoCompraSortBy
  sortOrder: "asc" | "desc"
}

export type StatusCounts = {
  todos: number
  rascunho: number
  aprovado: number
  "em-compra": number
  "aguardando-pagamento": number
  "aguardando-entrega": number
  entregue: number
}

export const PEDIDO_CATEGORIES: PurchaseOrderCategoryLabel[] = ["Madeira", "Telha", "Andaime", "Materiais"]

/**
 * Ponto de partida da lista. "Apenas obras ativas" nasce ligado e é o neutro:
 * não conta como filtro nem aciona "Limpar filtros". Tem chave própria, à
 * vista, com o aviso de quantos pedidos esconde (o Édson viu a lista "toda
 * zerada" com esse filtro ligado lá dentro de "Mais filtros").
 */
export const DEFAULT_FILTERS: PedidoCompraFilters = {
  searchTerm: "",
  selectedStatus: "todos",
  selectedCategory: "todas",
  selectedSupplierId: "all",
  selectedProjectId: null,
  onlyActiveObras: true,
}

export const DEFAULT_VIEW: PedidoCompraView = {
  viewMode: "list",
  kanbanGroupBy: "status",
  showEmptyColumns: true,
  sortBy: "date",
  sortOrder: "desc",
}

const SORT_OPTIONS: PedidoCompraSortBy[] = ["date", "number", "description", "category", "value", "delivery", "status", "integration"]
const STATUS_FILTER_OPTIONS: PurchaseOrderStatusSlug[] = ["todos", ...statusList]

// ─── Da API para a tela ─────────────────────────────────────────────────────

function formatProjectLabel(obraId: number, titulo: string | null) {
  const clean = (titulo ?? "").trim()
  return clean ? `Obra #${obraId} — ${clean}` : `Obra #${obraId}`
}

/** O título da obra já vem no JOIN da lista: nada de buscar obra por obra. */
export function mapListItemsToOrders(items: PedidoCompraListItem[]): PurchaseOrder[] {
  return items.map((item) => {
    const obraId = Number(item.obra_id)
    const fornecedorId = item.fornecedor?.id != null ? Number(item.fornecedor.id) : null

    return {
      id: String(item.id),
      number: formatPedidoId(item.id, item.obra_id),
      description: (item.descricao ?? "").trim() || "—",
      category: toCategoryLabel(item.categoria),
      supplier: (item.fornecedor?.nome ?? "").trim() || "—",
      supplierId: fornecedorId,
      project: formatProjectLabel(obraId, item.obra_titulo),
      obraId,
      obraStatus: item.obra_status ?? null,
      obraTitulo: item.obra_titulo ?? null,
      obraCidade: item.obra_cidade ?? null,
      expectedValue: asNumber(item.valor_pedido ?? item.valor_orcado),
      orderValue: asNumber(item.valor_pedido ?? item.valor_orcado),
      actualValue: item.valor_realizado == null ? undefined : asNumber(item.valor_realizado),
      deliveryDate: fromDateOnlyDb(item.data_entrega),
      status: toSlugStatus(item.status),
      integrated: item.financeiro_integracao_status === "INTEGRADO",
      financeiroIntegracaoStatus: item.financeiro_integracao_status,
      financeiroContaPagarId: item.financeiro_conta_pagar_id,
      financeiroContaPagarStatus: item.financeiro_conta_pagar_status,
      integratedCode: item.financeiro_conta_pagar_id == null ? undefined : `CP #${item.financeiro_conta_pagar_id}`,
      viewed: true,
      createdAt: item.created_at ? String(item.created_at) : "",
    }
  })
}

/** Obras que aparecem na lista, para o rótulo do filtro de obra sair sem busca extra. */
export function indexObrasFromOrders(orders: PurchaseOrder[]): Record<number, ObraSearchItem> {
  const index: Record<number, ObraSearchItem> = {}
  for (const order of orders) {
    if (!Number.isFinite(order.obraId) || order.obraId <= 0 || index[order.obraId]) continue
    index[order.obraId] = {
      id: order.obraId,
      titulo: order.obraTitulo,
      nomeReceptor: null,
      telefoneReceptor: null,
      enderecoEntrega: null,
      linkMaps: null,
      cidade: order.obraCidade,
    }
  }
  return index
}

// ─── Filtro e contagem ──────────────────────────────────────────────────────

export function isPedidoDeObraFinalizada(order: Pick<PurchaseOrder, "obraStatus">) {
  return order.obraStatus === "Finalizado"
}

function normalizeText(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

/** Busca por número (PC-0053 ou 53), fornecedor, descrição ou obra, sem ligar para acento. */
export function matchesSearch(
  order: Pick<PurchaseOrder, "number" | "supplier" | "description" | "project" | "obraTitulo">,
  searchTerm: string
) {
  const query = normalizeText(searchTerm.trim())
  if (!query) return true
  return [order.number, order.supplier, order.description, order.project, order.obraTitulo ?? ""].some((field) =>
    normalizeText(field).includes(query)
  )
}

export function countByStatus(orders: Array<Pick<PurchaseOrder, "status">>): StatusCounts {
  const counts: StatusCounts = {
    todos: orders.length,
    rascunho: 0,
    aprovado: 0,
    "em-compra": 0,
    "aguardando-pagamento": 0,
    "aguardando-entrega": 0,
    entregue: 0,
  }
  for (const order of orders) {
    const key = order.status as keyof StatusCounts
    if (key !== "todos" && key in counts) counts[key] += 1
  }
  return counts
}

export type FilterResult = {
  /** Passa em tudo menos no status: base das contagens das abas. */
  withoutStatus: PurchaseOrder[]
  /** O que a lista e o kanban mostram. */
  visible: PurchaseOrder[]
  statusCounts: StatusCounts
  /** Passariam em todos os filtros, mas são de obra finalizada com "Apenas obras ativas" ligado. */
  hiddenByActiveObras: number
}

export function filterPurchaseOrders(orders: PurchaseOrder[], filters: PedidoCompraFilters): FilterResult {
  const withoutStatus: PurchaseOrder[] = []
  let hiddenByActiveObras = 0

  for (const order of orders) {
    if (filters.selectedProjectId != null && order.obraId !== filters.selectedProjectId) continue
    if (filters.selectedSupplierId !== "all" && order.supplierId !== filters.selectedSupplierId) continue
    if (filters.selectedCategory !== "todas" && order.category !== filters.selectedCategory) continue
    if (!matchesSearch(order, filters.searchTerm)) continue

    if (filters.onlyActiveObras && isPedidoDeObraFinalizada(order)) {
      if (filters.selectedStatus === "todos" || order.status === filters.selectedStatus) hiddenByActiveObras += 1
      continue
    }

    withoutStatus.push(order)
  }

  const visible =
    filters.selectedStatus === "todos"
      ? withoutStatus
      : withoutStatus.filter((order) => order.status === filters.selectedStatus)

  return { withoutStatus, visible, statusCounts: countByStatus(withoutStatus), hiddenByActiveObras }
}

// ─── Filtros ativos, "Limpar filtros" e chips ───────────────────────────────

/**
 * Filtros que se afastam do padrão: decidem "Limpar filtros" e a mensagem de
 * lista vazia. "Apenas obras ativas" fica de fora: tem chave própria e nunca
 * esconde pedido sem dizer quantos.
 */
export function countActiveFilters(filters: PedidoCompraFilters) {
  return [
    filters.searchTerm.trim() !== "",
    filters.selectedStatus !== "todos",
    filters.selectedCategory !== "todas",
    filters.selectedSupplierId !== "all",
    filters.selectedProjectId != null,
  ].filter(Boolean).length
}

/**
 * Filtros recolhidos atrás do botão. No computador, "Mais filtros" guarda só a
 * obra; no celular, "Filtros" guarda também categoria e fornecedor.
 */
export function countCollapsedFilters(filters: PedidoCompraFilters, layout: "desktop" | "mobile") {
  const obra = filters.selectedProjectId != null ? 1 : 0
  if (layout === "desktop") return obra
  return obra + (filters.selectedCategory !== "todas" ? 1 : 0) + (filters.selectedSupplierId !== "all" ? 1 : 0)
}

/** "Limpar filtros" volta ao padrão e deixa "Apenas obras ativas" como a pessoa deixou. */
export function resetFilters(filters: PedidoCompraFilters): PedidoCompraFilters {
  return { ...DEFAULT_FILTERS, onlyActiveObras: filters.onlyActiveObras }
}

export type FilterChipKey = "search" | "status" | "category" | "supplier" | "project"
export type FilterChip = { key: FilterChipKey; label: string }

/**
 * Tudo o que está filtrando a lista, igual nos dois modos. Status e busca
 * entram: no kanban as abas de status somem, e a coluna vazia não explica
 * sozinha por que está vazia.
 */
export function buildFilterChips(
  filters: PedidoCompraFilters,
  context: { fornecedores: FornecedorOption[]; obraTitulo?: string | null }
): FilterChip[] {
  const chips: FilterChip[] = []
  const term = filters.searchTerm.trim()
  if (term) chips.push({ key: "search", label: `Busca: “${term}”` })
  if (filters.selectedStatus !== "todos") {
    const label = statusConfig[filters.selectedStatus as StatusSlug]?.label ?? filters.selectedStatus
    chips.push({ key: "status", label: `Status: ${label}` })
  }
  if (filters.selectedCategory !== "todas") chips.push({ key: "category", label: `Categoria: ${filters.selectedCategory}` })
  if (filters.selectedSupplierId !== "all") {
    // Fornecedor fora da lista (ainda carregando, ou apagado) ganha chip mesmo
    // assim: filtro ligado sem chip é filtro invisível.
    const supplier = context.fornecedores.find((item) => item.id === filters.selectedSupplierId)
    chips.push({ key: "supplier", label: `Fornecedor: ${supplier?.nome?.trim() || `#${filters.selectedSupplierId}`}` })
  }
  if (filters.selectedProjectId != null) {
    const titulo = context.obraTitulo?.trim()
    chips.push({
      key: "project",
      label: titulo ? `Obra: #${filters.selectedProjectId} — ${titulo}` : `Obra: #${filters.selectedProjectId}`,
    })
  }
  return chips
}

export function removeFilter(filters: PedidoCompraFilters, key: FilterChipKey): PedidoCompraFilters {
  switch (key) {
    case "search":
      return { ...filters, searchTerm: DEFAULT_FILTERS.searchTerm }
    case "status":
      return { ...filters, selectedStatus: DEFAULT_FILTERS.selectedStatus }
    case "category":
      return { ...filters, selectedCategory: DEFAULT_FILTERS.selectedCategory }
    case "supplier":
      return { ...filters, selectedSupplierId: DEFAULT_FILTERS.selectedSupplierId }
    case "project":
      return { ...filters, selectedProjectId: DEFAULT_FILTERS.selectedProjectId }
  }
}

// ─── Seleção ────────────────────────────────────────────────────────────────

/** A seleção só vale para o que está na tela: pedido que saiu de vista sai da seleção. */
export function keepVisibleSelection(selectedIds: readonly string[], visibleIds: readonly string[]) {
  const visible = new Set(visibleIds)
  return selectedIds.filter((id) => visible.has(id))
}

/**
 * Muda quando qualquer filtro muda. Montada a partir de todas as chaves de
 * DEFAULT_FILTERS para filtro novo não ficar de fora: foi assim que "Apenas
 * obras ativas" escapou e a seleção sobrevivia a pedidos escondidos.
 */
export function filtersKey(filters: PedidoCompraFilters) {
  return JSON.stringify((Object.keys(DEFAULT_FILTERS) as Array<keyof PedidoCompraFilters>).map((key) => filters[key]))
}

/** Muda com filtro, busca, aba, modo, página ou ordenação: a tela zera a seleção nessa hora. */
export function selectionScopeKey(
  filters: PedidoCompraFilters,
  scope: { viewMode: PedidoCompraView["viewMode"]; currentPage: number; sortBy: PedidoCompraSortBy; sortOrder: "asc" | "desc" }
) {
  return JSON.stringify([filtersKey(filters), scope.viewMode, scope.currentPage, scope.sortBy, scope.sortOrder])
}

// ─── Paginação ──────────────────────────────────────────────────────────────

/**
 * Páginas numeradas a mostrar: primeira, última e vizinhas da atual, com "…"
 * no lugar do resto. Com a base inteira carregada passam de 15 páginas, e a
 * fileira de botões não cabia mais.
 */
export function paginationWindow(currentPage: number, totalPages: number): Array<number | "…"> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1)

  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])
  if (currentPage <= 3) [2, 3, 4].forEach((page) => pages.add(page))
  if (currentPage >= totalPages - 2) [totalPages - 3, totalPages - 2, totalPages - 1].forEach((page) => pages.add(page))

  const sorted = [...pages].filter((page) => page >= 1 && page <= totalPages).sort((a, b) => a - b)
  const result: Array<number | "…"> = []
  sorted.forEach((page, index) => {
    const previous = sorted[index - 1]
    // Reticências no lugar de uma página só não economizam nada: mostra a página.
    if (previous != null && page - previous === 2) result.push(previous + 1)
    else if (previous != null && page - previous > 2) result.push("…")
    result.push(page)
  })
  return result
}

// ─── Estado guardado ────────────────────────────────────────────────────────

function parseObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback
}

function positiveIntOr<F>(value: unknown, fallback: F): number | F {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback
}

/**
 * Lê o que ficou guardado: o jeito de ver no localStorage e os filtros no
 * sessionStorage (PR #24). Valor estranho volta ao padrão em vez de virar
 * filtro fantasma.
 */
export function parseStoredState(viewRaw: string | null, filtersRaw: string | null): {
  view: PedidoCompraView
  filters: PedidoCompraFilters
} {
  const view = parseObject(viewRaw)
  const filters = parseObject(filtersRaw)

  return {
    view: {
      viewMode: oneOf(view.viewMode, ["list", "kanban"], DEFAULT_VIEW.viewMode),
      kanbanGroupBy: oneOf(view.kanbanGroupBy, ["category", "status"], DEFAULT_VIEW.kanbanGroupBy),
      showEmptyColumns: typeof view.showEmptyColumns === "boolean" ? view.showEmptyColumns : DEFAULT_VIEW.showEmptyColumns,
      sortBy: oneOf(view.sortBy, SORT_OPTIONS, DEFAULT_VIEW.sortBy),
      sortOrder: oneOf(view.sortOrder, ["asc", "desc"], DEFAULT_VIEW.sortOrder),
    },
    filters: {
      searchTerm: typeof filters.searchTerm === "string" ? filters.searchTerm : DEFAULT_FILTERS.searchTerm,
      selectedStatus: oneOf(filters.selectedStatus, STATUS_FILTER_OPTIONS, DEFAULT_FILTERS.selectedStatus),
      selectedCategory: oneOf(filters.selectedCategory, ["todas", ...PEDIDO_CATEGORIES], DEFAULT_FILTERS.selectedCategory),
      selectedSupplierId: positiveIntOr(filters.selectedSupplierId, DEFAULT_FILTERS.selectedSupplierId),
      selectedProjectId: positiveIntOr(filters.selectedProjectId, DEFAULT_FILTERS.selectedProjectId),
      onlyActiveObras:
        typeof filters.onlyActiveObras === "boolean" ? filters.onlyActiveObras : DEFAULT_FILTERS.onlyActiveObras,
    },
  }
}
