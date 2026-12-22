"use client"

import Link from "next/link"
import { useState } from "react"
import { AlertTriangle, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MoneyInput } from "@/components/ui/money-input"
import { operationalListMutedButtonClass } from "@/components/ui/operational-list-styles"
import { ligarRetiradaPaga } from "@/actions/retiradas/retiradas"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import {
  centavosParaReais,
  dividirAutomatico,
  faltaDistribuir,
  formatarReais,
  reaisParaCentavos,
} from "@/lib/retiradas/calculo"
import type { RetiradaSemObra } from "@/lib/retiradas/dados"
import { cn } from "@/lib/utils"

import { novaChave } from "./chave"
import { botaoPrimario, numero, vermelho } from "./estilos"
import type { ObraSelecionada } from "./RetiradaDialog"

type Props = {
  conta: RetiradaSemObra
  /** Obras fechadas com lucro liberado, sempre as atuais do painel. */
  obras: ObraSelecionada[]
  onFechar: () => void
  onMudou: () => void
}

/** Diz de quais obras saiu uma retirada que já foi paga. Não mexe na conta nem no caixa. */
export default function VincularRetiradaDialog({ conta, obras, onFechar, onMudou }: Props) {
  const [valores, setValores] = useState<Record<number, number | null>>(() =>
    Object.fromEntries(dividirAutomatico(obras, conta.valorC).itens.map((i) => [i.obraId, centavosParaReais(i.valorC)]))
  )
  const [chave, setChave] = useState(novaChave)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const linhas = obras.map((o) => {
    const valor = valores[o.obraId] ?? null
    const valorC = valor == null ? 0 : reaisParaCentavos(valor) ?? -1
    const problema =
      valorC < 0 ? "Valor inválido" : valorC > o.disponivelC ? `Máximo ${formatarReais(o.disponivelC)}` : null
    return { ...o, valor, valorC, problema }
  })
  const liberadoC = obras.reduce((s, o) => s + o.disponivelC, 0)
  const naoCabe = liberadoC < conta.valorC
  const faltaC = faltaDistribuir(conta.valorC, linhas.map((l) => Math.max(0, l.valorC)))
  const pronto = !naoCabe && faltaC === 0 && !linhas.some((l) => l.problema)

  async function confirmar() {
    if (enviando || !pronto) return
    setEnviando(true)
    setErro(null)
    try {
      const r = await ligarRetiradaPaga({
        contaPagarId: conta.contaPagarId,
        itens: linhas.filter((l) => l.valorC > 0).map((l) => ({ obraId: l.obraId, valor: centavosParaReais(l.valorC) })),
        idempotencyKey: chave,
      })
      if (r.ok) {
        toast.success(`Retirada de ${formatarReais(conta.valorC)} ligada às obras.`)
        onMudou()
        onFechar()
        return
      }
      // O servidor recusou e nada foi gravado: a próxima tentativa é outra.
      setChave(novaChave())
      setErro(r.erro)
      onMudou()
    } catch {
      // Sem resposta: mantém a chave, para repetir não gravar duas vezes.
      setErro("Não deu para salvar. Confira a conexão e tente de novo.")
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !enviando && onFechar()}>
      <DialogContent className="max-h-[90vh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold tracking-tight text-[#393316]">Ligar retirada às obras</DialogTitle>
          <DialogDescription className="text-sm text-[#6f6556]">
            Diga de quais obras saiu este dinheiro. Só muda o saldo das obras: a conta paga e o caixa ficam como estão.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-[#ece6db] bg-[#faf8f3] p-3">
          <p className="truncate text-sm text-[#6f6556]" title={conta.descricao}>
            {conta.descricao} · paga em {formatDateOnlyPtBr(conta.pagaEm)}
          </p>
          <p className={cn(numero, "mt-0.5 text-2xl font-semibold text-[#2c201b]")}>{formatarReais(conta.valorC)}</p>
        </div>

        {naoCabe ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900" role="alert">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                As obras fechadas têm {formatarReais(liberadoC)} liberado, menos do que esta retirada.
              </p>
              <p>
                Feche o financeiro das obras de onde o dinheiro saiu. Se esta retirada também foi lançada pelo painel e está a
                pagar, exclua a repetida em{" "}
                <Link
                  href={`/contas-pagar?status=PENDENTE,PARCIAL,ATRASADO&search=${encodeURIComponent("Retirada de lucro")}`}
                  className="font-semibold underline underline-offset-2"
                >
                  contas a pagar
                </Link>
                .
              </p>
            </div>
          </div>
        ) : (
          <>
            <ul className="rounded-xl border border-[#e8e1d6] bg-white">
              {linhas.map((l) => (
                <li
                  key={l.obraId}
                  className="flex flex-col gap-2 border-t border-[#efe8dc] px-3 py-3 first:border-t-0 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#2c201b]" title={l.titulo}>
                      {l.titulo}
                    </p>
                    <p className="text-xs text-[#6f6556]">
                      Liberado <span className={numero}>{formatarReais(l.disponivelC)}</span>
                      {l.dataConclusao ? ` · concluída em ${formatDateOnlyPtBr(l.dataConclusao)}` : ""}
                    </p>
                  </div>
                  <div>
                    <MoneyInput
                      value={l.valor}
                      onValueChange={(v) => {
                        setErro(null)
                        setValores((atual) => ({ ...atual, [l.obraId]: v }))
                      }}
                      placeholder="R$ 0,00"
                      className={cn("h-10 w-full bg-white text-right tabular-nums sm:w-36", l.problema && "border-[#8f3f37]")}
                      aria-label={`Valor que saiu de ${l.titulo}`}
                      aria-invalid={Boolean(l.problema)}
                      aria-describedby={l.problema ? `erro-ligar-${l.obraId}` : undefined}
                    />
                    {l.problema && (
                      <p id={`erro-ligar-${l.obraId}`} className={cn("mt-1 text-xs", vermelho)}>
                        {l.problema}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <p className={cn("text-sm font-medium", faltaC === 0 ? "text-[#2f6b4a]" : vermelho)} aria-live="polite">
              {faltaC === 0
                ? "O valor está todo distribuído."
                : faltaC > 0
                  ? `Falta distribuir ${formatarReais(faltaC)}.`
                  : `Passou ${formatarReais(-faltaC)} do valor pago.`}
            </p>
          </>
        )}

        {erro && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
            {erro}
          </p>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" className={cn(operationalListMutedButtonClass, "h-10")} onClick={onFechar} disabled={enviando}>
            {naoCabe ? "Fechar" : "Cancelar"}
          </Button>
          {!naoCabe && (
            <Button className={cn(botaoPrimario, "h-10 rounded-lg px-4")} onClick={confirmar} disabled={enviando || !pronto}>
              {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
              Ligar às obras
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
