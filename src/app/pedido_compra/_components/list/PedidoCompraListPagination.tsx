"use client"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { paginationWindow } from "./pedido-compra-list-state"
import { listToolbarClass } from "./styles"

type Props = {
  currentPage: number
  totalPages: number
  totalItems: number
  startIndex: number
  endIndex: number
  onPageChange: (page: number) => void
}

export function PedidoCompraListPagination({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
}: Props) {
  return (
    <nav aria-label="Paginação" className={cn(listToolbarClass, "flex flex-col gap-3 md:flex-row md:items-center md:justify-between")}>
      <p className="text-sm text-muted-foreground">
        Mostrando {startIndex} a {endIndex} de {totalItems.toLocaleString("pt-BR")} pedidos
      </p>

      <div className="flex items-center justify-between gap-2 md:justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage === 1}
          className="h-8 rounded-lg border-[#ddd7cc] bg-white px-3 text-[#2c201b]"
        >
          Anterior
        </Button>

        {/* Celular: só "Página X de Y", para a fileira de números não estourar a largura. */}
        <span className="text-sm text-muted-foreground md:hidden">
          Página {currentPage} de {totalPages}
        </span>

        <ol className="hidden items-center gap-1 md:flex">
          {paginationWindow(currentPage, totalPages).map((page, index) =>
            page === "…" ? (
              <li key={`intervalo-${index}`} aria-hidden="true" className="px-1 text-sm text-muted-foreground">
                …
              </li>
            ) : (
              <li key={page}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onPageChange(page)}
                  aria-current={currentPage === page ? "page" : undefined}
                  aria-label={`Página ${page}`}
                  className={cn(
                    "h-8 min-w-8 rounded-lg px-0 text-[#6f6556] hover:bg-[#f3efe6] hover:text-[#2c201b]",
                    currentPage === page && "bg-[#393316] text-[#faf3e0] hover:bg-[#393316] hover:text-[#faf3e0]"
                  )}
                >
                  {page}
                </Button>
              </li>
            )
          )}
        </ol>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          disabled={currentPage === totalPages}
          className="h-8 rounded-lg border-[#ddd7cc] bg-white px-3 text-[#2c201b]"
        >
          Próximo
        </Button>
      </div>
    </nav>
  )
}
