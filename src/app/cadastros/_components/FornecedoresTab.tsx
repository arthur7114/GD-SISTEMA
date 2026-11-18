"use client"

import { useMemo, useState } from "react"
import { ChevronRight, Loader2, Pencil, Plus, Search, Trash2, Truck, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  operationalListChipClass,
  operationalListIconButtonClass,
  operationalListPrimaryButtonClass,
  operationalListSearchInputClass,
  operationalListShellClass,
  operationalListTableHeadCellClass,
  operationalListTableHeadClass,
  operationalListTableHeadRowClass,
  operationalListTableRowClass,
} from "@/components/ui/operational-list-styles"
import {
  normalizarTipoFornecedor,
  rotuloTipoFornecedor,
  tipoTemCatalogo,
  TIPOS_FORNECEDOR,
} from "@/lib/fornecedores/tipos"
import { cn } from "@/lib/utils"
import type { FornecedorDTO, MaterialDTO } from "@/services/api/cadastros"

import { iconeTipoFornecedor } from "./fornecedor-tipo-ui"

type Props = {
  fornecedores: FornecedorDTO[]
  materiais: MaterialDTO[]
  loading: boolean
  searchTerm: string
  onSearchChange: (value: string) => void
  onAdd: () => void
  onOpen: (fornecedor: FornecedorDTO) => void
  onEdit: (fornecedor: FornecedorDTO) => void
  onDelete: (fornecedor: FornecedorDTO) => void
}

const SEM_TIPO = "sem_tipo"

export function FornecedoresTab({
  fornecedores,
  materiais,
  loading,
  searchTerm,
  onSearchChange,
  onAdd,
  onOpen,
  onEdit,
  onDelete,
}: Props) {
  const [filtroTipo, setFiltroTipo] = useState<string>("todos")

  const itensPorFornecedor = useMemo(() => {
    const mapa = new Map<number, number>()
    for (const m of materiais) {
      if (m.fornecedorId) mapa.set(m.fornecedorId, (mapa.get(m.fornecedorId) ?? 0) + 1)
    }
    return mapa
  }, [materiais])

  const chaveTipo = (f: FornecedorDTO) => normalizarTipoFornecedor(f.tipo) ?? SEM_TIPO

  // Só os tipos que têm fornecedor viram filtro, na ordem da lista oficial.
  const filtros = useMemo(() => {
    const contagem = new Map<string, number>()
    for (const f of fornecedores) contagem.set(chaveTipo(f), (contagem.get(chaveTipo(f)) ?? 0) + 1)
    const tipos: { value: string; label: string; count: number }[] = TIPOS_FORNECEDOR.filter((t) =>
      contagem.has(t.value)
    ).map((t) => ({ value: t.value, label: t.label, count: contagem.get(t.value) ?? 0 }))
    if (contagem.has(SEM_TIPO)) tipos.push({ value: SEM_TIPO, label: "Sem tipo", count: contagem.get(SEM_TIPO) ?? 0 })
    return [{ value: "todos", label: "Todos", count: fornecedores.length }, ...tipos]
  }, [fornecedores])

  const lista = useMemo(() => {
    const termo = searchTerm.trim().toLowerCase()
    return fornecedores
      .filter((f) => filtroTipo === "todos" || chaveTipo(f) === filtroTipo)
      .filter((f) => !termo || f.nome.toLowerCase().includes(termo))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  }, [fornecedores, filtroTipo, searchTerm])

  return (
    <div className="space-y-3">
      <div className={cn(operationalListShellClass, "space-y-4 p-4")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9a8f7c]" />
            <Input
              placeholder="Buscar fornecedor pelo nome"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              className={cn(operationalListSearchInputClass, "pr-9")}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9a8f7c] hover:text-[#2c201b]"
                aria-label="Limpar busca"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <Button onClick={onAdd} className={cn(operationalListPrimaryButtonClass, "h-10 px-4")}>
            <Plus className="mr-2 size-4" />
            Novo fornecedor
          </Button>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por tipo">
          {filtros.map((f) => {
            const ativo = filtroTipo === f.value
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setFiltroTipo(f.value)}
                className={cn(
                  "group inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-sm transition-colors",
                  ativo
                    ? "border-[#c9bea4] bg-[#faf3e0] text-[#2c201b]"
                    : "border-[#ddd7cc] bg-white text-[#5b5347] hover:border-[#d4cbb9] hover:bg-[#f7f4ec]"
                )}
              >
                {f.label}
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                    ativo ? "bg-[#393316] text-[#faf3e0]" : "bg-[#f1ece2] text-[#6f6556]"
                  )}
                >
                  {f.count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className={cn(operationalListShellClass, "overflow-hidden")}>
        <div className="border-b border-[#efe8dc] px-4 py-3 text-sm text-[#6f6556]">
          {lista.length} {lista.length === 1 ? "fornecedor" : "fornecedores"}
          <span className="ml-2 hidden text-[#9a8f7c] sm:inline">
            · madeira e andaime abrem o catálogo de preços
          </span>
        </div>
        <Table>
          <TableHeader className={operationalListTableHeadClass}>
            <TableRow className={operationalListTableHeadRowClass}>
              <TableHead className={operationalListTableHeadCellClass}>Fornecedor</TableHead>
              <TableHead className={operationalListTableHeadCellClass}>Tipo</TableHead>
              <TableHead className={cn(operationalListTableHeadCellClass, "w-32 text-right")}>Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={3} className="py-12 text-center">
                  <Loader2 className="mx-auto size-6 animate-spin text-[#9a8f7c]" />
                </TableCell>
              </TableRow>
            ) : lista.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-12 text-center">
                  <Truck className="mx-auto mb-3 size-10 text-[#d4cbb9]" />
                  <p className="font-medium text-[#2c201b]">Nenhum fornecedor neste recorte</p>
                  <p className="mt-1 text-sm text-[#7b705f]">Ajuste a busca ou o tipo, ou cadastre um novo.</p>
                </TableCell>
              </TableRow>
            ) : (
              lista.map((fornecedor) => {
                const Icone = iconeTipoFornecedor(fornecedor.tipo)
                const catalogo = tipoTemCatalogo(fornecedor.tipo)
                const itens = itensPorFornecedor.get(fornecedor.id) ?? 0
                const semTipo = !normalizarTipoFornecedor(fornecedor.tipo)

                return (
                  <TableRow
                    key={fornecedor.id}
                    onClick={catalogo ? () => onOpen(fornecedor) : undefined}
                    className={cn(operationalListTableRowClass, catalogo && "cursor-pointer")}
                  >
                    <TableCell className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#ece6db] bg-[#faf8f3] text-[#7b705f]">
                          <Icone className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#2c201b]">{fornecedor.nome}</p>
                          {catalogo && (
                            <p className="text-xs text-[#7b705f]">
                              {itens} {itens === 1 ? "item" : "itens"} no catálogo
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center border",
                          operationalListChipClass,
                          semTipo && "border-dashed text-[#9a8f7c]"
                        )}
                      >
                        {rotuloTipoFornecedor(fornecedor.tipo)}
                      </span>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          className={operationalListIconButtonClass}
                          onClick={(e) => {
                            e.stopPropagation()
                            onEdit(fornecedor)
                          }}
                          aria-label={`Editar ${fornecedor.nome}`}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          className={cn(operationalListIconButtonClass, "hover:text-destructive")}
                          onClick={(e) => {
                            e.stopPropagation()
                            onDelete(fornecedor)
                          }}
                          aria-label={`Excluir ${fornecedor.nome}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                        {catalogo ? (
                          <Button
                            variant="ghost"
                            className={operationalListIconButtonClass}
                            onClick={(e) => {
                              e.stopPropagation()
                              onOpen(fornecedor)
                            }}
                            aria-label={`Abrir catálogo de ${fornecedor.nome}`}
                          >
                            <ChevronRight className="size-4" />
                          </Button>
                        ) : (
                          <span className="size-8" aria-hidden />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
