"use client"

import type { RefObject } from "react"
import { format } from "date-fns"
import { AlertTriangle, ArrowRight, CheckCircle2, CreditCard } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getStatusLabel } from "@/components/pedido-compra/StatusBadge"
import { formatPedidoId } from "@/lib/pedido-compra-utils"
import { formatCurrency } from "@/lib/utils"
import type { CobrancaCartao } from "@/services/ordem-servico/ordem-servico-dados"

import type { EfeitosDaFinalizacao } from "../lib/finalizacao"

const ROTULO_PARCELA = { entrada: "Entrada", quitacao: "Quitação" } as const
const ROTULO_PAGAMENTO: Record<string, string> = { PENDENTE: "Pendente", EFETUADO: "Efetuado" }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  dataConclusao: Date | undefined
  onDataConclusaoChange: (data: Date | undefined) => void
  onConfirm: () => void
  /** Calculado com efeitosDaFinalizacao, a mesma regra que o servidor aplica. */
  efeitos?: EfeitosDaFinalizacao
  /** Quitação no cartão com saldo a receber: o cartão ainda não foi passado. */
  cartaoPendente?: CobrancaCartao | null
  /** Ao fechar, o foco volta para cá (o seletor de status). */
  retornoFoco?: RefObject<HTMLButtonElement | null>
}

function Mudanca({ de, para }: { de: string; para: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-sm">
      <span>{de}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">passa para</span>
      <span className="font-semibold">{para}</span>
    </span>
  )
}

export default function FinalizarObraDialog({
  open,
  onOpenChange,
  dataConclusao,
  onDataConclusaoChange,
  onConfirm,
  efeitos,
  cartaoPendente,
  retornoFoco,
}: Props) {
  // Parcela zerada (cliente pagou tudo na entrada) não tem o que receber: a
  // regra marca o status mesmo assim, mas não vale um item na lista.
  const pagamentos = (efeitos?.pagamentos ?? []).filter((pagamento) => pagamento.valor > 0)
  const pedidos = efeitos?.pedidos ?? []
  // Só o "Aguardando entrega" vira entregue; os outros em aberto aparecem à
  // parte, para ninguém achar que a finalização fechou esses pedidos.
  const pedidosMantidos = efeitos?.pedidosMantidos ?? []
  const nadaMuda = pagamentos.length === 0 && pedidos.length === 0
  // Obra reaberta e finalizada de novo: a quitação já ficou efetuada na primeira vez.
  const marcaQuitacao = (efeitos?.pagamentos ?? []).some((pagamento) => pagamento.parcela === "quitacao")

  const resumo: string[] = []
  if (pagamentos.length > 0) {
    resumo.push(
      pagamentos.length === 1
        ? `a ${ROTULO_PARCELA[pagamentos[0].parcela].toLowerCase()} passa para Efetuado`
        : "entrada e quitação passam para Efetuado"
    )
  }
  if (pedidos.length > 0) {
    resumo.push(pedidos.length === 1 ? "1 pedido de compra passa para Entregue" : `${pedidos.length} pedidos de compra passam para Entregue`)
  }
  const mantidos =
    pedidosMantidos.length === 1 ? "1 pedido fica como está, em aberto" : `${pedidosMantidos.length} pedidos ficam como estão, em aberto`

  let consequencia: string
  if (!nadaMuda) {
    consequencia = `Ao finalizar, ${resumo.join(" e ")}${pedidosMantidos.length > 0 ? `; ${mantidos}` : ""}. As contas a receber do Financeiro não mudam.`
  } else if (pedidosMantidos.length > 0) {
    consequencia = `Nada muda no financeiro nem nos pedidos: ${mantidos}.`
  } else {
    consequencia = "Nada muda no financeiro nem nos pedidos: tudo já está efetuado e entregue."
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        // Foco no próprio diálogo: o leitor de tela lê título e consequência, e no
        // celular o seletor de data não abre sozinho.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ;(event.currentTarget as HTMLElement | null)?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (!retornoFoco?.current) return
          event.preventDefault()
          retornoFoco.current.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold leading-none text-green">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            Finalizar obra
          </DialogTitle>
          <DialogDescription className="flex items-start gap-2 text-left text-sm font-medium text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{consequencia}</span>
          </DialogDescription>
        </DialogHeader>

        {cartaoPendente ? (
          <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-destructive">
            <CreditCard className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                O cartão de {formatCurrency(cartaoPendente.valor)} em {cartaoPendente.parcelas}x ainda não foi passado.
              </p>
              <p className="text-sm">
                {marcaQuitacao
                  ? "Finalizar agora marca a quitação como efetuada na obra, mas o cliente ainda não pagou. Passe o cartão antes."
                  : "A quitação já consta como efetuada na obra, mas o saldo segue em aberto no Financeiro. Passe o cartão antes."}
              </p>
            </div>
          </div>
        ) : null}

        {pagamentos.length > 0 ? (
          <section aria-labelledby="finalizar-pagamentos" className="space-y-2">
            <h3 id="finalizar-pagamentos" className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Pagamentos da obra
            </h3>
            <ul className="divide-y divide-border rounded-xl border border-border bg-white">
              {pagamentos.map((pagamento) => (
                <li key={pagamento.parcela} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                  <span className="min-w-0 text-sm text-foreground">
                    <span className="font-medium">{ROTULO_PARCELA[pagamento.parcela]}</span>{" "}
                    <span className="tabular-nums">{formatCurrency(pagamento.valor)}</span>
                    {pagamento.forma ? ` · ${pagamento.forma}` : ""}
                  </span>
                  <Mudanca
                    de={ROTULO_PAGAMENTO[pagamento.statusAtual] ?? pagamento.statusAtual}
                    para={ROTULO_PAGAMENTO[pagamento.statusNovo]}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {pedidos.length > 0 ? (
          <section aria-labelledby="finalizar-pedidos" className="space-y-2">
            <h3 id="finalizar-pedidos" className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Pedidos que passam para Entregue
            </h3>
            <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-white">
              {pedidos.map((pedido) => (
                <li key={pedido.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                  <span className="min-w-0 text-sm text-foreground">
                    <span className="font-mono font-medium">{formatPedidoId(pedido.id)}</span>{" "}
                    <span className="tabular-nums">{formatCurrency(pedido.valor)}</span>
                  </span>
                  <Mudanca de={getStatusLabel(pedido.statusAtual)} para={getStatusLabel(pedido.statusNovo)} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {pedidosMantidos.length > 0 ? (
          <section aria-labelledby="finalizar-pedidos-mantidos" className="space-y-2">
            <h3 id="finalizar-pedidos-mantidos" className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Pedidos que ficam como estão
            </h3>
            <p className="text-sm text-foreground">Continuam em aberto depois de finalizar.</p>
            <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-white">
              {pedidosMantidos.map((pedido) => (
                <li key={pedido.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                  <span className="min-w-0 text-sm text-foreground">
                    <span className="font-mono font-medium">{formatPedidoId(pedido.id)}</span>{" "}
                    <span className="tabular-nums">{formatCurrency(pedido.valor)}</span>
                  </span>
                  <span className="text-sm text-foreground">{getStatusLabel(pedido.status)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor="data-conclusao">Data de conclusão</Label>
          <Input
            id="data-conclusao"
            type="date"
            className="bg-white"
            value={dataConclusao ? format(dataConclusao, "yyyy-MM-dd") : ""}
            onChange={(e) => {
              if (e.target.value) {
                // Monta a data local pelo construtor: new Date("aaaa-mm-dd") cai no dia anterior no fuso de Fortaleza.
                const [year, month, day] = e.target.value.split("-").map(Number)
                onDataConclusaoChange(new Date(year, month - 1, day))
              } else {
                onDataConclusaoChange(undefined)
              }
            }}
          />
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" className="bg-green text-white hover:bg-green/90" onClick={onConfirm}>
            {cartaoPendente ? "Finalizar mesmo assim" : "Confirmar finalização"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
