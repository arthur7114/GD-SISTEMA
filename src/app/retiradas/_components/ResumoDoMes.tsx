"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { operationalListMutedButtonClass, operationalListShellClass } from "@/components/ui/operational-list-styles"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import { formatarReais, nomeDoMes, somarMeses } from "@/lib/retiradas/calculo"
import type { ResumoMes, RetiradaSemObra } from "@/lib/retiradas/dados"
import { cn } from "@/lib/utils"

import { numero, vermelho } from "./estilos"

type Props = { resumo: ResumoMes; hoje: string; onLigar: (conta: RetiradaSemObra) => void }

/** O mês em uma tela: quanto as obras deram, quanto saiu e a diferença. */
export default function ResumoDoMes({ resumo, hoje, onLigar }: Props) {
  const router = useRouter()
  const [carregando, iniciar] = useTransition()
  const { mes, totais, obras, retiradas } = resumo
  const ehMesAtual = mes === hoje.slice(0, 7)

  function irPara(novo: string) {
    iniciar(() => router.push(`/retiradas?mes=${novo}`, { scroll: false }))
  }

  return (
    <div className="space-y-4" aria-busy={carregando}>
      <section aria-labelledby="mes-resumo" className={cn(operationalListShellClass, "overflow-hidden")}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <h2 id="mes-resumo" className="flex items-center gap-2 text-base font-semibold text-[#2c201b]" aria-live="polite">
            <span className="first-letter:uppercase">{nomeDoMes(mes)}</span>
            {carregando && <Loader2 className="size-4 animate-spin text-[#6f6556]" aria-label="Carregando" />}
          </h2>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="icon"
              className={cn(operationalListMutedButtonClass, "size-10 px-0")}
              onClick={() => irPara(somarMeses(mes, -1))}
              disabled={carregando}
              aria-label="Mês anterior"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className={cn(operationalListMutedButtonClass, "size-10 px-0")}
              onClick={() => irPara(somarMeses(mes, 1))}
              disabled={carregando || ehMesAtual}
              aria-label="Próximo mês"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
        <dl className="grid divide-y divide-[#efe8dc] border-t border-[#efe8dc] bg-[#faf8f3] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Total rotulo="Lucro das obras concluídas" valorC={totais.lucroC} />
          <Total rotulo="Retirado" valorC={totais.retiradoC} />
          <Total
            rotulo="Diferença"
            valorC={totais.diferencaC}
            nota={totais.diferencaC < 0 ? "Saiu mais do que as obras do mês deram." : undefined}
          />
        </dl>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby="mes-obras" className={cn(operationalListShellClass, "overflow-hidden")}>
          <Cabecalho id="mes-obras" titulo={`Obras concluídas (${obras.length})`} descricao="Lucro de agora, com reserva e imposto já descontados." />
          {obras.length === 0 ? (
            <Vazio>Nenhuma obra concluída neste mês.</Vazio>
          ) : (
            <ul>
              {obras.map((o) => (
                <Linha
                  key={o.obraId}
                  titulo={
                    <Link href={`/obras/${o.obraId}`} className="hover:underline">
                      {o.titulo}
                    </Link>
                  }
                  dica={o.titulo}
                  detalhe={`Concluída em ${formatDateOnlyPtBr(o.dataConclusao)}${
                    o.travadoC > 0 ? ` · ${formatarReais(o.travadoC)} ainda a receber` : ""
                  }`}
                  valorC={o.lucroC}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="mes-retiradas" className={cn(operationalListShellClass, "overflow-hidden")}>
          <Cabecalho
            id="mes-retiradas"
            titulo={`Retiradas pagas (${retiradas.length})`}
            descricao="Contam pela data da baixa, mesmo quando a obra é de outro mês."
          />
          {retiradas.length === 0 ? (
            <Vazio>Nenhuma retirada paga neste mês.</Vazio>
          ) : (
            <ul>
              {retiradas.map((r) => (
                <Linha
                  key={r.lancamentoId}
                  titulo={
                    r.contaPagarId ? (
                      <Link href={`/contas-pagar?highlight=${r.contaPagarId}`} className="hover:underline">
                        {r.descricao}
                      </Link>
                    ) : (
                      r.descricao
                    )
                  }
                  dica={r.descricao}
                  detalhe={`${formatDateOnlyPtBr(r.data)} · ${
                    r.obras.length > 0 ? r.obras.map((o) => o.titulo).join(", ") : "sem obra ligada"
                  }`}
                  valorC={r.valorC}
                  acao={
                    r.semObra ? (
                      <button
                        type="button"
                        onClick={() => onLigar(r.semObra!)}
                        className="rounded-sm py-1 text-sm font-medium text-[#393316] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#393316]"
                        aria-label={`Ligar às obras a retirada de ${formatarReais(r.valorC)} de ${formatDateOnlyPtBr(r.data)}`}
                      >
                        Ligar às obras
                      </button>
                    ) : null
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function Total({ rotulo, valorC, nota }: { rotulo: string; valorC: number; nota?: string }) {
  return (
    <div className="space-y-1 p-4">
      <dt className="text-sm text-[#6f6556]">{rotulo}</dt>
      <dd className={cn(numero, "text-2xl font-semibold", valorC < 0 ? vermelho : "text-[#2c201b]")}>{formatarReais(valorC)}</dd>
      {nota && <dd className="text-xs text-[#6f6556]">{nota}</dd>}
    </div>
  )
}

function Cabecalho({ id, titulo, descricao }: { id: string; titulo: string; descricao: string }) {
  return (
    <div className="px-4 py-3">
      <h3 id={id} className="text-sm font-semibold text-[#2c201b]">
        {titulo}
      </h3>
      <p className="text-xs text-[#6f6556]">{descricao}</p>
    </div>
  )
}

function Vazio({ children }: { children: React.ReactNode }) {
  return <p className="border-t border-[#efe8dc] px-4 py-8 text-center text-sm text-[#6f6556]">{children}</p>
}

function Linha({
  titulo,
  dica,
  detalhe,
  valorC,
  acao,
}: {
  titulo: React.ReactNode
  dica: string
  detalhe: string
  valorC: number
  acao?: React.ReactNode
}) {
  return (
    <li className="flex items-start justify-between gap-3 border-t border-[#efe8dc] px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-[#2c201b]" title={dica}>
          {titulo}
        </p>
        <p className="text-xs text-[#6f6556]">{detalhe}</p>
        {acao}
      </div>
      <span className={cn(numero, "shrink-0 text-sm font-semibold", valorC < 0 ? vermelho : "text-[#2c201b]")}>
        {formatarReais(valorC)}
      </span>
    </li>
  )
}
