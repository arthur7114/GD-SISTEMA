"use client"

import { useEffect, useState } from "react"
import { Loader2, Search } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { operationalListMutedButtonClass } from "@/components/ui/operational-list-styles"
import { buscarObrasAntigas, incluirObraAntiga } from "@/actions/retiradas/retiradas"
import { formatDateOnlyPtBr } from "@/lib/date-only"

type Obra = { obraId: number; titulo: string; cliente: string; dataConclusao: string | null }

type Props = { aberto: boolean; dataCorte: string; onFechar: () => void; onIncluida: () => void }

export default function IncluirObraAntigaDialog({ aberto, dataCorte, onFechar, onIncluida }: Props) {
  const [termo, setTermo] = useState("")
  const [obras, setObras] = useState<Obra[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [incluindo, setIncluindo] = useState<number | null>(null)

  useEffect(() => {
    if (!aberto) return
    let vivo = true
    const t = setTimeout(() => {
      setObras(null)
      buscarObrasAntigas(termo)
        .then((r) => {
          if (!vivo) return
          if (r.ok) {
            setObras(r.dados)
            setErro(null)
          } else setErro(r.erro)
        })
        .catch(() => vivo && setErro("Não deu para buscar. Confira a conexão."))
    }, 300)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [termo, aberto])

  async function incluir(obra: Obra) {
    setIncluindo(obra.obraId)
    const r = await incluirObraAntiga(obra.obraId)
    setIncluindo(null)
    if (!r.ok) {
      toast.error(r.erro)
      return
    }
    toast.success(`${obra.titulo} entrou no painel. Agora feche o financeiro dela.`)
    onIncluida()
    onFechar()
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold tracking-tight text-[#393316]">Incluir obra anterior</DialogTitle>
          <DialogDescription className="text-sm text-[#6f6556]">
            Obra concluída a partir de {formatDateOnlyPtBr(dataCorte)} já está no painel: feche o financeiro dela em
            “Finalizadas sem fechamento”. Aqui aparecem só as anteriores. Inclua se o lucro ainda não foi retirado.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8a7d69]"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar obra anterior"
            autoFocus
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Nome da obra, cliente ou número"
            className="h-10 bg-white pl-9"
            maxLength={100}
          />
        </div>

        <div className="max-h-80 overflow-y-auto rounded-xl border border-[#e8e1d6] bg-white">
          {erro ? (
            <p className="px-3 py-6 text-center text-sm text-[#8f3f37]" role="alert">
              {erro}
            </p>
          ) : obras === null ? (
            <p className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-[#6f6556]">
              <Loader2 className="size-4 animate-spin" /> Buscando…
            </p>
          ) : obras.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[#6f6556]">
              {termo.trim()
                ? `Nenhuma obra finalizada antes de ${formatDateOnlyPtBr(dataCorte)} com esse nome ou número. Se ela foi concluída depois, já está no painel.`
                : `Nenhuma obra finalizada antes de ${formatDateOnlyPtBr(dataCorte)} para incluir.`}
            </p>
          ) : (
            <ul>
              {obras.map((o) => (
                <li key={o.obraId} className="flex items-center justify-between gap-3 border-t border-[#efe8dc] px-3 py-2 first:border-t-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#2c201b]" title={o.titulo}>
                      {o.titulo}
                    </p>
                    <p className="truncate text-xs text-[#6f6556]">
                      #{o.obraId} · {o.cliente}
                      {o.dataConclusao ? ` · concluída em ${formatDateOnlyPtBr(o.dataConclusao)}` : ""}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    className={operationalListMutedButtonClass}
                    onClick={() => incluir(o)}
                    disabled={incluindo !== null}
                  >
                    {incluindo === o.obraId && <Loader2 className="mr-2 size-4 animate-spin" />}
                    Incluir
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
