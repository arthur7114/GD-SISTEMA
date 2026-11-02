"use client"

import { ArrowDown, ArrowUp, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

import type { FilterChip, FilterChipKey, PedidoCompraSortBy } from "./pedido-compra-list-state"
import { listControlClass, listMutedButtonClass, listToolbarClass } from "./styles"

type Props = {
  resultCount: number
  activeFilterChips: FilterChip[]
  onRemoveFilterChip: (key: FilterChipKey) => void
  sortBy: PedidoCompraSortBy
  onSortByChange: (value: PedidoCompraSortBy) => void
  sortOrder: "asc" | "desc"
  onToggleSortOrder: () => void
}

const SORT_LABEL_ID = "pedido-ordenacao-rotulo"
const SORT_TRIGGER_ID = "pedido-ordenacao"

const SORT_OPTIONS: Record<PedidoCompraSortBy, string> = {
  date: "Data de criação",
  number: "Número",
  description: "Descrição",
  category: "Categoria",
  value: "Valor do pedido",
  delivery: "Entrega",
  status: "Status",
  integration: "Integração",
}

export function PedidoCompraListToolbar({
  resultCount,
  activeFilterChips,
  onRemoveFilterChip,
  sortBy,
  onSortByChange,
  sortOrder,
  onToggleSortOrder,
}: Props) {
  const hasChips = activeFilterChips.length > 0

  return (
    <section
      aria-label="Resultado e ordenação"
      className={cn(
        listToolbarClass,
        "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 px-3 md:grid-cols-[minmax(0,1fr)_auto] md:px-4"
      )}
    >
      {/* Região viva: leitor de tela anuncia a contagem quando filtro, busca ou aba mudam. */}
      <p role="status" className="whitespace-nowrap text-sm font-medium text-[#2c201b]">
        {resultCount.toLocaleString("pt-BR")} {resultCount === 1 ? "pedido" : "pedidos"}
      </p>

      <div className={cn("flex min-w-0 items-center justify-end gap-2", hasChips && "lg:row-span-2")}>
        <span id={SORT_LABEL_ID} className="hidden text-sm font-medium text-[#2c201b] md:inline">
          Ordenar por
        </span>
        <Select value={sortBy} onValueChange={(value) => onSortByChange(value as PedidoCompraSortBy)}>
          <SelectTrigger
            id={SORT_TRIGGER_ID}
            aria-labelledby={`${SORT_LABEL_ID} ${SORT_TRIGGER_ID}`}
            className={cn("min-w-0 px-3 text-sm md:min-w-[170px]", listControlClass)}
          >
            {/* Sem largura fixa no celular: em 375px cabe o rótulo inteiro; em 320px ele
                encolhe com reticências e a contagem ao lado não quebra linha. */}
            <SelectValue>
              <span className="truncate">{SORT_OPTIONS[sortBy]}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SORT_OPTIONS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          onClick={onToggleSortOrder}
          className={cn("gap-2 px-2.5 text-sm md:px-3", listMutedButtonClass)}
        >
          {sortOrder === "asc" ? <ArrowUp className="h-4 w-4" aria-hidden="true" /> : <ArrowDown className="h-4 w-4" aria-hidden="true" />}
          {/* No celular fica só a seta; o nome continua para o leitor de tela. */}
          <span className="sr-only md:not-sr-only">{sortOrder === "asc" ? "Crescente" : "Decrescente"}</span>
        </Button>
      </div>

      {hasChips ? (
        <ul aria-label="Filtros aplicados" className="col-span-2 flex min-w-0 flex-wrap gap-x-2 gap-y-3 lg:col-span-1">
          {activeFilterChips.map((chip) => (
            <li key={chip.key} className="flex min-w-0 max-w-full">
              <Badge
                variant="outline"
                className="h-6 max-w-full shrink overflow-visible rounded-md border-[#ddd7cc] bg-[#f6f4ef] px-2 text-[11px] font-medium text-[#5f584c]"
              >
                <span className="min-w-0 truncate">{chip.label}</span>
                {/* O desenho continua 16px; o ::before amplia o toque para 24px (44px em tela de toque). */}
                <button
                  type="button"
                  onClick={() => onRemoveFilterChip(chip.key)}
                  className="relative ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[#8a7d69] transition-colors before:absolute before:-inset-1 hover:bg-black/5 hover:text-[#2c201b] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#393316] pointer-coarse:before:-inset-3.5"
                  aria-label={`Remover filtro ${chip.label}`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
