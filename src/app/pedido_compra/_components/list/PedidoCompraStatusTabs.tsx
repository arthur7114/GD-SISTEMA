"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { statusConfig } from "@/lib/pedido-compra-theme"
import { cn } from "@/lib/utils"
import type { PurchaseOrderStatusSlug } from "@/types/pedido-compra"

import type { StatusCounts } from "./pedido-compra-list-state"
import { listControlClass } from "./styles"

type Props = {
  value: PurchaseOrderStatusSlug
  onValueChange: (value: PurchaseOrderStatusSlug) => void
  counts: StatusCounts
}

const items: Array<{ value: keyof StatusCounts; label: string; fullLabel: string }> = [
  { value: "todos", label: "Todos", fullLabel: "Todos" },
  { value: "rascunho", label: "Rascunho", fullLabel: "Rascunho" },
  { value: "aprovado", label: "Aprovado", fullLabel: "Aprovado" },
  { value: "em-compra", label: "Em compra", fullLabel: "Em compra" },
  {
    value: "aguardando-pagamento",
    label: statusConfig["aguardando-pagamento"].shortLabel ?? "Pagto pend.",
    fullLabel: "Aguardando pagamento",
  },
  {
    value: "aguardando-entrega",
    label: statusConfig["aguardando-entrega"].shortLabel ?? "Entrega pend.",
    fullLabel: "Aguardando entrega",
  },
  { value: "entregue", label: "Entregue", fullLabel: "Entregue" },
]

const MOBILE_LABEL_ID = "pedido-status-rotulo"
const MOBILE_TRIGGER_ID = "pedido-status-celular"

export function PedidoCompraStatusTabs({ value, onValueChange, counts }: Props) {
  const change = (nextValue: string) => onValueChange(nextValue as PurchaseOrderStatusSlug)

  return (
    <section aria-label="Status do pedido">
      {/* Celular: um seletor no lugar de três linhas de abas. */}
      <div className="flex items-center gap-2 md:hidden">
        <span id={MOBILE_LABEL_ID} className="shrink-0 text-sm font-medium text-[#2c201b]">
          Status
        </span>
        <Select value={value} onValueChange={change}>
          <SelectTrigger
            id={MOBILE_TRIGGER_ID}
            aria-labelledby={`${MOBILE_LABEL_ID} ${MOBILE_TRIGGER_ID}`}
            className={cn("min-w-0 flex-1 px-3 text-sm", listControlClass)}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.fullLabel} ({(counts[item.value] ?? 0).toLocaleString("pt-BR")})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Tabs value={value} onValueChange={change} className="hidden w-full md:flex">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-2 rounded-none bg-transparent p-0">
          {items.map((item) => (
            <TabsTrigger
              key={item.value}
              value={item.value}
              className="group h-9 flex-none rounded-lg border border-[#ddd7cc] bg-white px-3 text-[#5b5347] shadow-none transition-colors hover:border-[#d4cbb9] hover:bg-[#f7f4ec] data-[state=active]:border-[#c9bea4] data-[state=active]:bg-[#faf3e0] data-[state=active]:text-[#2c201b]"
            >
              <span>{item.label}</span>
              {/* 11px como os demais selos do guia; 10px ficava pequeno demais para ler. */}
              <span className="rounded-md bg-[#f1ece2] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#6f6556] transition-colors group-data-[state=active]:bg-[#393316] group-data-[state=active]:text-[#faf3e0]">
                {(counts[item.value] ?? 0).toLocaleString("pt-BR")}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </section>
  )
}
