"use client"

import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/ui/money-input"
import { Button } from "@/components/ui/button"
import { ComboboxAdd } from "@/components/ui/comboboxAdd"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
import { cn } from "@/lib/utils"
import { formatDateOnlyPtBr, getTodayDateOnly } from "@/lib/date-only"
import { Wallet, CreditCard, CheckCircle2, Clock, AlertTriangle, CirclePlus, Plus } from "lucide-react"
import { StatusSelect, type StatusOption } from "@/components/ui/StatusSelect"
import { isPagamentoIntegralNaEntrada } from "../lib/payment-plan"
import { podeDesfazerAcrescimo, totalAcrescimos, valorContrato, type AcrescimoVM } from "../lib/acrescimos"
import type { NovoAcrescimo } from "../lib/api"

type FormaPagamento = string
type StatusPagamento = "Efetuado" | "Pendente"

export type FinanceiroVM = {
  valorObra?: number
  maoDeObra?: number
  pagamento?: {
    entrada?: { valor?: number; forma?: FormaPagamento | null; status?: StatusPagamento | null }
    quitacao?: { valor?: number; forma?: FormaPagamento | null; status?: StatusPagamento | null }
  }
  /** Valores cobrados além do contrato, já somados em valorObra. */
  acrescimos?: AcrescimoVM[]
}

type Option = { value: string; label: string }

type Props = {
  value: FinanceiroVM
  onChange: (patch: Partial<FinanceiroVM>) => void
  isEditing: boolean
  className?: string
  /** Só na visualização: lança o acréscimo direto, sem passar pelo "Editar". Devolve true se gravou. */
  onAddAcrescimo?: (input: NovoAcrescimo) => Promise<boolean>
  onUndoAcrescimo?: (contaId: number) => Promise<boolean>
}

const inputBase =
  "h-9 rounded-xl px-3 text-sm font-medium text-neutral-900 tabular-nums tracking-tight bg-neutral-100 border border-neutral-300 focus-visible:ring-2 focus-visible:ring-marromEscuro focus-visible:outline-none"

const inputWhite =
  "h-9 rounded-xl px-3 text-sm font-medium text-neutral-900 tabular-nums tracking-tight bg-white border border-green/40 focus-visible:ring-2 focus-visible:ring-green focus-visible:outline-none"

const labelText = "text-neutral-700 text-sm font-medium"
const valueText = "text-neutral-800 text-sm font-normal tabular-nums tracking-tight"

const FORMAS: Option[] = [
  { value: "Pix", label: "Pix" },
  ...Array.from({ length: 21 }, (_, i) => ({ value: `${i + 1}x`, label: `${i + 1}x` })),
]

const STATUS_OPTIONS: StatusOption<StatusPagamento>[] = [
  { label: "Efetuado", value: "Efetuado", color: "blue", icon: CheckCircle2 },
  { label: "Pendente", value: "Pendente", color: "yellow", icon: Clock },
]

// Status da conta a receber do acréscimo, como o Financeiro grava.
const ACRESCIMO_STATUS_OPTIONS: StatusOption<string>[] = [
  { label: "A receber", value: "PENDENTE", color: "yellow", icon: Clock },
  { label: "Atrasado", value: "ATRASADO", color: "red", icon: AlertTriangle },
  { label: "Parcial", value: "PARCIAL", color: "orange", icon: Clock },
  { label: "Recebido", value: "PAGO", color: "green", icon: CheckCircle2 },
]

function Money({ value }: { value?: number }) {
  if (typeof value !== "number" || Number.isNaN(value)) return <span>—</span>
  return <span>{value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
}

const novoAcrescimoVazio = (): NovoAcrescimo => ({ descricao: "", valor: 0, forma: "Pix", vencimento: getTodayDateOnly() })

export default function Financeiro({ value, onChange, isEditing, className, onAddAcrescimo, onUndoAcrescimo }: Props) {
  const entrada = value.pagamento?.entrada ?? {}
  const quitacao = value.pagamento?.quitacao ?? {}
  const acrescimos = value.acrescimos ?? []
  const totalAcrescido = totalAcrescimos(acrescimos)

  const [acrescimoAberto, setAcrescimoAberto] = useState(false)
  const [novoAcrescimo, setNovoAcrescimo] = useState<NovoAcrescimo>(novoAcrescimoVazio)
  const [salvandoAcrescimo, setSalvandoAcrescimo] = useState(false)
  const [desfazendo, setDesfazendo] = useState<AcrescimoVM | null>(null)

  const patch = (p: Partial<FinanceiroVM>) => onChange({ ...value, ...p })
  const patchEntrada = (p: Partial<typeof entrada>) =>
    patch({ pagamento: { ...value.pagamento, entrada: { ...entrada, ...p } } })
  const patchQuitacao = (p: Partial<typeof quitacao>) =>
    patch({ pagamento: { ...value.pagamento, quitacao: { ...quitacao, ...p } } })

  // Entrada e quitação fecham sobre o contrato; os acréscimos têm conta própria.
  const pagoIntegralNaEntrada = isPagamentoIntegralNaEntrada({
    valorObra: valorContrato(Number(value.valorObra ?? 0), acrescimos),
    entradaValor: Number(entrada.valor ?? 0),
  })

  const podeLancarAcrescimo = !isEditing && !!onAddAcrescimo
  const novoAcrescimoValido = novoAcrescimo.descricao.trim() !== "" && novoAcrescimo.valor > 0 && !!novoAcrescimo.vencimento

  function abrirAcrescimo() {
    setNovoAcrescimo(novoAcrescimoVazio())
    setAcrescimoAberto(true)
  }

  async function salvarAcrescimo() {
    if (!onAddAcrescimo || !novoAcrescimoValido) return
    setSalvandoAcrescimo(true)
    try {
      const ok = await onAddAcrescimo({ ...novoAcrescimo, descricao: novoAcrescimo.descricao.trim() })
      if (ok) setAcrescimoAberto(false)
    } finally {
      setSalvandoAcrescimo(false)
    }
  }

  async function confirmarDesfazer() {
    if (!onUndoAcrescimo || !desfazendo) return
    const alvo = desfazendo
    setDesfazendo(null)
    await onUndoAcrescimo(alvo.contaId)
  }

  return (
    <Card className={cn("rounded-2xl shadow-sm bg-white border-0", className)} id="financeiro">
      <CardContent className="p-6 space-y-8">
        <h3 className="text-xl font-semibold text-green mb-4 flex items-center gap-2">
          <Wallet className="h-5 w-5 text-green" />
          Financeiro
        </h3>

        {/* 1. Totais (Topo) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-4 bg-green/5 rounded-xl border border-green/10">
          <div className="flex flex-col gap-1">
            <Label className={cn("text-green font-semibold mb-1")}>Valor da Obra</Label>
            {isEditing ? (
              <Input
                type="number"
                className={cn(inputWhite, "w-full text-lg h-11")}
                value={Number(value.valorObra ?? 0)}
                onChange={(e) => patch({ valorObra: Number(e.target.value || 0) })}
              />
            ) : (
              <span className="text-2xl font-semibold text-green tracking-tight">
                <Money value={value.valorObra} />
              </span>
            )}
            {totalAcrescido > 0 ? (
              <span className="text-xs text-gray-600">
                Contrato <Money value={valorContrato(Number(value.valorObra ?? 0), acrescimos)} /> + acréscimos{" "}
                <Money value={totalAcrescido} />
              </span>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <Label className={cn("text-green font-semibold mb-1")}>Mão de Obra</Label>
            {isEditing ? (
              <Input
                type="number"
                className={cn(inputWhite, "w-full text-lg h-11")}
                value={Number(value.maoDeObra ?? 0)}
                onChange={(e) => patch({ maoDeObra: Number(e.target.value || 0) })}
              />
            ) : (
              <span className="text-2xl font-semibold text-green tracking-tight">
                <Money value={value.maoDeObra} />
              </span>
            )}
          </div>
        </div>

        {/* 2. Pagamentos (Abaixo) */}
        <div>
          <div className="mb-4 flex items-center gap-2 pb-2 border-b border-gray-100">
            <CreditCard className="h-5 w-5 text-green" />
            <span className="text-lg font-semibold text-green">
              Pagamento
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Coluna Entrada */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 border-l-4 border-green pl-3">Entrada</h4>

              <div className="space-y-3">
                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Valor</Label>
                  {isEditing ? (
                    <Input
                      type="number"
                      className={cn(inputBase, "w-full bg-white")}
                      value={Number(entrada.valor ?? 0)}
                      onChange={(e) => patchEntrada({ valor: Number(e.target.value || 0) })}
                    />
                  ) : (
                    <span className={valueText}>
                      <Money value={entrada.valor} />
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Forma</Label>
                  {isEditing ? (
                    <div className="w-full">
                      <ComboboxAdd
                        widthClass="w-full"
                        placeholder="Selecionar…"
                        buttonText={entrada.forma || "Selecione"}
                        items={FORMAS}
                        onSelect={(v) => patchEntrada({ forma: v as FormaPagamento })}
                        showEmptyOption={false}
                        colorVariant="white-green"
                      />
                    </div>
                  ) : (
                    <span className={valueText}>
                      {entrada.forma || "-"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Status</Label>
                  <div className="w-full">
                    <StatusSelect
                      options={STATUS_OPTIONS}
                      value={entrada.status ?? null}
                      onChange={(v) => patchEntrada({ status: v })}
                      mode={isEditing ? "dynamic" : "static"}
                      staticVariant="pill"
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Coluna Quitação */}
            <div className="space-y-4">
              <h4 className="font-medium text-gray-900 border-l-4 border-green pl-3">Quitação</h4>

              {pagoIntegralNaEntrada ? (
                <p className="text-xs text-gray-600">
                  Entrada cobre o valor da obra. Pode deixar a quitação zerada — nenhuma conta a receber
                  será gerada.
                </p>
              ) : null}

              <div className="space-y-3">
                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Valor</Label>
                  {isEditing ? (
                    <Input
                      type="number"
                      className={cn(inputBase, "w-full bg-white")}
                      value={Number(quitacao.valor ?? 0)}
                      onChange={(e) => patchQuitacao({ valor: Number(e.target.value || 0) })}
                    />
                  ) : (
                    <span className={valueText}>
                      <Money value={quitacao.valor} />
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Forma</Label>
                  {isEditing ? (
                    <div className="w-full">
                      <ComboboxAdd
                        widthClass="w-full"
                        placeholder="Selecionar…"
                        buttonText={quitacao.forma || "Selecione"}
                        items={FORMAS}
                        onSelect={(v) => patchQuitacao({ forma: v as FormaPagamento })}
                        showEmptyOption={false}
                        colorVariant="white-green"
                      />
                    </div>
                  ) : (
                    <span className={valueText}>
                      {quitacao.forma || "-"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-[5rem_1fr] gap-2 items-center">
                  <Label className={labelText}>Status</Label>
                  <div className="w-full">
                    <StatusSelect
                      options={STATUS_OPTIONS}
                      value={quitacao.status ?? null}
                      onChange={(v) => patchQuitacao({ status: v })}
                      mode={isEditing ? "dynamic" : "static"}
                      staticVariant="pill"
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Acréscimos: o cliente paga algo a mais no meio da obra */}
        <div>
          <div className="mb-4 flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <CirclePlus className="h-5 w-5 text-green" />
              <span className="text-lg font-semibold text-green">Acréscimos</span>
            </div>
            {podeLancarAcrescimo ? (
              <Button type="button" size="sm" variant="secondary" onClick={abrirAcrescimo}>
                <Plus className="h-4 w-4" />
                Acréscimo
              </Button>
            ) : null}
          </div>

          {acrescimos.length === 0 ? (
            <p className="text-sm text-gray-600">
              Quando o cliente pagar algo a mais no meio da obra, como madeira extra, lance aqui: o valor
              soma na obra e vira uma conta a receber no Financeiro.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {acrescimos.map((acrescimo) => (
                <li key={acrescimo.contaId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 break-words">{acrescimo.descricao}</p>
                    <p className="text-xs text-gray-600">
                      {acrescimo.forma || "Pix"}
                      {acrescimo.vencimento ? ` · vence ${formatDateOnlyPtBr(acrescimo.vencimento)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={valueText}>
                      <Money value={acrescimo.valor} />
                    </span>
                    <StatusSelect
                      options={ACRESCIMO_STATUS_OPTIONS}
                      value={acrescimo.status}
                      onChange={() => undefined}
                      mode="static"
                      staticVariant="pill"
                      size="sm"
                    />
                    {!isEditing && onUndoAcrescimo && podeDesfazerAcrescimo(acrescimo) ? (
                      <Button type="button" size="sm" variant="ghost" onClick={() => setDesfazendo(acrescimo)}>
                        Desfazer
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {isEditing && onAddAcrescimo ? (
            <p className="mt-2 text-xs text-gray-600">Para lançar um acréscimo, salve ou cancele a edição.</p>
          ) : null}
        </div>
      </CardContent>

      <Dialog open={acrescimoAberto} onOpenChange={(open) => !salvandoAcrescimo && setAcrescimoAberto(open)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Acréscimo na obra</DialogTitle>
            <DialogDescription>
              Soma no valor da obra e cria uma conta a receber pendente para o Financeiro dar baixa.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="acrescimo-descricao">O que foi acrescentado</Label>
              <Input
                id="acrescimo-descricao"
                placeholder="Ex.: madeira extra"
                maxLength={120}
                value={novoAcrescimo.descricao}
                onChange={(e) => setNovoAcrescimo((a) => ({ ...a, descricao: e.target.value }))}
                disabled={salvandoAcrescimo}
                autoFocus
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="acrescimo-valor">Valor cobrado do cliente</Label>
                <MoneyInput
                  id="acrescimo-valor"
                  placeholder="0,00"
                  value={novoAcrescimo.valor || null}
                  onValueChange={(v) => setNovoAcrescimo((a) => ({ ...a, valor: v ?? 0 }))}
                  disabled={salvandoAcrescimo}
                />
              </div>
              <div className="space-y-2">
                <Label>Forma de pagamento</Label>
                <ComboboxAdd
                  widthClass="w-full"
                  placeholder="Selecionar…"
                  buttonText={novoAcrescimo.forma || "Selecione"}
                  items={FORMAS}
                  onSelect={(v) => setNovoAcrescimo((a) => ({ ...a, forma: String(v) }))}
                  showEmptyOption={false}
                  colorVariant="white-green"
                />
              </div>
            </div>

            <div className="space-y-2 sm:max-w-[50%]">
              <Label htmlFor="acrescimo-vencimento">Vencimento</Label>
              <Input
                id="acrescimo-vencimento"
                type="date"
                value={novoAcrescimo.vencimento}
                onChange={(e) => setNovoAcrescimo((a) => ({ ...a, vencimento: e.target.value }))}
                disabled={salvandoAcrescimo}
              />
            </div>

            <p className="text-xs text-gray-600">
              Se o acréscimo teve custo, como a madeira comprada a mais, lance esse gasto no pedido de compra
              da obra marcando “Não previsto no orçamento”.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setAcrescimoAberto(false)} disabled={salvandoAcrescimo}>
              Cancelar
            </Button>
            <Button type="button" onClick={salvarAcrescimo} disabled={!novoAcrescimoValido || salvandoAcrescimo}>
              {salvandoAcrescimo ? "Salvando..." : "Lançar acréscimo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!desfazendo} onOpenChange={(open) => !open && setDesfazendo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer acréscimo?</AlertDialogTitle>
            <AlertDialogDescription>
              {desfazendo ? (
                <>
                  “{desfazendo.descricao}” sai do valor da obra (<Money value={desfazendo.valor} />) e a conta a
                  receber dele fica cancelada.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarDesfazer}>Desfazer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
