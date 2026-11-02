"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MoreVertical,
} from "lucide-react"
import { toast } from "sonner"

import { PedidoCompraSummaryModal } from "@/components/pedido-compra/PedidoCompraSummaryModal"
import { FinanceIntegrationDialog } from "@/components/pedido-compra/FinanceIntegrationDialog"
import { PageLayout } from "@/components/ui/pageLayout"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { PedidoCompraListFilters } from "./list/PedidoCompraListFilters"
import { PedidoCompraListHeader } from "./list/PedidoCompraListHeader"
import { PedidoCompraListPagination } from "./list/PedidoCompraListPagination"
import { PedidoCompraListTable } from "./list/PedidoCompraListTable"
import { PedidoCompraListToolbar } from "./list/PedidoCompraListToolbar"
import { PedidoCompraSelectionToolbar } from "./list/PedidoCompraSelectionToolbar"
import { PedidoCompraStatusTabs } from "./list/PedidoCompraStatusTabs"
import {
  DEFAULT_FILTERS,
  DEFAULT_VIEW,
  PEDIDO_CATEGORIES,
  buildFilterChips,
  countActiveFilters,
  countCollapsedFilters,
  filterPurchaseOrders,
  filtersKey,
  indexObrasFromOrders,
  keepVisibleSelection,
  mapListItemsToOrders,
  parseStoredState,
  removeFilter,
  resetFilters,
  selectionScopeKey,
  type FilterChipKey,
  type PedidoCompraFilters,
  type PedidoCompraSortBy,
  type PedidoCompraView,
} from "./list/pedido-compra-list-state"
import { listShellClass, listToolbarClass } from "./list/styles"

import { editableStatusList, statusConfig, statusList, type StatusSlug } from "@/lib/pedido-compra-theme"
import {
  deletePedidoCompraBulkRequest,
  deletePedidoCompraRequest,
  fetchPedidoCompraList,
  integratePedidoCompraBulkRequest,
  integratePedidoCompraRequest,
  reversePedidoCompraIntegrationBulkRequest,
  reversePedidoCompraIntegrationRequest,
  updatePedidoCompraStatusBulkRequest,
  updatePedidoCompraStatusRequest,
} from "@/lib/pedido-compra-client"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import {
  canIntegratePedido,
  canReversePedidoIntegration,
  getPedidoFinanceBadgeClass,
  getPedidoFinanceLabel,
  statusRequiresFinanceIntegration,
} from "@/lib/pedido-compra-finance"
import {
  formatMoney,
  fromSlugStatus,
  normalizeStatus as normalizeStatusUtil,
} from "@/lib/pedido-compra-utils"
import type {
  FornecedorOption,
  ObraSearchItem,
  PedidoCompraListItem,
  PedidoCompraSummaryInitialData,
  PedidoCompraFinanceIntegrationInput,
  PedidoStatus,
  PurchaseOrder,
  PurchaseOrderCategoryLabel,
  PurchaseOrderStatusSlug,
} from "@/types/pedido-compra"

type Props = {
  /** null quando o servidor não conseguiu ler a lista: a tela busca de novo no navegador. */
  initialPedidos: PedidoCompraListItem[] | null
  /** Quantos pedidos a base tem; maior que a lista quando alguma página não veio. */
  initialTotal: number
  initialFornecedores: FornecedorOption[]
}

type PendingStatusIntegration = {
  ids: string[]
  status: PedidoStatus
  source: "drop" | "bulk"
}

// O jeito de ver a lista fica salvo no navegador. Os filtros valem só enquanto
// a aba estiver aberta: guardados de um dia para o outro, escondiam pedidos sem
// ninguém perceber que havia filtro ligado.
const STORAGE_KEY = "pedido_compra_ui_state_v1"
const FILTERS_STORAGE_KEY = "pedido_compra_filtros_v1"
const categories = PEDIDO_CATEGORIES
const statuses = statusList

// O servidor não enxerga o storage: a tela nasce no padrão e aplica o que
// estava guardado logo depois de montar, antes de pintar. Ler o storage no
// render dava "Hydration failed" e a tela piscava.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect

function loadUIState() {
  try {
    return parseStoredState(localStorage.getItem(STORAGE_KEY), sessionStorage.getItem(FILTERS_STORAGE_KEY))
  } catch {
    return null
  }
}

function saveUIState(view: PedidoCompraView, filters: PedidoCompraFilters) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(view))
    sessionStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters))
  } catch {
    // Navegador sem armazenamento: a tela funciona, só não lembra do estado.
  }
}

function pluralPedidos(count: number) {
  return `${count.toLocaleString("pt-BR")} ${count === 1 ? "pedido" : "pedidos"}`
}

function getCategoryColor(category: string) {
  switch (category?.toLowerCase()) {
    case "telha":
    case "telhas":
      return "bg-red-100 text-red-800 border-red-200"
    case "madeira":
      return "bg-amber-100 text-amber-900 border-amber-200"
    case "andaime":
      return "bg-gray-200 text-gray-800 border-gray-300"
    case "materiais":
    case "material":
      return "bg-blue-100 text-blue-800 border-blue-200"
    default:
      return "bg-secondary text-secondary-foreground border-border"
  }
}

function formatSafeDate(dateValue: string | null | undefined) {
  if (!dateValue) return "-"
  return formatDateOnlyPtBr(dateValue)
}

function mapOrderToSummaryInitialData(order: PurchaseOrder): PedidoCompraSummaryInitialData {
  return {
    id: Number(order.id),
    obraId: order.obraId,
    obraTitulo: order.obraTitulo,
    descricao: order.description,
    categoria: order.category,
    status: fromSlugStatus(order.status as StatusSlug),
    fornecedorNome: order.supplier,
    valorOrcado: order.expectedValue,
    valorPedido: order.orderValue ?? order.expectedValue,
    valorRealizado: order.actualValue ?? null,
    dataEntrega: order.deliveryDate,
    integrado: order.integrated,
    integracaoFinanceiraStatus: order.financeiroIntegracaoStatus,
    financeiroContaPagarId: order.financeiroContaPagarId ?? null,
    financeiroContaPagarStatus: order.financeiroContaPagarStatus ?? null,
  }
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

function parseFornecedorOptions(body: unknown): FornecedorOption[] {
  const list = Array.isArray(body)
    ? body
    : typeof body === "object" && body !== null && Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : []

  return list
    .map((item) => {
      if (typeof item !== "object" || item === null) return null
      const record = item as Record<string, unknown>
      const id = Number(record.id)
      return Number.isFinite(id) && id > 0 ? { id, nome: String(record.nome ?? "") } : null
    })
    .filter((item): item is FornecedorOption => item !== null)
}

function parseObraSearchItems(body: unknown): ObraSearchItem[] {
  const list = typeof body === "object" && body !== null && Array.isArray((body as { data?: unknown }).data)
    ? (body as { data: unknown[] }).data
    : Array.isArray(body)
      ? body
      : []

  return list
    .map((item) => {
      if (typeof item !== "object" || item === null) return null
      const record = item as Record<string, unknown>
      const id = Number(record.id)
      if (!Number.isFinite(id) || id <= 0) return null
      return {
        id,
        titulo: record.titulo == null ? null : String(record.titulo),
        nomeReceptor: record.nomeReceptor == null ? null : String(record.nomeReceptor),
        telefoneReceptor: record.telefoneReceptor == null ? null : String(record.telefoneReceptor),
        enderecoEntrega: record.enderecoEntrega == null ? null : String(record.enderecoEntrega),
        linkMaps: record.linkMaps == null ? null : String(record.linkMaps),
      }
    })
    .filter((item): item is ObraSearchItem => item !== null)
}

export default function PedidoCompraPageClient({ initialPedidos, initialTotal, initialFornecedores }: Props) {
  const router = useRouter()

  const [filters, setFilters] = React.useState<PedidoCompraFilters>(DEFAULT_FILTERS)
  const { searchTerm, selectedStatus, selectedCategory, selectedSupplierId, selectedProjectId, onlyActiveObras } = filters
  const [currentPage, setCurrentPage] = React.useState(1)
  const [viewMode, setViewMode] = React.useState<PedidoCompraView["viewMode"]>(DEFAULT_VIEW.viewMode)
  const [kanbanGroupBy, setKanbanGroupBy] = React.useState<PedidoCompraView["kanbanGroupBy"]>(DEFAULT_VIEW.kanbanGroupBy)
  const [showEmptyColumns, setShowEmptyColumns] = React.useState(DEFAULT_VIEW.showEmptyColumns)
  const [sortBy, setSortBy] = React.useState<PedidoCompraSortBy>(DEFAULT_VIEW.sortBy)
  const [sortOrder, setSortOrder] = React.useState<"asc" | "desc">(DEFAULT_VIEW.sortOrder)
  const [storageReady, setStorageReady] = React.useState(false)
  const [fornecedores, setFornecedores] = React.useState<FornecedorOption[]>(initialFornecedores ?? [])
  const [orders, setOrders] = React.useState<PurchaseOrder[]>(() => mapListItemsToOrders(initialPedidos ?? []))
  const [serverTotal, setServerTotal] = React.useState(initialTotal)
  const [loadState, setLoadState] = React.useState<"ready" | "loading" | "error">(initialPedidos ? "ready" : "loading")
  const [fetchedObras, setFetchedObras] = React.useState<Record<number, ObraSearchItem>>({})
  const [draggedItem, setDraggedItem] = React.useState<PurchaseOrder | null>(null)
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null)
  const [selectedOrderInitialData, setSelectedOrderInitialData] = React.useState<PedidoCompraSummaryInitialData | null>(null)
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [bulkStatusDialogOpen, setBulkStatusDialogOpen] = React.useState(false)
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = React.useState(false)
  const [financeActionDialogOpen, setFinanceActionDialogOpen] = React.useState(false)
  const [bulkStatusDraft, setBulkStatusDraft] = React.useState<PedidoStatus>("RASCUNHO")
  const [bulkStatusSaving, setBulkStatusSaving] = React.useState(false)
  const [bulkDeleteSaving, setBulkDeleteSaving] = React.useState(false)
  const [financeActionSaving, setFinanceActionSaving] = React.useState(false)
  const [financeActionKind, setFinanceActionKind] = React.useState<"integrate" | "reverse">("integrate")
  const [financeActionTargetIds, setFinanceActionTargetIds] = React.useState<string[]>([])
  const [pendingStatusIntegration, setPendingStatusIntegration] = React.useState<PendingStatusIntegration | null>(null)
  const [obraOpen, setObraOpen] = React.useState(false)
  const [obraQuery, setObraQuery] = React.useState("")
  const [obraLoading, setObraLoading] = React.useState(false)
  const [obraOptions, setObraOptions] = React.useState<ObraSearchItem[]>([])
  const [obraSelected, setObraSelected] = React.useState<ObraSearchItem | null>(null)
  const [showAdvancedFilters, setShowAdvancedFilters] = React.useState(false)

  const itemsPerPage = 15
  const kanbanScrollRef = React.useRef<HTMLDivElement | null>(null)
  const panStateRef = React.useRef({ active: false, startX: 0, startLeft: 0 })
  const didPanRef = React.useRef(false)
  const didInitialLoad = React.useRef(false)
  const [isPanning, setIsPanning] = React.useState(false)
  const [canScrollLeft, setCanScrollLeft] = React.useState(false)
  const [canScrollRight, setCanScrollRight] = React.useState(false)

  const updateFilters = React.useCallback((patch: Partial<PedidoCompraFilters>) => {
    setFilters((current) => ({ ...current, ...patch }))
  }, [])
  const setSearchTerm = React.useCallback((value: string) => updateFilters({ searchTerm: value }), [updateFilters])
  const setSelectedStatus = React.useCallback((value: PurchaseOrderStatusSlug) => updateFilters({ selectedStatus: value }), [updateFilters])
  const setSelectedCategory = React.useCallback(
    (value: PurchaseOrderCategoryLabel | "todas") => updateFilters({ selectedCategory: value }),
    [updateFilters]
  )
  const setSelectedSupplierId = React.useCallback((value: number | "all") => updateFilters({ selectedSupplierId: value }), [updateFilters])
  const setOnlyActiveObras = React.useCallback((value: boolean) => updateFilters({ onlyActiveObras: value }), [updateFilters])

  useIsomorphicLayoutEffect(() => {
    const stored = loadUIState()
    if (stored) {
      setViewMode(stored.view.viewMode)
      setKanbanGroupBy(stored.view.kanbanGroupBy)
      setShowEmptyColumns(stored.view.showEmptyColumns)
      setSortBy(stored.view.sortBy)
      setSortOrder(stored.view.sortOrder)
      setFilters(stored.filters)
      // Obra filtrada abre o painel, para o filtro ficar à vista.
      if (stored.filters.selectedProjectId != null) setShowAdvancedFilters(true)
    }
    setStorageReady(true)
  }, [])

  React.useEffect(() => {
    // Só grava depois de ler: senão o padrão do primeiro render apagava o que estava guardado.
    if (!storageReady) return
    saveUIState({ viewMode, kanbanGroupBy, showEmptyColumns, sortBy, sortOrder }, filters)
  }, [filters, kanbanGroupBy, showEmptyColumns, sortBy, sortOrder, storageReady, viewMode])

  React.useEffect(() => {
    if ((initialFornecedores ?? []).length > 0) return

    const loadFornecedores = async () => {
      try {
        const response = await fetch("/api/fornecedores", { cache: "no-store" })
        const body = await response.json().catch(() => null)
        if (!response.ok) throw new Error(body?.error || body?.message || "Falha ao listar fornecedores")
        setFornecedores(parseFornecedorOptions(body))
      } catch {}
    }

    void loadFornecedores()
  }, [initialFornecedores])

  React.useEffect(() => {
    if (!obraOpen) return
    const query = obraQuery.trim()
    if (!query) {
      setObraOptions([])
      return
    }

    let canceled = false
    const timeoutId = window.setTimeout(async () => {
      setObraLoading(true)
      try {
        const response = await fetch(`/api/obras/pesquisar?q=${encodeURIComponent(query)}`, { cache: "no-store" })
        const body = await response.json().catch(() => null)
        if (!response.ok) throw new Error(body?.error || body?.message || "Falha ao pesquisar obras")
        const mapped = parseObraSearchItems(body)
        if (!canceled) setObraOptions(mapped)
      } catch {
        if (!canceled) setObraOptions([])
      } finally {
        if (!canceled) setObraLoading(false)
      }
    }, 400)

    return () => {
      canceled = true
      clearTimeout(timeoutId)
    }
  }, [obraOpen, obraQuery])

  // Título e cidade da obra já vêm na lista; só obra sem pedido carregado é buscada à parte.
  const obrasById = React.useMemo(() => ({ ...indexObrasFromOrders(orders), ...fetchedObras }), [fetchedObras, orders])

  React.useEffect(() => {
    if (!selectedProjectId) {
      setObraSelected(null)
      return
    }

    const cached = obrasById[selectedProjectId]
    if (cached) {
      setObraSelected(cached)
      return
    }

    let canceled = false
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/obras/pesquisar?q=${encodeURIComponent(String(selectedProjectId))}`, {
          cache: "no-store",
        })
        const body = await response.json().catch(() => null)
        const [first] = parseObraSearchItems(body)
        if (!first || canceled) return
        setFetchedObras((current) => ({ ...current, [first.id]: first }))
        setObraSelected(first)
      } catch {}
    }, 0)

    return () => {
      canceled = true
      clearTimeout(timeoutId)
    }
  }, [obrasById, selectedProjectId])

  const hasActiveFilters = countActiveFilters(filters) > 0

  const clearFilters = React.useCallback(() => {
    setFilters((current) => resetFilters(current))
    setObraSelected(null)
    setObraQuery("")
    setShowAdvancedFilters(false)
  }, [])

  const { visible: filteredOrders, statusCounts, hiddenByActiveObras } = React.useMemo(
    () => filterPurchaseOrders(orders, filters),
    [filters, orders]
  )

  const sortedOrders = React.useMemo(() => {
    const next = [...filteredOrders]
    next.sort((a, b) => {
      let comparison = 0
      if (sortBy === "date") comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      if (sortBy === "number") comparison = Number(a.id) - Number(b.id)
      if (sortBy === "description") comparison = a.description.localeCompare(b.description, "pt-BR")
      if (sortBy === "category") comparison = a.category.localeCompare(b.category, "pt-BR")
      if (sortBy === "value") comparison = a.expectedValue - b.expectedValue
      if (sortBy === "delivery") comparison = (a.deliveryDate ?? "9999-12-31").localeCompare(b.deliveryDate ?? "9999-12-31")
      if (sortBy === "status") {
        const order = ["todos", "rascunho", "aprovado", "em-compra", "aguardando-pagamento", "aguardando-entrega", "entregue"]
        comparison = order.indexOf(a.status) - order.indexOf(b.status)
      }
      if (sortBy === "integration") comparison = a.financeiroIntegracaoStatus.localeCompare(b.financeiroIntegracaoStatus, "pt-BR")
      return sortOrder === "asc" ? comparison : -comparison
    })
    return next
  }, [filteredOrders, sortBy, sortOrder])

  const totalPages = Math.max(1, Math.ceil(sortedOrders.length / itemsPerPage))
  const startIndex = (currentPage - 1) * itemsPerPage
  const paginatedOrders = sortedOrders.slice(startIndex, startIndex + itemsPerPage)
  const paginatedOrderIds = React.useMemo(() => paginatedOrders.map((order) => order.id), [paginatedOrders])
  // As ações em lote usam só o que está na tela: pedido escondido nunca entra.
  const visibleSelectedIds = React.useMemo(
    () => keepVisibleSelection(selectedIds, paginatedOrderIds),
    [paginatedOrderIds, selectedIds]
  )
  const selectedCount = visibleSelectedIds.length
  const allVisibleSelected = paginatedOrderIds.length > 0 && selectedCount === paginatedOrderIds.length
  const visibleSelectionState: boolean | "indeterminate" = allVisibleSelected ? true : selectedCount > 0 ? "indeterminate" : false
  const selectedOrders = React.useMemo(
    () => paginatedOrders.filter((order) => visibleSelectedIds.includes(order.id)),
    [paginatedOrders, visibleSelectedIds]
  )
  const selectedOrder = React.useMemo(() => orders.find((order) => order.id === selectedOrderId) ?? null, [orders, selectedOrderId])
  const financeDialogTargetIds = pendingStatusIntegration?.ids ?? financeActionTargetIds
  const financeDialogOrders = React.useMemo(
    () => orders.filter((order) => financeDialogTargetIds.includes(order.id)),
    [financeDialogTargetIds, orders]
  )
  const financeDefaultSupplierId = React.useMemo(() => {
    const supplierIds = Array.from(new Set(financeDialogOrders.map((order) => order.supplierId).filter((id): id is number => id != null)))
    return supplierIds.length === 1 ? supplierIds[0] : null
  }, [financeDialogOrders])
  const financeDefaultDueDate = financeDialogOrders.length === 1 ? financeDialogOrders[0]?.deliveryDate : null

  // As chaves saem do objeto inteiro de filtros: filtro novo não fica de fora
  // (foi assim que "Apenas obras ativas" deixava a seleção valendo para pedido escondido).
  const filtersScope = filtersKey(filters)
  const selectionScope = selectionScopeKey(filters, { viewMode, currentPage, sortBy, sortOrder })

  React.useEffect(() => {
    setCurrentPage(1)
  }, [filtersScope])

  React.useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  React.useEffect(() => {
    setSelectedIds([])
  }, [selectionScope])

  const ordersByCategory = React.useMemo(
    () =>
      categories.reduce((acc, category) => {
        acc[category] = sortedOrders.filter((order) => order.category === category)
        return acc
      }, {} as Record<PurchaseOrderCategoryLabel, PurchaseOrder[]>),
    [sortedOrders]
  )

  const ordersByStatus = React.useMemo(
    () =>
      statuses.reduce((acc, status) => {
        acc[status] = sortedOrders.filter((order) => order.status === status)
        return acc
      }, {} as Record<Exclude<PurchaseOrderStatusSlug, "todos">, PurchaseOrder[]>),
    [sortedOrders]
  )

  const getDisplayGroups = React.useCallback(() => {
    if (kanbanGroupBy === "category") {
      const list = showEmptyColumns ? categories : categories.filter((category) => ordersByCategory[category].length > 0)
      return list.map((category) => ({ key: category, label: category, orders: ordersByCategory[category] }))
    }

    const list = showEmptyColumns ? statuses : statuses.filter((status) => ordersByStatus[status].length > 0)
    return list.map((status) => ({ key: status, label: statusConfig[status].label, orders: ordersByStatus[status] }))
  }, [kanbanGroupBy, ordersByCategory, ordersByStatus, showEmptyColumns])

  const activeFilterChips = React.useMemo(
    () => buildFilterChips(filters, { fornecedores, obraTitulo: obraSelected?.titulo }),
    [filters, fornecedores, obraSelected]
  )

  const removeFilterChip = React.useCallback((key: FilterChipKey) => {
    setFilters((current) => removeFilter(current, key))
    if (key === "project") {
      setObraSelected(null)
      setObraQuery("")
    }
  }, [])

  const handleSortChange = React.useCallback((column: PedidoCompraSortBy) => {
    setSortBy((current) => {
      if (current === column) {
        setSortOrder((direction) => direction === "asc" ? "desc" : "asc")
        return current
      }

      setSortOrder(["date", "value", "delivery"].includes(column) ? "desc" : "asc")
      return column
    })
  }, [])

  const handleRecarregar = React.useCallback(async () => {
    try {
      const lista = await fetchPedidoCompraList()
      setOrders(mapListItemsToOrders(lista.items))
      setServerTotal(lista.total)
      setLoadState("ready")
    } catch (error) {
      // Sem lista nenhuma, o erro vira o estado da tela; com lista, só avisa e mantém o que havia.
      setLoadState((current) => (current === "ready" ? current : "error"))
      toast.error(getErrorMessage(error, "Falha ao carregar pedidos"))
    }
  }, [])

  const retryInitialLoad = React.useCallback(() => {
    setLoadState("loading")
    void handleRecarregar()
  }, [handleRecarregar])

  React.useEffect(() => {
    if (didInitialLoad.current) return
    didInitialLoad.current = true
    if (initialPedidos == null) void handleRecarregar()
  }, [handleRecarregar, initialPedidos])

  const handleDrop = async (event: React.DragEvent, targetGroup: string) => {
    event.preventDefault()
    if (!draggedItem || kanbanGroupBy !== "status") {
      setDraggedItem(null)
      return
    }

    const nextStatus = targetGroup as Exclude<PurchaseOrderStatusSlug, "todos">
    if (draggedItem.status === nextStatus) {
      setDraggedItem(null)
      return
    }

    const nextPedidoStatus = fromSlugStatus(nextStatus)
    if (statusRequiresFinanceIntegration(nextPedidoStatus) && !draggedItem.integrated) {
      setPendingStatusIntegration({ ids: [draggedItem.id], status: nextPedidoStatus, source: "drop" })
      setDraggedItem(null)
      return
    }

    const previous = orders
    setOrders(previous.map((order) => (order.id === draggedItem.id ? { ...order, status: nextStatus } : order)))
    setDraggedItem(null)

    try {
      await updatePedidoCompraStatusRequest(draggedItem.id, nextPedidoStatus)
      toast.success("Status atualizado")
      await handleRecarregar()
    } catch (error) {
      setOrders(previous)
      toast.error(getErrorMessage(error, "Falha ao atualizar status"))
    }
  }

  const toggleOrderSelection = React.useCallback((orderId: string, checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) return current.includes(orderId) ? current : [...current, orderId]
      return current.filter((id) => id !== orderId)
    })
  }, [])

  const toggleVisibleSelection = React.useCallback((checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) return Array.from(new Set([...current, ...paginatedOrderIds]))
      return current.filter((id) => !paginatedOrderIds.includes(id))
    })
  }, [paginatedOrderIds])

  const handleOrderClick = React.useCallback((order: PurchaseOrder) => {
    setOrders((current) => current.map((item) => (item.id === order.id ? { ...item, viewed: true } : item)))
    setSelectedOrderId(order.id)
    setSelectedOrderInitialData(mapOrderToSummaryInitialData(order))
  }, [])

  const handleExcluir = React.useCallback(async (order: PurchaseOrder) => {
    if (order.integrated) {
      toast.error("Estorne a integração financeira antes de excluir o pedido.")
      return
    }
    const confirmed = window.confirm(`Excluir o pedido ${order.number}? Esta acao nao pode ser desfeita.`)
    if (!confirmed) return
    try {
      await deletePedidoCompraRequest(order.id)
      toast.success("Pedido excluido")
      if (selectedOrderId === order.id) {
        setSelectedOrderId(null)
        setSelectedOrderInitialData(null)
      }
      await handleRecarregar()
    } catch (error) {
      toast.error(getErrorMessage(error, "Falha ao excluir pedido"))
    }
  }, [handleRecarregar, selectedOrderId])

  const openFinanceActionDialog = React.useCallback((kind: "integrate" | "reverse", ids: Array<string | number>) => {
    const normalized = Array.from(new Set(ids.map((id) => String(id)).filter(Boolean)))
    if (normalized.length === 0) return
    setFinanceActionKind(kind)
    setFinanceActionTargetIds(normalized)
    setPendingStatusIntegration(null)
    setFinanceActionDialogOpen(true)
  }, [])

  const handleFinanceActionApply = React.useCallback(async (input?: PedidoCompraFinanceIntegrationInput) => {
    if (financeActionTargetIds.length === 0) return
    if (financeActionKind === "integrate" && !input) return

    setFinanceActionSaving(true)
    try {
      const isBulk = financeActionTargetIds.length > 1
      const response =
        financeActionKind === "integrate"
          ? isBulk
            ? await integratePedidoCompraBulkRequest(financeActionTargetIds, input!)
            : await integratePedidoCompraRequest(financeActionTargetIds[0], input!)
          : isBulk
            ? await reversePedidoCompraIntegrationBulkRequest(financeActionTargetIds)
            : await reversePedidoCompraIntegrationRequest(financeActionTargetIds[0])

      if (isBulk) {
        const processed = Array.isArray(response?.processed) ? response.processed.length : 0
        const failed = Array.isArray(response?.failed) ? response.failed : []
        if (processed > 0) {
          toast.success(
            financeActionKind === "integrate"
              ? `${processed} pedido(s) integrado(s) ao financeiro.`
              : `${processed} integração(ões) financeira(s) estornada(s).`
          )
        }
        if (failed.length > 0) {
          toast.error(failed.map((item: { pedidoId: number; message: string }) => `#${item.pedidoId}: ${item.message}`).slice(0, 3).join(" | "))
        }
      } else {
        toast.success(response?.message ?? (financeActionKind === "integrate" ? "Pedido integrado ao financeiro." : "Integração financeira estornada."))
      }

      setFinanceActionDialogOpen(false)
      setFinanceActionTargetIds([])
      setSelectedIds([])
      await handleRecarregar()
    } catch (error) {
      toast.error(getErrorMessage(error, financeActionKind === "integrate" ? "Falha ao integrar pedido ao financeiro" : "Falha ao estornar integração financeira"))
    } finally {
      setFinanceActionSaving(false)
    }
  }, [financeActionKind, financeActionTargetIds, handleRecarregar])

  const handleStatusIntegrationApply = React.useCallback(async (input: PedidoCompraFinanceIntegrationInput) => {
    if (!pendingStatusIntegration) return

    setFinanceActionSaving(true)
    try {
      if (pendingStatusIntegration.source === "bulk") {
        await updatePedidoCompraStatusBulkRequest(pendingStatusIntegration.ids, pendingStatusIntegration.status, input)
        setBulkStatusDialogOpen(false)
        setSelectedIds([])
        toast.success("Status dos pedidos atualizado e integração financeira criada")
      } else {
        await updatePedidoCompraStatusRequest(pendingStatusIntegration.ids[0], pendingStatusIntegration.status, input)
        toast.success("Status atualizado e integração financeira criada")
      }
      setPendingStatusIntegration(null)
      await handleRecarregar()
    } catch (error) {
      toast.error(getErrorMessage(error, "Falha ao atualizar status e integrar ao financeiro"))
    } finally {
      setFinanceActionSaving(false)
    }
  }, [handleRecarregar, pendingStatusIntegration])

  const handleBulkStatusApply = React.useCallback(async () => {
    if (visibleSelectedIds.length === 0) return
    const hasNotIntegrated = orders.some((order) => visibleSelectedIds.includes(order.id) && !order.integrated)
    if (statusRequiresFinanceIntegration(bulkStatusDraft) && hasNotIntegrated) {
      setPendingStatusIntegration({ ids: visibleSelectedIds, status: bulkStatusDraft, source: "bulk" })
      setBulkStatusDialogOpen(false)
      return
    }
    setBulkStatusSaving(true)
    try {
      await updatePedidoCompraStatusBulkRequest(visibleSelectedIds, bulkStatusDraft)
      toast.success("Status dos pedidos atualizado")
      setBulkStatusDialogOpen(false)
      setSelectedIds([])
      await handleRecarregar()
    } catch (error) {
      toast.error(getErrorMessage(error, "Falha ao atualizar os pedidos"))
    } finally {
      setBulkStatusSaving(false)
    }
  }, [bulkStatusDraft, handleRecarregar, orders, visibleSelectedIds])

  const handleBulkDelete = React.useCallback(async () => {
    if (visibleSelectedIds.length === 0) return
    setBulkDeleteSaving(true)
    try {
      await deletePedidoCompraBulkRequest(visibleSelectedIds)
      toast.success("Pedidos excluídos")
      setBulkDeleteDialogOpen(false)
      setSelectedIds([])
      await handleRecarregar()
    } catch (error) {
      toast.error(getErrorMessage(error, "Falha ao excluir os pedidos"))
    } finally {
      setBulkDeleteSaving(false)
    }
  }, [handleRecarregar, visibleSelectedIds])

  const handleBulkExport = React.useCallback(() => {
    if (visibleSelectedIds.length === 0) return
    const query = new URLSearchParams({ ids: visibleSelectedIds.join(",") })
    window.open(`/pedido_compra/exportar?${query.toString()}`, "_blank", "noopener,noreferrer")
  }, [visibleSelectedIds])

  const selectObraFilter = React.useCallback((obra: ObraSearchItem) => {
    setObraSelected(obra)
    updateFilters({ selectedProjectId: obra.id })
    setObraOpen(false)
    setShowAdvancedFilters(true)
  }, [updateFilters])

  const updateKanbanScrollButtons = React.useCallback(() => {
    const element = kanbanScrollRef.current
    if (!element) {
      setCanScrollLeft(false)
      setCanScrollRight(false)
      return
    }
    setCanScrollLeft(element.scrollLeft > 2)
    setCanScrollRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 2)
  }, [])

  React.useEffect(() => {
    updateKanbanScrollButtons()
  }, [getDisplayGroups, showEmptyColumns, sortedOrders.length, updateKanbanScrollButtons, viewMode])

  React.useEffect(() => {
    const element = kanbanScrollRef.current
    if (!element) return
    const onScroll = () => updateKanbanScrollButtons()
    const onResize = () => updateKanbanScrollButtons()
    element.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onResize)
    return () => {
      element.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onResize)
    }
  }, [updateKanbanScrollButtons])

  const scrollKanbanBy = (direction: "left" | "right") => {
    kanbanScrollRef.current?.scrollBy({ left: direction === "left" ? -360 : 360, behavior: "smooth" })
  }

  const onKanbanPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement | null
    if (kanbanGroupBy === "status" && target?.closest?.('[draggable="true"]')) return
    if (target?.closest?.('button, a, [role="menuitem"], [role="menu"], [data-radix-collection-item], [data-radix-popper-content-wrapper]')) return
    const element = kanbanScrollRef.current
    if (!element) return
    didPanRef.current = false
    panStateRef.current = { active: true, startX: event.clientX, startLeft: element.scrollLeft }
    setIsPanning(true)
    element.setPointerCapture(event.pointerId)
  }

  const onKanbanPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const element = kanbanScrollRef.current
    if (!element || !panStateRef.current.active) return
    const deltaX = event.clientX - panStateRef.current.startX
    if (Math.abs(deltaX) > 6) didPanRef.current = true
    element.scrollLeft = panStateRef.current.startLeft - deltaX
    event.preventDefault()
  }

  const endPan = (pointerId?: number) => {
    const element = kanbanScrollRef.current
    if (element && pointerId != null) {
      try {
        element.releasePointerCapture(pointerId)
      } catch {}
    }
    panStateRef.current.active = false
    setIsPanning(false)
  }

  const hasVisibleOrders = viewMode === "list" ? paginatedOrders.length > 0 : sortedOrders.length > 0
  const isListIncomplete = loadState === "ready" && orders.length < serverTotal
  const showHiddenObras = () => setOnlyActiveObras(false)
  const emptyMessage =
    hiddenByActiveObras > 0
      ? hasActiveFilters
        ? "Nenhum pedido de obra ativa com os filtros atuais."
        : "Nenhum pedido de obra ativa."
      : hasActiveFilters
        ? "Nenhum pedido com os filtros atuais"
        : "Nenhum pedido encontrado"

  return (
    // bg-background é o token --surface-page (#F7F4EE) do guia. Não use o
    // .bg-bege-pagina: src/styles/cores.css ainda o pinta de #ECECEC.
    <PageLayout title="Pedidos de Compra" links={[{ label: "Home", href: "/" }]} pageBackground="bg-background">
      {/* No celular o PageLayout já dá 24px de respiro; somar mais 8px aqui tirava largura dos botões. */}
      <div className="min-h-screen bg-transparent pb-4 md:px-4 md:pb-6 md:pt-3">
        <div className="mx-auto max-w-7xl space-y-3 md:space-y-4">
          <PedidoCompraListHeader
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onCreatePedido={() => router.push("/pedido_compra/cadastrar")}
          />

          <PedidoCompraListFilters
            searchTerm={searchTerm}
            onSearchTermChange={setSearchTerm}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            selectedSupplierId={selectedSupplierId}
            onSupplierChange={setSelectedSupplierId}
            fornecedores={fornecedores}
            obraSelected={obraSelected}
            obraOpen={obraOpen}
            onObraOpenChange={setObraOpen}
            obraQuery={obraQuery}
            onObraQueryChange={setObraQuery}
            obraLoading={obraLoading}
            obraOptions={obraOptions}
            onSelectObra={selectObraFilter}
            onClearObra={() => {
              updateFilters({ selectedProjectId: null })
              setObraSelected(null)
              setObraOpen(false)
            }}
            onlyActiveObras={onlyActiveObras}
            onOnlyActiveObrasChange={setOnlyActiveObras}
            hiddenByActiveObras={hiddenByActiveObras}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            collapsedFilterCount={{
              desktop: countCollapsedFilters(filters, "desktop"),
              mobile: countCollapsedFilters(filters, "mobile"),
            }}
            showAdvancedFilters={showAdvancedFilters}
            onShowAdvancedFiltersChange={setShowAdvancedFilters}
            categories={categories}
          />

          {viewMode === "list" ? (
            <PedidoCompraStatusTabs value={selectedStatus} onValueChange={setSelectedStatus} counts={statusCounts} />
          ) : (
            <div className={`${listToolbarClass} flex flex-wrap items-center gap-x-6 gap-y-3`}>
              <div className="flex items-center gap-3">
                <span id="kanban-agrupar-rotulo" className="text-sm font-medium text-[#2c201b]">Agrupar por</span>
                <Select value={kanbanGroupBy} onValueChange={(value) => setKanbanGroupBy(value as "category" | "status")}>
                  <SelectTrigger
                    id="kanban-agrupar"
                    aria-labelledby="kanban-agrupar-rotulo kanban-agrupar"
                    className="h-9 w-40 rounded-lg border-[#d9d3c8] bg-white text-[#2c201b]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="status">Status</SelectItem>
                    <SelectItem value="category">Categoria</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Chave com rótulo: o botão antigo mostrava o estado ("Exibir") no lugar da ação. */}
              <div className="flex items-center gap-2">
                <Switch id="kanban-colunas-vazias" checked={showEmptyColumns} onCheckedChange={setShowEmptyColumns} />
                <Label htmlFor="kanban-colunas-vazias" className="text-sm font-medium text-[#2c201b]">
                  Mostrar colunas vazias
                </Label>
              </div>
            </div>
          )}

          {isListIncomplete ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <span>
                Mostrando {orders.length.toLocaleString("pt-BR")} de {pluralPedidos(serverTotal)}: o restante não
                carregou, e contagens e busca valem só para estes.
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleRecarregar()} className="bg-white">
                Tentar de novo
              </Button>
            </div>
          ) : null}

          {viewMode === "list" && selectedCount > 0 ? (
            <PedidoCompraSelectionToolbar
              selectedCount={selectedCount}
              visibleSelectionState={visibleSelectionState}
              onToggleVisibleSelection={toggleVisibleSelection}
              onClearSelection={() => setSelectedIds([])}
              onOpenBulkStatus={() => setBulkStatusDialogOpen(true)}
              onOpenBulkIntegrate={() => openFinanceActionDialog("integrate", visibleSelectedIds)}
              onOpenBulkReverse={() => openFinanceActionDialog("reverse", visibleSelectedIds)}
              onExport={handleBulkExport}
              onOpenBulkDelete={() => setBulkDeleteDialogOpen(true)}
            />
          ) : (
            // Nos dois modos: no kanban as abas de status somem, e é aqui que o filtro aparece.
            <PedidoCompraListToolbar
              resultCount={sortedOrders.length}
              activeFilterChips={activeFilterChips}
              onRemoveFilterChip={removeFilterChip}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              sortOrder={sortOrder}
              onToggleSortOrder={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            />
          )}

          {loadState !== "ready" && orders.length === 0 ? (
            <div role="status" className={`${listShellClass} px-6 py-12 text-center text-muted-foreground`}>
              {loadState === "loading" ? (
                <p>Carregando pedidos…</p>
              ) : (
                <>
                  <p>Não foi possível carregar os pedidos.</p>
                  <Button type="button" variant="outline" onClick={retryInitialLoad} className="mt-4">
                    Tentar de novo
                  </Button>
                </>
              )}
            </div>
          ) : hasVisibleOrders ? (
            viewMode === "list" ? (
              <PedidoCompraListTable
                orders={paginatedOrders}
                selectedIds={visibleSelectedIds}
                visibleSelectionState={visibleSelectionState}
                onToggleVisibleSelection={toggleVisibleSelection}
                onToggleOrderSelection={toggleOrderSelection}
                onOrderClick={handleOrderClick}
                onViewOrder={(order) => router.push(`/pedido_compra/ver/${order.id}`)}
                onOpenFinanceAction={openFinanceActionDialog}
                onDeleteOrder={handleExcluir}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={handleSortChange}
              />
            ) : (
              <div className="space-y-6">
                <div className="relative">
                  {canScrollLeft ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => scrollKanbanBy("left")}
                      className="absolute left-2 top-[calc(50%-18px)] z-10 h-9 w-9 rounded-lg p-0 shadow-sm"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" /><span className="sr-only">Rolar colunas para a esquerda</span>
                    </Button>
                  ) : null}

                  {canScrollRight ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => scrollKanbanBy("right")}
                      className="absolute right-2 top-[calc(50%-18px)] z-10 h-9 w-9 rounded-lg p-0 shadow-sm"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden="true" /><span className="sr-only">Rolar colunas para a direita</span>
                    </Button>
                  ) : null}

                  <div
                    ref={kanbanScrollRef}
                    className={`flex select-none gap-4 overflow-x-auto px-10 pb-3 ${isPanning ? "cursor-grabbing" : "cursor-grab"}`}
                    onPointerDown={onKanbanPointerDown}
                    onPointerMove={onKanbanPointerMove}
                    onPointerUp={(event) => endPan(event.pointerId)}
                    onPointerCancel={(event) => endPan(event.pointerId)}
                    onPointerLeave={() => {
                      if (panStateRef.current.active) endPan()
                    }}
                  >
                    {getDisplayGroups().map((group) => (
                      <div
                        key={group.key}
                        className="w-80 flex-shrink-0 rounded-2xl border border-[#e8e1d6] bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
                        onDragOver={(event) => {
                          event.preventDefault()
                          event.dataTransfer.dropEffect = "move"
                        }}
                        onDrop={(event) => void handleDrop(event, group.key)}
                      >
                        <div className="mb-4 flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-[#2c201b]">{group.label}</h3>
                          <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[11px]">
                            {group.orders.length}
                          </Badge>
                        </div>

                        <div className="max-h-[calc(100vh-320px)] space-y-3 overflow-y-auto pr-1">
                          {group.orders.map((order) => {
                            return (
                              <div
                                key={order.id}
                                draggable={kanbanGroupBy === "status"}
                                onDragStart={(event) => {
                                  setDraggedItem(order)
                                  event.dataTransfer.effectAllowed = "move"
                                }}
                                className={`space-y-3 rounded-[20px] border border-[#eadfca] bg-white p-4 transition-shadow hover:shadow-md ${
                                  kanbanGroupBy === "status" ? "cursor-move" : "cursor-pointer"
                                }`}
                                onClick={() => {
                                  if (didPanRef.current) {
                                    didPanRef.current = false
                                    return
                                  }
                                  handleOrderClick(order)
                                }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="font-mono text-xs font-semibold text-[#2c201b]">#{order.number}</div>
                                    <div className="truncate text-xs text-muted-foreground">{order.supplier}</div>
                                  </div>

                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild onClick={(event) => event.stopPropagation()}>
                                      <Button variant="ghost" size="sm" className="h-7 w-7 rounded-full p-0">
                                        <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">Ações do pedido</span>
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem asChild>
                                        <Link href={`/pedido_compra/ver/${order.id}`} target="_blank" rel="noopener noreferrer">
                                          Visualizar pedido
                                        </Link>
                                      </DropdownMenuItem>
                                      <DropdownMenuItem asChild>
                                        <Link href={`/obras/${order.obraId}`} target="_blank" rel="noopener noreferrer">
                                          Visualizar obra
                                        </Link>
                                      </DropdownMenuItem>
                                      {!order.integrated ? (
                                        <DropdownMenuItem asChild>
                                          <Link href={`/pedido_compra/edit/${order.id}`}>Editar pedido</Link>
                                        </DropdownMenuItem>
                                      ) : null}
                                      {canIntegratePedido(order.financeiroIntegracaoStatus) ? (
                                        <DropdownMenuItem onClick={() => openFinanceActionDialog("integrate", [order.id])}>
                                          Integrar financeiro
                                        </DropdownMenuItem>
                                      ) : null}
                                      {canReversePedidoIntegration(order.financeiroIntegracaoStatus) ? (
                                        <DropdownMenuItem onClick={() => openFinanceActionDialog("reverse", [order.id])}>
                                          Estornar integração financeira
                                        </DropdownMenuItem>
                                      ) : null}
                                      {!order.integrated ? (
                                        <DropdownMenuItem className="text-red-600" onClick={() => handleExcluir(order)}>
                                          Excluir pedido
                                        </DropdownMenuItem>
                                      ) : null}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>

                                {(order.obraTitulo || order.obraCidade) ? (
                                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                    {order.obraTitulo ? (
                                      <Link
                                        href={`/obras/${order.obraId}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-1 truncate hover:text-[#2c201b] hover:underline"
                                        onClick={(event) => event.stopPropagation()}
                                      >
                                        <Building2 className="h-3 w-3 flex-shrink-0" />
                                        {order.obraTitulo}
                                      </Link>
                                    ) : null}
                                    {order.obraCidade ? (
                                      <span className="flex items-center gap-1 truncate">
                                        <MapPin className="h-3 w-3 flex-shrink-0" />
                                        {order.obraCidade}
                                      </span>
                                    ) : null}
                                  </div>
                                ) : null}

                                <p className="line-clamp-2 text-sm text-[#2c201b]">{order.description}</p>

                                <div className="flex flex-wrap items-center gap-2">
                                  {kanbanGroupBy === "status" ? (
                                    <Badge variant="outline" className={`text-xs ${getCategoryColor(order.category)}`}>
                                      {order.category}
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className={`text-xs ${statusConfig[order.status as StatusSlug]?.badgeClass}`}>
                                      {statusConfig[order.status as StatusSlug]?.label}
                                    </Badge>
                                  )}
                                </div>

                                <div className="space-y-2 text-xs">
                                  <div className="flex justify-between">
                                    <span className="text-muted-foreground">Valor do pedido:</span>
                                    <span className="font-medium text-[#2c201b]">{formatMoney(order.expectedValue)}</span>
                                  </div>
                                </div>

                                {order.deliveryDate ? (
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <Calendar className="h-3 w-3" />
                                    {formatSafeDate(order.deliveryDate)}
                                  </div>
                                ) : null}

                                <Badge variant="outline" className={`w-full justify-center rounded-full text-xs ${getPedidoFinanceBadgeClass(order.financeiroIntegracaoStatus)}`}>
                                  {getPedidoFinanceLabel(order.financeiroIntegracaoStatus)}
                                </Badge>
                              </div>
                            )
                          })}

                          {group.orders.length === 0 ? (
                            <div className="py-8 text-center text-sm text-muted-foreground">
                              {kanbanGroupBy === "status" && selectedStatus !== "todos" && group.key !== selectedStatus
                                ? "Fora do filtro de status"
                                : "Nenhum pedido"}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          ) : (
            <div role="status" className={`${listShellClass} px-6 py-12 text-center text-muted-foreground`}>
              <p>{emptyMessage}</p>
              {hiddenByActiveObras > 0 || hasActiveFilters ? (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {hiddenByActiveObras > 0 ? (
                    <Button type="button" variant="outline" onClick={showHiddenObras}>
                      Mostrar {pluralPedidos(hiddenByActiveObras)} de {hiddenByActiveObras === 1 ? "obra finalizada" : "obras finalizadas"}
                    </Button>
                  ) : null}
                  {hasActiveFilters ? (
                    <Button type="button" variant="outline" onClick={clearFilters}>
                      Limpar filtros
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {viewMode === "list" && totalPages > 1 ? (
            <PedidoCompraListPagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={sortedOrders.length}
              startIndex={startIndex + 1}
              endIndex={Math.min(startIndex + itemsPerPage, sortedOrders.length)}
              onPageChange={setCurrentPage}
            />
          ) : null}

          <PedidoCompraSummaryModal
            open={Boolean(selectedOrderId)}
            pedidoId={selectedOrderId ? Number(selectedOrderId) : null}
            obraId={selectedOrder?.obraId ?? selectedOrderInitialData?.obraId ?? null}
            initialData={selectedOrder ? mapOrderToSummaryInitialData(selectedOrder) : selectedOrderInitialData}
            onOpenChange={(open) => {
              if (!open) {
                setSelectedOrderId(null)
                setSelectedOrderInitialData(null)
              }
            }}
            onEdit={(pedidoId) => router.push(`/pedido_compra/edit/${pedidoId}`)}
            onMutationComplete={handleRecarregar}
          />

          <Dialog
            open={financeActionDialogOpen && financeActionKind === "reverse"}
            onOpenChange={(open) => {
              setFinanceActionDialogOpen(open)
              if (!open && !financeActionSaving) setFinanceActionTargetIds([])
            }}
          >
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Estornar integração financeira</DialogTitle>
                <DialogDescription>
                  A ação vai cancelar ou estornar a obrigação financeira de {financeActionTargetIds.length} pedido(s), conforme o histórico de pagamento.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                Sem pagamento: cancelamento operacional. Com pagamento: reversão financeira por lançamentos reversos.
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setFinanceActionDialogOpen(false)} disabled={financeActionSaving}>
                  Cancelar
                </Button>
                <Button onClick={() => void handleFinanceActionApply()} disabled={financeActionSaving || financeActionTargetIds.length === 0}>
                  {financeActionSaving ? "Estornando..." : "Confirmar estorno"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <FinanceIntegrationDialog
            open={Boolean(pendingStatusIntegration) || (financeActionDialogOpen && financeActionKind === "integrate")}
            onOpenChange={(open) => {
              if (open) return
              setPendingStatusIntegration(null)
              setFinanceActionDialogOpen(false)
              setFinanceActionTargetIds([])
            }}
            onConfirm={(input) => pendingStatusIntegration
              ? handleStatusIntegrationApply(input)
              : handleFinanceActionApply(input)}
            fornecedores={fornecedores}
            defaultFornecedorId={financeDefaultSupplierId}
            defaultDataVencimento={financeDefaultDueDate}
            pedidos={financeDialogOrders.map((order) => ({
              id: order.id,
              label: `${order.number} · ${order.category}`,
              obra: order.project,
              valor: order.orderValue ?? order.expectedValue,
            }))}
            pedidoCount={financeDialogTargetIds.length}
            saving={financeActionSaving}
            title={pendingStatusIntegration ? "Atualizar status e integrar" : "Integrar ao financeiro"}
          />

          <Dialog open={bulkStatusDialogOpen} onOpenChange={setBulkStatusDialogOpen}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle>Alterar status</DialogTitle>
                <DialogDescription>{selectedCount} pedido(s) serão atualizados.</DialogDescription>
              </DialogHeader>

              <div className="space-y-2">
                <Label htmlFor="bulk-status-select">Novo status</Label>
                <Select value={bulkStatusDraft} onValueChange={(value) => setBulkStatusDraft(value as PedidoStatus)}>
                  <SelectTrigger id="bulk-status-select">
                    <SelectValue placeholder="Selecione o status" />
                  </SelectTrigger>
                  <SelectContent>
                    {editableStatusList.map((status) => (
                      <SelectItem key={status} value={normalizeStatusUtil(status)}>
                        {statusConfig[status].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setBulkStatusDialogOpen(false)} disabled={bulkStatusSaving}>
                  Cancelar
                </Button>
                <Button onClick={() => void handleBulkStatusApply()} disabled={bulkStatusSaving || selectedCount === 0}>
                  {bulkStatusSaving ? "Aplicando..." : "Aplicar"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog open={bulkDeleteDialogOpen} onOpenChange={setBulkDeleteDialogOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Excluir pedidos</AlertDialogTitle>
                <AlertDialogDescription>
                  Esta ação vai excluir {selectedCount === 1 ? "1 pedido de compra" : `${selectedCount} pedidos de compra`} e não pode ser desfeita.
                </AlertDialogDescription>
              </AlertDialogHeader>

              {/* Os códigos, para conferir antes de confirmar o que vai ser apagado. */}
              <ul
                aria-label="Pedidos que serão excluídos"
                className="max-h-48 divide-y divide-[#efe8dc] overflow-y-auto rounded-lg border border-[#e8e1d6] bg-[#faf8f3] px-3 text-sm"
              >
                {selectedOrders.map((order) => (
                  <li key={order.id} className="flex items-baseline gap-3 py-1.5">
                    <span className="shrink-0 font-mono font-semibold text-[#2c201b]">{order.number}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{order.description}</span>
                    {order.integrated ? <span className="shrink-0 text-xs font-medium text-[#8f3f37]">integrado</span> : null}
                  </li>
                ))}
              </ul>
              {selectedOrders.some((order) => order.integrated) ? (
                <p className="text-sm text-[#8f3f37]">
                  Pedido integrado ao financeiro não pode ser excluído: estorne a integração antes.
                </p>
              ) : null}

              <AlertDialogFooter>
                <AlertDialogCancel disabled={bulkDeleteSaving}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(event) => {
                    event.preventDefault()
                    void handleBulkDelete()
                  }}
                  disabled={bulkDeleteSaving || selectedCount === 0}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {bulkDeleteSaving ? "Excluindo..." : "Confirmar exclusão"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </PageLayout>
  )
}
