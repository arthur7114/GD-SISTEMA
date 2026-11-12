"use client"

import { useRef, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/ui/money-input"
import { Button } from "@/components/ui/button"
import { ComboboxAdd } from "@/components/ui/comboboxAdd"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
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
import { DIVISOES_PAGAMENTO, dividirPagamento, divisaoAtual, isPagamentoIntegralNaEntrada } from "../lib/payment-plan"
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

const labelText = "text-foreground text-sm font-medium"
const valueText = "min-w-0 break-words text-foreground text-sm font-normal tabular-nums tracking-tight"
// Entrada e Quitação: rótulo discreto do guia (cabeçalho de tabela), no lugar da tarja lateral.
const subtituloParcela = "text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
// Rótulo ao lado do valor; com a coluna estreita (fonte grande no celular), um embaixo do outro.
const linhaParcela = "grid grid-cols-1 gap-x-2 gap-y-0.5 @[12rem]:grid-cols-[5rem_minmax(0,1fr)] @[12rem]:items-center"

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

function formatMoney(value: number) {
  // Espaço comum depois do "R$": com a fonte grande, o valor quebra ali em vez de sair do card.
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ")
}

function Money({ value }: { value?: number }) {
  if (typeof value !== "number" || Number.isNaN(value)) return <span>—</span>
  return <span>{formatMoney(value)}</span>
}

function juntarComE(itens: string[]) {
  if (itens.length <= 1) return itens.join("")
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`
}

const novoAcrescimoVazio = (): NovoAcrescimo => ({ descricao: "", valor: 0, forma: "Pix", vencimento: getTodayDateOnly() })

const ID_BOTAO_ACRESCIMO = "acrescimo-novo"
const idBotaoDesfazer = (contaId: number) => `desfazer-acrescimo-${contaId}`

export default function Financeiro({ value, onChange, isEditing, className, onAddAcrescimo, onUndoAcrescimo }: Props) {
  const entrada = value.pagamento?.entrada ?? {}
  const quitacao = value.pagamento?.quitacao ?? {}
  const acrescimos = value.acrescimos ?? []
  const totalAcrescido = totalAcrescimos(acrescimos)

  const [acrescimoAberto, setAcrescimoAberto] = useState(false)
  const [novoAcrescimo, setNovoAcrescimo] = useState<NovoAcrescimo>(novoAcrescimoVazio)
  const [salvandoAcrescimo, setSalvandoAcrescimo] = useState(false)
  const [desfazendo, setDesfazendo] = useState<AcrescimoVM | null>(null)
  const [desfazendoAgora, setDesfazendoAgora] = useState(false)
  // Para devolver o foco ao "Desfazer" certo se a pessoa voltar sem desfazer.
  const ultimoDesfazer = useRef<number | null>(null)

  const patch = (p: Partial<FinanceiroVM>) => onChange({ ...value, ...p })
  const patchEntrada = (p: Partial<typeof entrada>) =>
    patch({ pagamento: { ...value.pagamento, entrada: { ...entrada, ...p } } })
  const patchQuitacao = (p: Partial<typeof quitacao>) =>
    patch({ pagamento: { ...value.pagamento, quitacao: { ...quitacao, ...p } } })

  // Entrada e quitação fecham sobre o contrato; os acréscimos têm conta própria.
  const totalContrato = valorContrato(Number(value.valorObra ?? 0), acrescimos)
  const pagoIntegralNaEntrada = isPagamentoIntegralNaEntrada({
    valorObra: totalContrato,
    entradaValor: Number(entrada.valor ?? 0),
  })
  const divisao = divisaoAtual({
    valorObra: totalContrato,
    entradaValor: Number(entrada.valor ?? 0),
    quitacaoValor: Number(quitacao.valor ?? 0),
  })

  // Preenche entrada e quitação pela divisão escolhida. Sem quitação, forma e
  // status dela também saem, para o contrato e o financeiro não verem um saldo.
  function aplicarDivisao(percentualEntrada: number) {
    const v = dividirPagamento(totalContrato, percentualEntrada)
    patch({
      pagamento: {
        ...value.pagamento,
        entrada: { ...entrada, valor: v.entrada },
        quitacao: v.quitacao > 0 ? { ...quitacao, valor: v.quitacao } : { valor: 0, forma: null, status: null },
      },
    })
  }

  const podeLancarAcrescimo = !isEditing && !!onAddAcrescimo

  const faltando: string[] = []
  if (novoAcrescimo.descricao.trim() === "") faltando.push("o que foi acrescentado")
  if (!(novoAcrescimo.valor > 0)) faltando.push("o valor")
  if (!novoAcrescimo.vencimento) faltando.push("o vencimento")
  const novoAcrescimoValido = faltando.length === 0

  const valorObraAtual = Number(value.valorObra ?? 0)

  function abrirOuFecharAcrescimo(open: boolean) {
    if (salvandoAcrescimo) return
    if (open) setNovoAcrescimo(novoAcrescimoVazio())
    setAcrescimoAberto(open)
  }

  async function salvarAcrescimo() {
    if (!onAddAcrescimo || !novoAcrescimoValido || salvandoAcrescimo) return
    setSalvandoAcrescimo(true)
    try {
      const ok = await onAddAcrescimo({ ...novoAcrescimo, descricao: novoAcrescimo.descricao.trim() })
      if (ok) setAcrescimoAberto(false)
    } finally {
      setSalvandoAcrescimo(false)
    }
  }

  // O diálogo só fecha com a resposta: se der erro, a pessoa ainda vê o que ia desfazer.
  async function confirmarDesfazer() {
    if (!onUndoAcrescimo || !desfazendo || desfazendoAgora) return
    setDesfazendoAgora(true)
    try {
      const ok = await onUndoAcrescimo(desfazendo.contaId)
      if (ok) setDesfazendo(null)
    } finally {
      setDesfazendoAgora(false)
    }
  }

  return (
    <Card className={cn("rounded-2xl shadow-sm bg-white border-0", className)} id="financeiro">
      {/* @container: o card ocupa meia tela com a lateral aberta; as colunas
          seguem a largura do card, não a da janela. */}
      <CardContent className="@container p-6 space-y-8">
        <h2 className="text-xl font-semibold text-green mb-4 flex items-center gap-2 wrap-anywhere hyphens-auto">
          <Wallet className="h-5 w-5 shrink-0 text-green" aria-hidden="true" />
          Financeiro
        </h2>

        {/* 1. Totais (Topo) */}
        <div className="grid grid-cols-1 @md:grid-cols-2 gap-6 p-4 bg-green/5 rounded-xl border border-green/10">
          <div className="flex min-w-0 flex-col gap-1">
            <Label className={cn("text-green font-semibold mb-1")}>Valor da Obra</Label>
            {isEditing ? (
              <Input
                type="number"
                className={cn(inputWhite, "w-full text-lg h-11")}
                value={Number(value.valorObra ?? 0)}
                onChange={(e) => patch({ valorObra: Number(e.target.value || 0) })}
              />
            ) : (
              <span className="min-w-0 break-words text-2xl font-semibold text-green tracking-tight tabular-nums">
                <Money value={value.valorObra} />
              </span>
            )}
            {totalAcrescido > 0 ? (
              <span className="text-xs text-muted-foreground tabular-nums">
                Contrato <Money value={valorContrato(Number(value.valorObra ?? 0), acrescimos)} /> + acréscimos{" "}
                <Money value={totalAcrescido} />
              </span>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <Label className={cn("text-green font-semibold mb-1")}>Mão de Obra</Label>
            {isEditing ? (
              <Input
                type="number"
                className={cn(inputWhite, "w-full text-lg h-11")}
                value={Number(value.maoDeObra ?? 0)}
                onChange={(e) => patch({ maoDeObra: Number(e.target.value || 0) })}
              />
            ) : (
              <span className="min-w-0 break-words text-2xl font-semibold text-green tracking-tight tabular-nums">
                <Money value={value.maoDeObra} />
              </span>
            )}
          </div>
        </div>

        {/* 2. Pagamentos (Abaixo) */}
        <div>
          <div className="mb-4 flex items-center gap-2 pb-2 border-b border-border">
            <CreditCard className="h-5 w-5 shrink-0 text-green" aria-hidden="true" />
            <h3 className="min-w-0 text-lg font-semibold text-green wrap-anywhere hyphens-auto">Pagamento</h3>
          </div>

          {isEditing ? (
            <div className="mb-5 flex flex-wrap items-center gap-2" role="group" aria-label="Divisão do pagamento">
              <span className={cn(labelText, "mr-1")}>Divisão</span>
              {DIVISOES_PAGAMENTO.map((d) => {
                const ativa = divisao === d.id
                return (
                  <Button
                    key={d.id}
                    type="button"
                    size="sm"
                    variant={ativa ? "success" : "secondary"}
                    aria-pressed={ativa}
                    disabled={!(totalContrato > 0)}
                    onClick={() => aplicarDivisao(d.percentualEntrada)}
                  >
                    {d.rotulo}
                  </Button>
                )
              })}
              {divisao === null && Number(entrada.valor ?? 0) > 0 ? (
                <span className="text-xs text-muted-foreground">Divisão própria</span>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 @md:grid-cols-2 gap-8">
            {/* Coluna Entrada */}
            <div className="@container min-w-0 space-y-4">
              <h4 className={subtituloParcela}>Entrada</h4>

              <div className="space-y-3">
                <div className={linhaParcela}>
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

                <div className={linhaParcela}>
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

                <div className={linhaParcela}>
                  <Label className={labelText}>Status</Label>
                  <div className="min-w-0">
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
            <div className="@container min-w-0 space-y-4">
              <h4 className={subtituloParcela}>Quitação</h4>

              {pagoIntegralNaEntrada ? (
                <p className="text-xs text-muted-foreground">
                  Entrada cobre o valor da obra. Pode deixar a quitação zerada — nenhuma conta a receber
                  será gerada.
                </p>
              ) : null}

              <div className="space-y-3">
                <div className={linhaParcela}>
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

                <div className={linhaParcela}>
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

                <div className={linhaParcela}>
                  <Label className={labelText}>Status</Label>
                  <div className="min-w-0">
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
        <Dialog open={acrescimoAberto} onOpenChange={abrirOuFecharAcrescimo}>
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
              <div className="flex min-w-0 items-center gap-2">
                <CirclePlus className="h-5 w-5 shrink-0 text-green" aria-hidden="true" />
                <h3 className="min-w-0 text-lg font-semibold text-green wrap-anywhere hyphens-auto">Acréscimos</h3>
              </div>
              {podeLancarAcrescimo ? (
                // Trigger do diálogo: ao fechar (Esc, Cancelar ou depois de lançar), o foco volta aqui.
                <DialogTrigger asChild>
                  <Button id={ID_BOTAO_ACRESCIMO} type="button" size="sm" variant="secondary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Acréscimo
                  </Button>
                </DialogTrigger>
              ) : null}
            </div>

            {acrescimos.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Quando o cliente pagar algo a mais no meio da obra, como madeira extra, lance aqui: o valor
                soma na obra e vira uma conta a receber no Financeiro.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {acrescimos.map((acrescimo) => {
                  const recebido = Number(acrescimo.valorRecebido) || 0
                  const parcial = recebido > 0 && recebido < acrescimo.valor
                  return (
                    <li key={acrescimo.contaId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground break-words">{acrescimo.descricao}</p>
                        <p className="text-xs text-muted-foreground">
                          {acrescimo.forma || "Pix"}
                          {acrescimo.vencimento ? ` · vence ${formatDateOnlyPtBr(acrescimo.vencimento)}` : ""}
                        </p>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                        <span className={valueText}>
                          <Money value={acrescimo.valor} />
                          {parcial ? (
                            <span className="text-muted-foreground">
                              {" "}· recebido <Money value={recebido} />
                            </span>
                          ) : null}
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
                          <Button
                            id={idBotaoDesfazer(acrescimo.contaId)}
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Desfazer o acréscimo “${acrescimo.descricao}”`}
                            onClick={() => {
                              ultimoDesfazer.current = acrescimo.contaId
                              setDesfazendo(acrescimo)
                            }}
                          >
                            Desfazer
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {isEditing && onAddAcrescimo ? (
              <p className="mt-2 text-xs text-muted-foreground">Para lançar um acréscimo, salve ou cancele a edição.</p>
            ) : null}
          </div>

          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg font-semibold leading-none">Acréscimo na obra</DialogTitle>
              <DialogDescription>
                Soma no valor da obra e cria uma conta a receber pendente para o Financeiro dar baixa.
              </DialogDescription>
            </DialogHeader>

            {/* Formulário de verdade: Enter num campo lança o acréscimo. */}
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                void salvarAcrescimo()
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="acrescimo-descricao">
                  O que foi acrescentado
                  <span aria-hidden="true" className="text-destructive">*</span>
                </Label>
                <Input
                  id="acrescimo-descricao"
                  placeholder="Ex.: madeira extra"
                  maxLength={120}
                  required
                  value={novoAcrescimo.descricao}
                  onChange={(e) => setNovoAcrescimo((a) => ({ ...a, descricao: e.target.value }))}
                  disabled={salvandoAcrescimo}
                  autoFocus
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="acrescimo-valor">
                    Valor cobrado do cliente
                    <span aria-hidden="true" className="text-destructive">*</span>
                  </Label>
                  <MoneyInput
                    id="acrescimo-valor"
                    placeholder="0,00"
                    required
                    value={novoAcrescimo.valor || null}
                    onValueChange={(v) => setNovoAcrescimo((a) => ({ ...a, valor: v ?? 0 }))}
                    disabled={salvandoAcrescimo}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acrescimo-forma">Forma de pagamento</Label>
                  <ComboboxAdd
                    id="acrescimo-forma"
                    widthClass="w-full"
                    placeholder="Selecionar…"
                    buttonText={novoAcrescimo.forma || "Selecione"}
                    items={FORMAS}
                    onSelect={(v) => setNovoAcrescimo((a) => ({ ...a, forma: String(v) }))}
                    showEmptyOption={false}
                    colorVariant="white-green"
                    disabled={salvandoAcrescimo}
                  />
                </div>
              </div>

              <div className="space-y-2 sm:max-w-[50%]">
                <Label htmlFor="acrescimo-vencimento">
                  Vencimento
                  <span aria-hidden="true" className="text-destructive">*</span>
                </Label>
                <Input
                  id="acrescimo-vencimento"
                  type="date"
                  required
                  value={novoAcrescimo.vencimento}
                  onChange={(e) => setNovoAcrescimo((a) => ({ ...a, vencimento: e.target.value }))}
                  disabled={salvandoAcrescimo}
                />
              </div>

              <p className="text-xs text-muted-foreground">
                Se o acréscimo teve custo, como a madeira comprada a mais, lance esse gasto no pedido de compra
                da obra marcando “Não previsto no orçamento”.
              </p>

              {/* Antes de confirmar: o novo valor da obra, ou o que falta para poder lançar. */}
              <p id="acrescimo-resumo" aria-live="polite" className="text-sm text-foreground tabular-nums">
                {novoAcrescimoValido ? (
                  <>
                    A obra passa de <strong className="font-semibold">{formatMoney(valorObraAtual)}</strong> para{" "}
                    <strong className="font-semibold">{formatMoney(valorObraAtual + novoAcrescimo.valor)}</strong>.
                  </>
                ) : (
                  `Falta preencher ${juntarComE(faltando)}.`
                )}
              </p>

              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => abrirOuFecharAcrescimo(false)}
                  disabled={salvandoAcrescimo}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  aria-describedby="acrescimo-resumo"
                  disabled={!novoAcrescimoValido || salvandoAcrescimo}
                >
                  {salvandoAcrescimo ? "Salvando..." : "Lançar acréscimo"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>

      <AlertDialog
        open={!!desfazendo}
        onOpenChange={(open) => {
          if (!open && !desfazendoAgora) setDesfazendo(null)
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            // Desfeito, o item some da lista: o foco vai para o "+ Acréscimo".
            const alvo =
              (ultimoDesfazer.current != null ? document.getElementById(idBotaoDesfazer(ultimoDesfazer.current)) : null) ??
              document.getElementById(ID_BOTAO_ACRESCIMO)
            if (!alvo) return
            event.preventDefault()
            alvo.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer acréscimo?</AlertDialogTitle>
            <AlertDialogDescription className="text-foreground">
              {desfazendo ? (
                <>
                  “{desfazendo.descricao}” sai do valor da obra (<Money value={desfazendo.valor} />) e a conta a
                  receber dele fica cancelada.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={desfazendoAgora}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={desfazendoAgora}
              onClick={(event) => {
                // Não fecha no clique: espera a resposta do servidor.
                event.preventDefault()
                void confirmarDesfazer()
              }}
            >
              {desfazendoAgora ? "Desfazendo…" : "Desfazer acréscimo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
