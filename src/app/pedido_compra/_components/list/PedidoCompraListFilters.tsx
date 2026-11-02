"use client"

import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import type { FornecedorOption, ObraSearchItem, PurchaseOrderCategoryLabel } from "@/types/pedido-compra"

import {
  listControlClass,
  listGhostTextButtonClass,
  listShellClass,
  listSubtleButtonClass,
  listSubtlePanelClass,
} from "./styles"

type Props = {
  searchTerm: string
  onSearchTermChange: (value: string) => void
  selectedCategory: PurchaseOrderCategoryLabel | "todas"
  onCategoryChange: (value: PurchaseOrderCategoryLabel | "todas") => void
  selectedSupplierId: number | "all"
  onSupplierChange: (value: number | "all") => void
  fornecedores: FornecedorOption[]
  obraSelected: ObraSearchItem | null
  obraOpen: boolean
  onObraOpenChange: (open: boolean) => void
  obraQuery: string
  onObraQueryChange: (value: string) => void
  obraLoading: boolean
  obraOptions: ObraSearchItem[]
  onSelectObra: (obra: ObraSearchItem) => void
  onClearObra: () => void
  onlyActiveObras: boolean
  onOnlyActiveObrasChange: (value: boolean) => void
  /** Pedidos que só não aparecem por serem de obra finalizada. */
  hiddenByActiveObras: number
  hasActiveFilters: boolean
  onClearFilters: () => void
  /** Filtros ligados atrás do botão: no computador só a obra; no celular, também categoria e fornecedor. */
  collapsedFilterCount: { desktop: number; mobile: number }
  showAdvancedFilters: boolean
  onShowAdvancedFiltersChange: (value: boolean) => void
  categories: PurchaseOrderCategoryLabel[]
}

const SEARCH_ID = "pedido-busca"
const ACTIVE_OBRAS_ID = "pedido-obras-ativas"
const ACTIVE_OBRAS_HINT_ID = "pedido-obras-ativas-ajuda"
const SECONDARY_FILTERS_ID = "pedido-filtros-secundarios"
const OBRA_PANEL_ID = "pedido-filtro-obra"
const OBRA_LABEL_ID = "pedido-filtro-obra-rotulo"
const OBRA_TRIGGER_ID = "pedido-filtro-obra-botao"

function FiltersToggleButton({
  label,
  count,
  expanded,
  controls,
  onClick,
  className,
}: {
  label: string
  count: number
  expanded: boolean
  controls: string
  onClick: () => void
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={controls}
      className={cn(
        "gap-2 px-3 text-sm",
        listSubtleButtonClass,
        expanded && "border-[#c9bea4] bg-[#f2ead8] text-[#2c201b]",
        className
      )}
    >
      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
      {label}
      {count > 0 ? (
        <span
          className={cn(
            "inline-flex min-w-4 items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
            expanded ? "bg-white text-[#2c201b]" : "bg-[#ebe4d4] text-[#6f6556]"
          )}
        >
          {count}
          <span className="sr-only">{count === 1 ? " ativo" : " ativos"}</span>
        </span>
      ) : null}
      <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} aria-hidden="true" />
    </Button>
  )
}

export function PedidoCompraListFilters({
  searchTerm,
  onSearchTermChange,
  selectedCategory,
  onCategoryChange,
  selectedSupplierId,
  onSupplierChange,
  fornecedores,
  obraSelected,
  obraOpen,
  onObraOpenChange,
  obraQuery,
  onObraQueryChange,
  obraLoading,
  obraOptions,
  onSelectObra,
  onClearObra,
  onlyActiveObras,
  onOnlyActiveObrasChange,
  hiddenByActiveObras,
  hasActiveFilters,
  onClearFilters,
  collapsedFilterCount,
  showAdvancedFilters,
  onShowAdvancedFiltersChange,
  categories,
}: Props) {
  const toggleAdvanced = () => onShowAdvancedFiltersChange(!showAdvancedFilters)
  const showHiddenNotice = onlyActiveObras && hiddenByActiveObras > 0

  return (
    <section aria-label="Filtros" className={cn(listShellClass, "flex flex-col gap-3 px-3 py-3 md:px-5 md:py-4")}>
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Label htmlFor={SEARCH_ID} className="sr-only">
              Buscar pedidos
            </Label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a7d69]"
              aria-hidden="true"
            />
            <Input
              id={SEARCH_ID}
              type="search"
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              placeholder="Buscar por número, fornecedor, descrição ou obra"
              autoComplete="off"
              className={cn("h-10 rounded-lg pl-9 pr-3 text-sm placeholder:text-[var(--text-faint)]", listControlClass)}
            />
          </div>

          {/* Celular: o resto dos filtros fica atrás deste botão, para o primeiro pedido caber na primeira tela. */}
          <FiltersToggleButton
            label="Filtros"
            count={collapsedFilterCount.mobile}
            expanded={showAdvancedFilters}
            controls={`${SECONDARY_FILTERS_ID} ${OBRA_PANEL_ID}`}
            onClick={toggleAdvanced}
            className="h-10 shrink-0 md:hidden"
          />
        </div>

        <div className={cn("flex-wrap items-center gap-2", showAdvancedFilters || hasActiveFilters ? "flex" : "hidden md:flex")}>
          <div
            id={SECONDARY_FILTERS_ID}
            className={cn(
              "w-full gap-2 sm:grid-cols-2 md:flex md:w-auto md:items-center",
              showAdvancedFilters ? "grid" : "hidden"
            )}
          >
            <Select value={selectedCategory} onValueChange={(value) => onCategoryChange(value as PurchaseOrderCategoryLabel | "todas")}>
              <SelectTrigger aria-label="Categoria" className={cn("w-full px-3 text-sm md:w-auto md:min-w-[170px]", listControlClass)}>
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as categorias</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={selectedSupplierId === "all" ? "all" : String(selectedSupplierId)}
              onValueChange={(value) => onSupplierChange(value === "all" ? "all" : Number(value))}
            >
              <SelectTrigger aria-label="Fornecedor" className={cn("w-full px-3 text-sm md:w-auto md:min-w-[200px]", listControlClass)}>
                <SelectValue placeholder="Fornecedor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os fornecedores</SelectItem>
                {fornecedores.map((fornecedor) => (
                  <SelectItem key={fornecedor.id} value={String(fornecedor.id)}>
                    {fornecedor.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <FiltersToggleButton
            label="Mais filtros"
            count={collapsedFilterCount.desktop}
            expanded={showAdvancedFilters}
            controls={OBRA_PANEL_ID}
            onClick={toggleAdvanced}
            className="hidden md:inline-flex"
          />

          {hasActiveFilters ? (
            <Button type="button" variant="ghost" onClick={onClearFilters} className={cn("px-3 text-sm", listGhostTextButtonClass)}>
              <X className="h-4 w-4" aria-hidden="true" />
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </div>

      {/* À vista, fora de "Mais filtros": é o padrão da tela e diz quanto esconde. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <Switch
            id={ACTIVE_OBRAS_ID}
            checked={onlyActiveObras}
            onCheckedChange={onOnlyActiveObrasChange}
            aria-describedby={ACTIVE_OBRAS_HINT_ID}
          />
          <Label htmlFor={ACTIVE_OBRAS_ID} className="text-sm font-medium text-[#2c201b]">
            Apenas obras ativas
          </Label>
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span id={ACTIVE_OBRAS_HINT_ID}>
            {showHiddenNotice
              ? hiddenByActiveObras === 1
                ? "1 pedido de obra finalizada oculto"
                : `${hiddenByActiveObras.toLocaleString("pt-BR")} pedidos de obras finalizadas ocultos`
              : "Oculta pedidos de obras finalizadas."}
          </span>
          {showHiddenNotice ? (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOnlyActiveObrasChange(false)}
                className="rounded-sm font-semibold text-[#393316] underline underline-offset-2 hover:text-[#2c201b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#393316]"
              >
                Mostrar<span className="sr-only"> pedidos de obras finalizadas</span>
              </button>
            </>
          ) : null}
        </p>
      </div>

      <div
        id={OBRA_PANEL_ID}
        hidden={!showAdvancedFilters}
        className={cn(listSubtlePanelClass, "space-y-1.5 px-3 py-3")}
      >
        <Label id={OBRA_LABEL_ID} className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Obra
        </Label>
        <Popover open={obraOpen} onOpenChange={onObraOpenChange}>
          <PopoverTrigger asChild>
            <Button
              id={OBRA_TRIGGER_ID}
              type="button"
              variant="outline"
              aria-labelledby={`${OBRA_LABEL_ID} ${OBRA_TRIGGER_ID}`}
              className={cn("w-full justify-between px-3 text-sm font-normal hover:bg-white md:max-w-xl", listControlClass)}
            >
              <span className="truncate">
                {obraSelected
                  ? `Obra #${obraSelected.id}${obraSelected.titulo ? ` - ${obraSelected.titulo}` : ""}`
                  : "Selecionar obra"}
              </span>
              <ChevronDown className="h-4 w-4 text-[#8a7d69]" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[420px] max-w-[calc(100vw-2rem)] rounded-xl border-[#ddd7cc] p-0" align="start">
            <Command shouldFilter={false}>
              <div className="border-b border-[#efe8db] p-2">
                <CommandInput
                  value={obraQuery}
                  onValueChange={onObraQueryChange}
                  placeholder="Digite o ID ou o título da obra..."
                />
              </div>
              <CommandList>
                {obraLoading ? <div className="p-3 text-sm text-muted-foreground">Buscando...</div> : null}
                {!obraLoading ? (
                  <>
                    <CommandEmpty>Nenhuma obra encontrada</CommandEmpty>
                    <CommandGroup>
                      <CommandItem value="all" onSelect={onClearObra}>
                        Todas as obras
                      </CommandItem>
                      {obraOptions.map((obra) => (
                        <CommandItem key={obra.id} value={String(obra.id)} onSelect={() => onSelectObra(obra)}>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-[#2c201b]">
                              Obra #{obra.id}
                              {obra.titulo ? ` - ${obra.titulo}` : ""}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {(obra.nomeReceptor ?? "").trim() || "Sem dados do cliente"}
                            </div>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </>
                ) : null}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  )
}
