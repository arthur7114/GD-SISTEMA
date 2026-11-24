"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { AlertTriangle, ArrowUpRight, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MoneyInput } from "@/components/ui/money-input"
import { Textarea } from "@/components/ui/textarea"
import { operationalListMutedButtonClass } from "@/components/ui/operational-list-styles"
import { carregarFechamento, fecharFinanceiro, reabrirFechamento } from "@/actions/retiradas/retiradas"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import { calcularSaldoObra, formatarReais, reaisParaCentavos } from "@/lib/retiradas/calculo"
import type { DetalheFechamento } from "@/lib/retiradas/dados"
import { cn } from "@/lib/utils"

import { botaoPrimario, numero, vermelho } from "./estilos"

type Props = { obraId: number; onFechar: () => void; onConcluido: () => void }

type Estado =
  | { fase: "carregando" }
  | { fase: "erro"; mensagem: string }
  | { fase: "pronto"; detalhe: NonNullable<DetalheFechamento> }
  | { fase: "fechada"; liberadoC: number }

export default function FecharFinanceiroDialog({ obraId, onFechar, onConcluido }: Props) {
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" })
  const [tentativa, setTentativa] = useState(0)
  const [reserva, setReserva] = useState<number | null>(null)
  const [imposto, setImposto] = useState<number | null>(null)
  const [motivo, setMotivo] = useState("")
  const [enviando, setEnviando] = useState(false)
  const [reabrindo, setReabrindo] = useState(false)
  const [motivoReabrir, setMotivoReabrir] = useState("")
  const [confirmarVazia, setConfirmarVazia] = useState(false)

  useEffect(() => {
    let vivo = true
    setEstado({ fase: "carregando" })
    carregarFechamento(obraId)
      .then((r) => {
        if (!vivo) return
        if (r.ok) setEstado({ fase: "pronto", detalhe: r.dados })
        else setEstado({ fase: "erro", mensagem: r.erro })
      })
      .catch(() => vivo && setEstado({ fase: "erro", mensagem: "Não deu para carregar. Confira a conexão." }))
    return () => {
      vivo = false
    }
  }, [obraId, tentativa])

  const reservaC = reserva != null ? reaisParaCentavos(reserva) ?? 0 : 0
  const impostoC = imposto != null ? reaisParaCentavos(imposto) ?? 0 : 0
  const temAjuste = reservaC + impostoC > 0
  const faltaMotivo = temAjuste && !motivo.trim()

  async function fechar() {
    if (estado.fase !== "pronto" || enviando || faltaMotivo) return
    setEnviando(true)
    const r = await fecharFinanceiro({ obraId, reserva: reserva ?? 0, imposto: imposto ?? 0, motivo: motivo.trim() || null })
    setEnviando(false)
    if (!r.ok) {
      if (r.codigo === "JA_FECHADA") {
        toast.info("Esta obra já estava fechada.")
        onConcluido()
        onFechar()
        return
      }
      toast.error(r.erro)
      return
    }
    setEstado({ fase: "fechada", liberadoC: r.dados.liberadoC })
    onConcluido()
  }

  async function reabrir() {
    if (motivoReabrir.trim().length < 3 || enviando) return
    setEnviando(true)
    const r = await reabrirFechamento({ obraId, motivo: motivoReabrir.trim() })
    setEnviando(false)
    if (!r.ok) {
      toast.error(r.erro)
      return
    }
    toast.success("Fechamento reaberto. A obra saiu do liberado.")
    setReabrindo(false)
    setMotivoReabrir("")
    setTentativa((t) => t + 1)
    onConcluido()
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !enviando && onFechar()}>
      <DialogContent className="max-h-[90vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl">
        {estado.fase === "carregando" && (
          <div className="flex items-center gap-2 py-10 text-sm text-[#6f6556]">
            <Loader2 className="size-4 animate-spin" /> Carregando números da obra…
            <DialogTitle className="sr-only">Carregando</DialogTitle>
          </div>
        )}

        {estado.fase === "erro" && (
          <div className="space-y-4 py-6">
            <DialogTitle className="text-lg font-semibold text-[#2c201b]">Não deu para abrir</DialogTitle>
            <p className="text-sm text-[#6f6556]">{estado.mensagem}</p>
            <Button className={cn(botaoPrimario, "h-10 rounded-lg")} onClick={() => setTentativa((t) => t + 1)}>
              Tentar de novo
            </Button>
          </div>
        )}

        {estado.fase === "fechada" && (
          <div className="space-y-4 py-4">
            <DialogTitle className="text-lg font-semibold text-[#2c201b]">Obra fechada</DialogTitle>
            <p className="text-sm text-[#2c201b]">
              <span className={cn(numero, "font-semibold")}>{formatarReais(estado.liberadoC)}</span> liberado para retirada.
            </p>
            <DialogFooter>
              <Button className={cn(botaoPrimario, "h-10 rounded-lg")} onClick={onFechar}>
                Ir para retiradas
              </Button>
            </DialogFooter>
          </div>
        )}

        {estado.fase === "pronto" &&
          (() => {
            const d = estado.detalhe
            // Prévia ao vivo; o servidor recalcula ao fechar.
            // Obra já fechada usa os ajustes gravados; aberta, os digitados agora.
            const ajustesC = d.fechada && d.fechamento ? d.fechamento.reservaC + d.fechamento.impostoC : reservaC + impostoC
            const previa = calcularSaldoObra({ ...d.numeros, ajustesC })
            const podeFechar = d.finalizada && !d.fechada
            const n = d.numeros
            // Obra sem nenhum lançamento: fechar assim costuma ser engano.
            const semLancamentos = n.recebidoC === 0 && n.aReceberAbertoC === 0 && n.pagoC === 0 && n.aPagarAbertoC === 0
            const lucroAntesDosAjustesC = previa.lucroC + ajustesC
            const ajusteAcimaDoLucro = !d.fechada && ajustesC > 0 && ajustesC > Math.max(0, lucroAntesDosAjustesC)
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="text-xl font-bold tracking-tight text-[#393316]">
                    {d.fechada ? "Financeiro fechado" : "Fechar financeiro"}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-[#6f6556]">
                    <Link href={`/obras/${d.obraId}`} className="font-medium text-[#393316] hover:underline">
                      {d.titulo}
                    </Link>
                    {d.cliente ? ` · ${d.cliente}` : ""}
                    {d.dataConclusao ? ` · concluída em ${formatDateOnlyPtBr(d.dataConclusao)}` : ""}
                  </DialogDescription>
                </DialogHeader>

                {/* A conta inteira, do recebido ao liberado */}
                <section className="rounded-xl border border-[#ece6db] bg-[#faf8f3] px-4 py-2">
                  <dl className="text-sm">
                    <Parcela rotulo="Recebido" valor={d.numeros.recebidoC} sinal="+" />
                    {d.numeros.aReceberAbertoC > 0 && (
                      <Parcela rotulo="A receber" valor={d.numeros.aReceberAbertoC} sinal="+" />
                    )}
                    <Parcela rotulo="Pago" valor={d.numeros.pagoC} sinal="−" />
                    {d.numeros.aPagarAbertoC > 0 && <Parcela rotulo="A pagar" valor={d.numeros.aPagarAbertoC} sinal="−" />}
                    {ajustesC > 0 && <Parcela rotulo="Reserva e imposto" valor={ajustesC} sinal="−" />}
                    <Parcela rotulo="Lucro da obra" valor={previa.lucroC} total />
                    {(previa.travadoC > 0 || previa.retiradoC > 0) && (
                      <>
                        {previa.travadoC > 0 && (
                          <Parcela rotulo="Travado até receber" valor={previa.travadoC} sinal="−" />
                        )}
                        {previa.retiradoC > 0 && <Parcela rotulo="Já retirado" valor={previa.retiradoC} sinal="−" />}
                        <Parcela rotulo="Liberado para retirar" valor={previa.liberadoC} total />
                      </>
                    )}
                  </dl>
                  <p className="border-t border-[#ece6db] py-2 text-xs text-[#6f6556]">
                    Previsto no orçamento:{" "}
                    <span className={cn(numero, "text-[#2c201b]")}>
                      {d.lucroPrevistoC == null ? "sem previsto" : formatarReais(d.lucroPrevistoC)}
                    </span>
                    {" · "}
                    <Link href={`/obras/${d.obraId}/orcado-vs-realizado`} className="font-medium text-[#393316] underline underline-offset-2">
                      Ver previsto × realizado
                    </Link>
                  </p>
                </section>

                {/* Alertas */}
                {podeFechar && d.alertas.length > 0 && (
                  <ul className="space-y-2">
                    {d.alertas.map((a, i) => (
                      <li
                        key={i}
                        className={cn(
                          "flex items-start gap-2 rounded-xl border px-3 py-2 text-sm",
                          a.tipo === "prejuizo"
                            ? "border-red-200 bg-red-50 text-red-900"
                            : "border-amber-200 bg-amber-50 text-amber-900"
                        )}
                      >
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>
                          {a.texto}{" "}
                          {a.href && (
                            <Link href={a.href} className="font-semibold underline underline-offset-2">
                              Resolver
                            </Link>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Em aberto */}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#2c201b]">Em aberto</h3>
                  {d.contasPagar.length === 0 && d.contasReceber.length === 0 ? (
                    <p className="text-sm text-[#6f6556]">Nenhuma conta em aberto. Tudo pago e recebido.</p>
                  ) : (
                    <>
                      <ListaContas titulo="A pagar" tipo="pagar" contas={d.contasPagar} />
                      <ListaContas titulo="A receber" tipo="receber" contas={d.contasReceber} />
                      <p className="text-xs text-[#6f6556]">
                        {d.contasPagar.length > 0 && "As contas a pagar já estão descontadas do lucro. "}
                        {d.contasReceber.length > 0 &&
                          `${formatarReais(previa.travadoC)} fica travado até as contas a receber entrarem; depois é liberado sozinho.`}
                      </p>
                    </>
                  )}
                </section>

                {/* Ajustes */}
                {podeFechar && (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold text-[#2c201b]">Guardar antes de liberar (opcional)</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1 text-sm">
                        <span className="text-[#6f6556]">Reserva</span>
                        <MoneyInput value={reserva} onValueChange={setReserva} placeholder="R$ 0,00" className="h-10 bg-white" />
                      </label>
                      <label className="space-y-1 text-sm">
                        <span className="text-[#6f6556]">Imposto</span>
                        <MoneyInput value={imposto} onValueChange={setImposto} placeholder="R$ 0,00" className="h-10 bg-white" />
                      </label>
                    </div>
                    {ajusteAcimaDoLucro && (
                      <p className="flex items-start gap-2 text-sm text-amber-900" aria-live="polite">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        Reserva e imposto passam do lucro da obra ({formatarReais(lucroAntesDosAjustesC)}). A obra fecha com
                        prejuízo e não libera nada.
                      </p>
                    )}
                    {temAjuste && (
                      <label className="block space-y-1 text-sm">
                        <span className="text-[#6f6556]">Motivo</span>
                        <Textarea
                          value={motivo}
                          onChange={(e) => setMotivo(e.target.value)}
                          maxLength={500}
                          placeholder="Ex.: garantia de 3 meses"
                          className="bg-white"
                          aria-invalid={faltaMotivo}
                          aria-describedby={faltaMotivo ? "erro-motivo" : undefined}
                        />
                        {faltaMotivo && (
                          <span id="erro-motivo" className={cn("text-xs", vermelho)}>
                            Diga o motivo da reserva ou do imposto.
                          </span>
                        )}
                      </label>
                    )}
                  </section>
                )}

                {!d.finalizada && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    A obra não está Finalizada. Só dá para fechar o financeiro de obra finalizada.
                  </p>
                )}

                {d.fechada && d.fechamento && (
                  <section className="space-y-2 rounded-xl border border-[#ece6db] bg-[#faf8f3] p-4 text-sm">
                    <p className="text-[#2c201b]">
                      Fechada em {formatDateOnlyPtBr(d.fechamento.fechadoEm)}. Liberado agora:{" "}
                      <span className={cn(numero, "font-semibold")}>{formatarReais(d.saldo.disponivelC)}</span>
                    </p>
                    {(d.fechamento.reservaC > 0 || d.fechamento.impostoC > 0) && (
                      <p className="text-[#6f6556]">
                        Reserva {formatarReais(d.fechamento.reservaC)} · Imposto {formatarReais(d.fechamento.impostoC)}
                        {d.fechamento.motivo ? ` · ${d.fechamento.motivo}` : ""}
                      </p>
                    )}
                    {reabrindo ? (
                      <div className="space-y-2 pt-2">
                        <Textarea
                          aria-label="Motivo para reabrir"
                          value={motivoReabrir}
                          onChange={(e) => setMotivoReabrir(e.target.value)}
                          maxLength={500}
                          placeholder="Por que está reabrindo?"
                          className="bg-white"
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            className={operationalListMutedButtonClass}
                            disabled={motivoReabrir.trim().length < 3 || enviando}
                            onClick={reabrir}
                          >
                            Reabrir fechamento
                          </Button>
                          <Button variant="ghost" onClick={() => setReabrindo(false)}>
                            Voltar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={cn("text-xs font-medium underline underline-offset-2", vermelho)}
                        onClick={() => setReabrindo(true)}
                      >
                        Reabrir fechamento
                      </button>
                    )}
                  </section>
                )}

                {podeFechar && semLancamentos && confirmarVazia && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
                    Fechar mesmo assim? A obra fecha com lucro {formatarReais(previa.lucroC)} e sai da lista. Se depois aparecer
                    receita ou custo, reabra o fechamento.
                  </p>
                )}

                <DialogFooter className="gap-2">
                  <Button variant="outline" className={operationalListMutedButtonClass} onClick={onFechar} disabled={enviando}>
                    {podeFechar ? "Cancelar" : "Voltar"}
                  </Button>
                  {podeFechar && semLancamentos && !confirmarVazia && (
                    <Button
                      variant="outline"
                      className={operationalListMutedButtonClass}
                      onClick={() => setConfirmarVazia(true)}
                      disabled={enviando}
                    >
                      Fechar mesmo sem lançamentos
                    </Button>
                  )}
                  {podeFechar && (!semLancamentos || confirmarVazia) && (
                    <Button
                      className={cn(botaoPrimario, "h-10 rounded-lg px-4")}
                      onClick={fechar}
                      disabled={enviando || faltaMotivo}
                    >
                      {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
                      {semLancamentos
                        ? "Sim, fechar sem lançamentos"
                        : `Fechar financeiro — liberar ${formatarReais(previa.disponivelC)}`}
                    </Button>
                  )}
                </DialogFooter>
              </>
            )
          })()}
      </DialogContent>
    </Dialog>
  )
}

function Parcela({
  rotulo,
  valor,
  sinal,
  total,
}: {
  rotulo: string
  valor: number
  sinal?: "+" | "−"
  total?: boolean
}) {
  const negativo = total && valor < 0
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 py-1.5",
        total && "border-t border-[#d9d1c2] font-semibold text-[#2c201b]"
      )}
    >
      <dt className={total ? "" : "text-[#5b5347]"}>{rotulo}</dt>
      <dd className={cn(numero, negativo ? vermelho : total ? "text-[#2c201b]" : "text-[#5b5347]")}>
        {sinal ? `${sinal} ` : total ? "= " : ""}
        {valor < 0 && total ? `−${formatarReais(-valor)}` : formatarReais(Math.abs(valor))}
      </dd>
    </div>
  )
}

function ListaContas({
  titulo,
  tipo,
  contas,
}: {
  titulo: string
  tipo: "pagar" | "receber"
  contas: { id: number; descricao: string; saldoC: number; vencimento: string | null }[]
}) {
  if (contas.length === 0) return null
  const base = tipo === "pagar" ? "/contas-pagar" : "/contas-receber"
  return (
    <div className="rounded-xl border border-[#e8e1d6] bg-white">
      <p className="border-b border-[#efe8dc] px-3 py-2 text-xs font-semibold text-[#7b705f]">
        {titulo} · {contas.length}
      </p>
      <ul>
        {contas.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 border-t border-[#efe8dc] px-3 py-2 text-sm first:border-t-0">
            <Link
              href={`${base}?highlight=${c.id}`}
              className="inline-flex min-w-0 items-center gap-1 text-[#2c201b] hover:underline"
              title={c.descricao}
            >
              <span className="truncate">{c.descricao}</span>
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
            <span className="shrink-0 text-right">
              <span className={numero}>{formatarReais(c.saldoC)}</span>
              <span className="block text-[11px] text-[#6f6556]">vence {formatDateOnlyPtBr(c.vencimento)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
