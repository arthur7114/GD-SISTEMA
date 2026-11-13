"use client"

import * as React from "react"
import { Loader2, WalletCards } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { FornecedorOption, PedidoCompraFinanceIntegrationInput } from "@/types/pedido-compra"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (input: PedidoCompraFinanceIntegrationInput) => void | Promise<void>
  fornecedores?: FornecedorOption[]
  defaultFornecedorId?: number | null
  defaultDataVencimento?: string | null
  pedidoCount?: number
  /** Pedidos que vão virar conta a pagar. Sem isto o usuário confirma no escuro. */
  pedidos?: Array<{ id: number | string; label?: string | null; obra?: string | null; valor?: number | null }>
  saving?: boolean
  title?: string
}

// Default estável: um `[]` literal no destructuring é um array novo a cada render,
// e o efeito que copia `fornecedores` para o estado entraria em loop (React #185).
const SEM_FORNECEDORES: FornecedorOption[] = []

function formatBRL(value: number | null | undefined) {
  return Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function getToday() {
  const date = new Date()
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function parseFornecedores(body: unknown): FornecedorOption[] {
  const list = Array.isArray(body)
    ? body
    : typeof body === "object" && body !== null && Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : []

  return list.flatMap((item) => {
    if (typeof item !== "object" || item === null) return []
    const record = item as Record<string, unknown>
    const id = Number(record.id)
    const nome = String(record.nome ?? "").trim()
    return Number.isFinite(id) && id > 0 && nome ? [{ id, nome }] : []
  })
}

export function FinanceIntegrationDialog({
  open,
  onOpenChange,
  onConfirm,
  fornecedores = SEM_FORNECEDORES,
  defaultFornecedorId,
  defaultDataVencimento,
  pedidoCount = 1,
  pedidos = [],
  saving = false,
  title = "Integrar ao financeiro",
}: Props) {
  const resumoPedidos = React.useMemo(
    () => pedidos.filter((pedido) => Number(pedido?.valor ?? 0) > 0),
    [pedidos]
  )
  const totalPedidos = React.useMemo(
    () => resumoPedidos.reduce((soma, pedido) => soma + Number(pedido.valor ?? 0), 0),
    [resumoPedidos]
  )
  const [supplierOptions, setSupplierOptions] = React.useState(fornecedores)
  const [fornecedorId, setFornecedorId] = React.useState("")
  const [dataEmissao, setDataEmissao] = React.useState("")
  const [dataVencimento, setDataVencimento] = React.useState("")
  const [numeroDocumento, setNumeroDocumento] = React.useState("")
  const [observacoes, setObservacoes] = React.useState("")
  const [touched, setTouched] = React.useState(false)

  React.useEffect(() => setSupplierOptions(fornecedores), [fornecedores])

  React.useEffect(() => {
    if (!open) return
    const today = getToday()
    setFornecedorId(defaultFornecedorId ? String(defaultFornecedorId) : "")
    setDataEmissao(today)
    setDataVencimento(defaultDataVencimento || today)
    setNumeroDocumento("")
    setObservacoes("")
    setTouched(false)
  }, [defaultDataVencimento, defaultFornecedorId, open])

  React.useEffect(() => {
    if (!open || supplierOptions.length > 0) return
    let canceled = false

    void fetch("/api/fornecedores", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return []
        return parseFornecedores(await response.json().catch(() => null))
      })
      .then((items) => {
        if (!canceled) setSupplierOptions(items)
      })
      .catch(() => {
        if (!canceled) setSupplierOptions([])
      })

    return () => {
      canceled = true
    }
  }, [open, supplierOptions.length])

  const isValid = Boolean(fornecedorId && dataEmissao && dataVencimento)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setTouched(true)
    if (!isValid) return

    void onConfirm({
      fornecedorId: Number(fornecedorId),
      dataEmissao,
      dataVencimento,
      numeroDocumento: numeroDocumento.trim() || null,
      observacoes: observacoes.trim() || null,
    })
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !saving && onOpenChange(nextOpen)}>
      <DialogContent className="max-w-xl overscroll-contain rounded-2xl border-[#ded7ca] p-0">
        <form onSubmit={handleSubmit}>
          <DialogHeader className="border-b border-[#ebe5da] bg-[#faf8f3] px-5 py-5 sm:px-6">
            <div className="flex items-start gap-3 pr-8">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#393316] text-[#faf3e0]">
                <WalletCards className="size-5" aria-hidden="true" />
              </span>
              <div className="space-y-1 text-left">
                <DialogTitle className="text-balance">{title}</DialogTitle>
                <DialogDescription>
                  Confirme os dados da conta a pagar de {pedidoCount === 1 ? "1 pedido" : `${pedidoCount} pedidos`}.
                </DialogDescription>
                {resumoPedidos.length > 0 ? (
                  <div className="max-h-32 space-y-1 overflow-y-auto pt-1">
                    {resumoPedidos.map((pedido) => (
                      <p key={String(pedido.id)} className="text-sm text-[#2C201B]">
                        <span className="font-semibold tabular-nums">{formatBRL(pedido.valor)}</span>
                        {pedido.label ? <span className="text-[#6f6556]"> · {pedido.label}</span> : null}
                        {pedido.obra ? <span className="text-[#6f6556]"> · {pedido.obra}</span> : null}
                      </p>
                    ))}
                    {resumoPedidos.length > 1 ? (
                      <p className="pt-1 text-sm font-semibold text-[#2C201B]">
                        Total: <span className="tabular-nums">{formatBRL(totalPedidos)}</span>
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 px-5 py-5 sm:px-6">
            <div className="space-y-2">
              <Label htmlFor="finance-integration-supplier">Fornecedor *</Label>
              <Select name="fornecedorId" value={fornecedorId} onValueChange={setFornecedorId} disabled={saving} required>
                <SelectTrigger id="finance-integration-supplier" aria-invalid={touched && !fornecedorId}>
                  <SelectValue placeholder="Selecione o fornecedor" />
                </SelectTrigger>
                <SelectContent>
                  {supplierOptions.map((fornecedor) => (
                    <SelectItem key={fornecedor.id} value={String(fornecedor.id)}>
                      {fornecedor.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {touched && !fornecedorId ? <p className="text-xs text-destructive">Selecione um fornecedor.</p> : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="finance-integration-issue-date">Data de emissão *</Label>
                <Input
                  id="finance-integration-issue-date"
                  type="date"
                  name="dataEmissao"
                  autoComplete="off"
                  required
                  value={dataEmissao}
                  onChange={(event) => setDataEmissao(event.target.value)}
                  aria-invalid={touched && !dataEmissao}
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="finance-integration-due-date">Data de vencimento *</Label>
                <Input
                  id="finance-integration-due-date"
                  type="date"
                  name="dataVencimento"
                  autoComplete="off"
                  required
                  value={dataVencimento}
                  onChange={(event) => setDataVencimento(event.target.value)}
                  aria-invalid={touched && !dataVencimento}
                  disabled={saving}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="finance-integration-document">Número do documento (opcional)</Label>
              <Input
                id="finance-integration-document"
                name="numeroDocumento"
                autoComplete="off"
                value={numeroDocumento}
                onChange={(event) => setNumeroDocumento(event.target.value)}
                placeholder="Ex.: NF 1234…"
                maxLength={50}
                disabled={saving}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="finance-integration-notes">Observações (opcional)</Label>
              <Textarea
                id="finance-integration-notes"
                name="observacoes"
                autoComplete="off"
                value={observacoes}
                onChange={(event) => setObservacoes(event.target.value)}
                placeholder="Informações adicionais para o financeiro…"
                maxLength={1000}
                disabled={saving}
              />
            </div>
          </div>

          <DialogFooter className="border-t border-[#ebe5da] px-5 py-4 sm:px-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="bg-[#393316] text-[#faf3e0] hover:bg-[#4b4421]">
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : null}
              {saving ? "Integrando…" : "Confirmar integração"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
