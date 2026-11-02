"use client"

import { LayoutGrid, LayoutList, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { listPrimaryButtonClass, purchaseOrderListPalette } from "./styles"

type Props = {
  viewMode: "list" | "kanban"
  onViewModeChange: (mode: "list" | "kanban") => void
  onCreatePedido: () => void
}

// A contagem de pedidos mora só na barra acima da lista: aqui ela repetia o
// mesmo número com outras palavras.
export function PedidoCompraListHeader({ viewMode, onViewModeChange, onCreatePedido }: Props) {
  return (
    <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <h1 className="text-xl font-bold tracking-tight text-[#393316] md:text-2xl">Pedidos de Compra</h1>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
        <div
          role="group"
          aria-label="Modo de exibição"
          className="inline-flex w-fit items-center rounded-lg border p-0.5"
          style={{
            borderColor: `${purchaseOrderListPalette.primary}1f`,
            backgroundColor: "#ebefe8",
          }}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={viewMode === "list"}
            onClick={() => onViewModeChange("list")}
            className={cn(
              "h-9 rounded-md px-2.5 text-sm font-medium shadow-none sm:px-3",
              viewMode === "list"
                ? "bg-white text-[#2c201b] shadow-sm hover:bg-white"
                : "text-[#5f655a] hover:bg-white/70 hover:text-[#2c201b]"
            )}
          >
            <LayoutList className="h-4 w-4" aria-hidden="true" />
            Lista
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={viewMode === "kanban"}
            onClick={() => onViewModeChange("kanban")}
            className={cn(
              "h-9 rounded-md px-2.5 text-sm font-medium shadow-none sm:px-3",
              viewMode === "kanban"
                ? "bg-white text-[#2c201b] shadow-sm hover:bg-white"
                : "text-[#5f655a] hover:bg-white/70 hover:text-[#2c201b]"
            )}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            Kanban
          </Button>
        </div>

        <Button type="button" onClick={onCreatePedido} className={cn("h-10 rounded-lg px-3 text-sm sm:px-4", listPrimaryButtonClass)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Novo Pedido
        </Button>
      </div>
    </section>
  )
}
