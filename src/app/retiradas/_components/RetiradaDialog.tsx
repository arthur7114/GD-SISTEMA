"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, Loader2, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/ui/money-input"
import { operationalListMutedButtonClass, operationalListPrimaryButtonClass } from "@/components/ui/operational-list-styles"
import { criarRetirada } from "@/actions/retiradas/retiradas"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import { centavosParaReais, dividirAutomatico, formatarReais, reaisParaCentavos } from "@/lib/retiradas/calculo"
import { cn } from "@/lib/utils"

export type ObraSelecionada = {
  obraId: number
  titulo: string
  cliente: string
  dataConclusao: string | null
  disponivelC: number
}

type Linha = ObraSelecionada & { valor: number | null }

type Props = {
  aberto: boolean
  obras: ObraSelecionada[]
  /** Valor digitado no painel: divide sozinho entre as mais antigas. */
  alvoC: number | null
  tetoC: number
  hoje: string
  onFechar: () => void
  onConcluida: () => void
}

function novaChave() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function linhasIniciais(obras: ObraSelecionada[], alvoC: number | null): { linhas: Linha[]; avisoAjuste: string | null } {
  if (alvoC == null) {
    return { linhas: obras.map((o) => ({ ...o, valor: centavosParaReais(o.disponivelC) })), avisoAjuste: null }
  }
  const divisao = dividirAutomatico(obras, alvoC)
  const porId = new Map(obras.map((o) => [o.obraId, o]))
  return {
    linhas: divisao.itens.map((i) => ({ ...porId.get(i.obraId)!, valor: centavosParaReais(i.valorC) })),
    avisoAjuste: divisao.ajustado
      ? `Só ${formatarReais(divisao.totalC)} está liberado. Ajustei para ${formatarReais(divisao.totalC)}.`
      : null,
  }
}

export default function RetiradaDialog({ aberto, obras, alvoC, tetoC, hoje, onFechar, onConcluida }: Props) {
  const inicial = useMemo(() => linhasIniciais(obras, alvoC), [obras, alvoC])
  const [linhas, setLinhas] = useState<Linha[]>(inicial.linhas)
  const [vencimento, setVencimento] = useState(hoje)
  const [chave, setChave] = useState(novaChave)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pedirConfirmacaoTeto, setPedirConfirmacaoTeto] = useState<string | null>(null)
  const [editou, setEditou] = useState(false)
  const [criada, setCriada] = useState<null | { retiradaId: number; contaPagarId: number; totalC: number }>(null)

  const itens = linhas.map((l) => {
    const valorC = l.valor == null ? 0 : reaisParaCentavos(l.valor) ?? -1
    let problema: string | null = null
    if (valorC < 0) problema = "Valor inválido"
    else if (valorC === 0) problema = "Informe um valor"
    else if (valorC > l.disponivelC) problema = `Máximo ${formatarReais(l.disponivelC)}`
    return { ...l, valorC, problema, parcial: valorC > 0 && valorC < l.disponivelC }
  })
  const totalC = itens.reduce((s, i) => s + Math.max(0, i.valorC), 0)
  const temProblema = itens.some((i) => i.problema) || itens.length === 0
  const acimaDoTeto = totalC > tetoC
  const vencimentoInvalido = !vencimento || vencimento < hoje

  function mudarValor(obraId: number, valor: number | null) {
    setErro(null)
    setEditou(true)
    setLinhas((atual) => atual.map((l) => (l.obraId === obraId ? { ...l, valor } : l)))
  }

  function remover(obraId: number) {
    setErro(null)
    setEditou(true)
    setLinhas((atual) => atual.filter((l) => l.obraId !== obraId))
  }

  async function confirmar(aceitarTeto = false) {
    if (enviando || temProblema || vencimentoInvalido) return
    setEnviando(true)
    setErro(null)
    const r = await criarRetirada({
      itens: itens.map((i) => ({ obraId: i.obraId, valor: centavosParaReais(i.valorC) })),
      vencimento,
      idempotencyKey: chave,
      confirmarAcimaDoTeto: aceitarTeto,
    })
    setEnviando(false)
    if (r.ok) {
      setCriada(r.dados)
      setPedirConfirmacaoTeto(null)
      onConcluida()
      return
    }
    if (r.codigo === "ACIMA_DO_TETO") {
      setPedirConfirmacaoTeto(r.erro)
      return
    }
    // Nova tentativa depois de erro de negócio é outra retirada: nova chave.
    setChave(novaChave())
    if (r.codigo === "LIBERADO_MUDOU" || r.codigo === "NAO_FECHADA") {
      setErro(r.erro)
      onConcluida()
      return
    }
    setErro(r.erro)
    if (r.codigo === "SEM_PERMISSAO") toast.error(r.erro)
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && !enviando && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {criada ? (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-[#2f7a52]" />
              <DialogTitle className="text-lg font-semibold text-[#2c201b]">
                Retirada de {formatarReais(criada.totalC)} criada
              </DialogTitle>
            </div>
            <DialogDescription className="text-sm text-[#6f6556]">
              Virou a conta a pagar #{criada.contaPagarId}, com vencimento em {formatDateOnlyPtBr(vencimento)}. O dinheiro sai
              quando você der baixa nela.
            </DialogDescription>
            <DialogFooter className="gap-2">
              <Button variant="outline" className={operationalListMutedButtonClass} onClick={onFechar}>
                Voltar para retiradas
              </Button>
              <Button asChild className={cn(operationalListPrimaryButtonClass, "h-10 rounded-lg px-4")}>
                <Link href={`/contas-pagar?highlight=${criada.contaPagarId}`}>Ver conta a pagar</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-xl font-bold tracking-tight text-[#393316]">Retirar lucro</DialogTitle>
              <DialogDescription className="text-sm text-[#6f6556]">
                Confira quanto sai de cada obra. Mais antigas primeiro; dá para mudar o valor ou tirar uma obra.
              </DialogDescription>
            </DialogHeader>

            {inicial.avisoAjuste && !editou && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{inicial.avisoAjuste}</p>
            )}

            <ul className="rounded-xl border border-[#e8e1d6] bg-white">
              {itens.length === 0 && <li className="px-3 py-6 text-center text-sm text-[#6f6556]">Nenhuma obra na retirada.</li>}
              {itens.map((i) => (
                <li key={i.obraId} className="flex flex-col gap-2 border-t border-[#efe8dc] px-3 py-3 first:border-t-0 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#2c201b]" title={i.titulo}>
                      {i.titulo}
                      {i.parcial && (
                        <span className="ml-2 rounded-md border border-[#ddd7cc] bg-[#f6f4ef] px-1.5 py-0.5 text-[11px] font-medium text-[#5f584c]">
                          parcial
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#6f6556]">
                      Liberado {formatarReais(i.disponivelC)}
                      {i.dataConclusao ? ` · concluída em ${formatDateOnlyPtBr(i.dataConclusao)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <div>
                      <MoneyInput
                        value={i.valor}
                        onValueChange={(v) => mudarValor(i.obraId, v)}
                        className={cn("h-10 w-36 bg-white text-right", i.problema && "border-[#8f3f37]")}
                        aria-label={`Valor a retirar de ${i.titulo}`}
                        aria-invalid={Boolean(i.problema)}
                      />
                      {i.problema && <p className="mt-1 text-xs text-[#8f3f37]">{i.problema}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10 text-[#7b705f]"
                      onClick={() => remover(i.obraId)}
                      aria-label={`Tirar ${i.titulo} da retirada`}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#ece6db] bg-[#faf8f3] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7b705f]">Total</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#2c201b]">{formatarReais(totalC)}</p>
                <p className="text-xs text-[#6f6556]">Sobra no caixa depois das contas do mês: {formatarReais(tetoC)}</p>
              </div>
              <label className="space-y-1 text-sm">
                <span className="text-[#6f6556]">Vencimento da conta a pagar</span>
                <Input
                  type="date"
                  value={vencimento}
                  min={hoje}
                  onChange={(e) => setVencimento(e.target.value)}
                  className="h-10 bg-white"
                  aria-invalid={vencimentoInvalido}
                />
                {vencimentoInvalido && <span className="text-xs text-[#8f3f37]">Escolha hoje ou uma data futura.</span>}
              </label>
            </div>

            {acimaDoTeto && !pedirConfirmacaoTeto && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                Faltam {formatarReais(totalC - Math.max(0, tetoC))} no caixa para pagar as contas do mês depois desta retirada.
              </p>
            )}

            {pedirConfirmacaoTeto && (
              <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-900" role="alert">
                <p className="font-semibold">{pedirConfirmacaoTeto}</p>
                <p>Retirar mesmo assim? As contas do mês vão precisar de outro dinheiro.</p>
                <div className="flex gap-2">
                  <Button
                    className="h-9 rounded-lg bg-[#8f3f37] text-white hover:bg-[#7a352e]"
                    onClick={() => confirmar(true)}
                    disabled={enviando}
                  >
                    {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
                    Sim, retirar {formatarReais(totalC)}
                  </Button>
                  <Button variant="ghost" onClick={() => setPedirConfirmacaoTeto(null)} disabled={enviando}>
                    Revisar valores
                  </Button>
                </div>
              </div>
            )}

            {erro && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
                {erro}
              </p>
            )}

            {!pedirConfirmacaoTeto && (
              <DialogFooter className="gap-2">
                <Button variant="outline" className={operationalListMutedButtonClass} onClick={onFechar} disabled={enviando}>
                  Cancelar
                </Button>
                <Button
                  className={cn(operationalListPrimaryButtonClass, "h-10 rounded-lg px-4")}
                  onClick={() => confirmar(false)}
                  disabled={enviando || temProblema || vencimentoInvalido}
                >
                  {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
                  Retirar {formatarReais(totalC)}
                </Button>
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
