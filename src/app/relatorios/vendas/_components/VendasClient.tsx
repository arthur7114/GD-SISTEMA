"use client"

import React, { useEffect, useMemo, useState } from "react"
import { format, parseISO, startOfMonth, endOfMonth } from "date-fns"
import type { DateRange } from "react-day-picker"
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  HardHat,
  Loader2,
  MapPin,
  Minus,
  Receipt,
} from "lucide-react"

import { getVendas, type VendasResult } from "@/actions/relatorios/get-vendas"
import { PageLayout } from "@/components/ui/pageLayout"
import { SmartDateRangePicker } from "@/components/ui/SmartDateRangePicker"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatCurrency } from "@/lib/utils"

import ObrasVendidasTable from "./ObrasVendidasTable"
import VendasMensalChart from "./VendasMensalChart"
import VendasPorRegiao from "./VendasPorRegiao"

interface Props {
  cidades: { id: number; nome: string }[]
  initialData: VendasResult
}

const shellClass =
  "bg-white border border-[#e8e1d6] shadow-[0_1px_2px_rgba(16,24,40,0.04)] rounded-2xl"

/** Variação percentual com seta. Sem base de comparação, não inventa número. */
function Delta({ atual, anterior }: { atual: number; anterior: number }) {
  if (anterior === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9a8f7c]">
        <Minus className="h-3 w-3" />
        sem base
      </span>
    )
  }

  const variacao = ((atual - anterior) / anterior) * 100
  const subiu = variacao >= 0
  const Icon = subiu ? ArrowUpRight : ArrowDownRight

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
        subiu ? "text-[#2f7a52]" : "text-[#b4452f]"
      }`}
    >
      <Icon className="h-3 w-3" />
      {Math.abs(variacao).toFixed(0)}%
    </span>
  )
}

export default function VendasClient({ cidades, initialData }: Props) {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<VendasResult>(initialData)
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  })
  const [cidadeIds, setCidadeIds] = useState<number[]>([])

  useEffect(() => {
    let active = true

    const carregar = async () => {
      setLoading(true)
      try {
        const resultado = await getVendas(dateRange?.from, dateRange?.to, cidadeIds)
        if (active) setData(resultado)
      } finally {
        if (active) setLoading(false)
      }
    }

    carregar()

    return () => {
      active = false
    }
  }, [dateRange?.from, dateRange?.to, cidadeIds])

  const { resumo, resumoAnterior, periodoAnterior } = data

  const rotuloComparacao = useMemo(() => {
    const de = format(parseISO(periodoAnterior.from), "dd/MM")
    const ate = format(parseISO(periodoAnterior.to), "dd/MM")
    return `${de} a ${ate}`
  }, [periodoAnterior])

  const mesParcial = useMemo(() => {
    const hoje = new Date()
    const fim = dateRange?.to ?? endOfMonth(hoje)
    return fim >= startOfMonth(hoje) ? format(hoje, "yyyy-MM") : undefined
  }, [dateRange?.to])

  const alternarCidade = (id: number) => {
    setCidadeIds((atual) =>
      atual.includes(id) ? atual.filter((c) => c !== id) : [...atual, id],
    )
  }

  const rotuloCidades =
    cidadeIds.length === 0
      ? "Todas as cidades"
      : cidadeIds.length === 1
        ? (cidades.find((c) => c.id === cidadeIds[0])?.nome ?? "1 cidade")
        : `${cidadeIds.length} cidades`

  return (
    <PageLayout title="Vendas">
      <div className="mx-auto max-w-[1480px] space-y-6 pb-10">
        <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-[#393316] md:text-2xl">Vendas</h1>
            <p className="text-sm text-[#7b705f]">
              Obras fechadas no período, pela data da obra. Comparado com {rotuloComparacao}.
            </p>
          </div>

          <div className="flex w-full flex-col items-center gap-4 sm:flex-row md:w-auto">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className="h-9 w-full justify-start gap-2 border-[#e8e1d6] bg-white font-normal text-[#393316] shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-[#fdfbf7] sm:w-auto"
                >
                  <MapPin className="h-4 w-4 text-[#7b705f]" />
                  {rotuloCidades}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60 rounded-xl border-[#e8e1d6] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2c201b]">Cidade</span>
                  {cidadeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCidadeIds([])}
                      className="text-[11px] text-[#7b705f] underline-offset-2 hover:underline"
                    >
                      limpar
                    </button>
                  )}
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {cidades.map((cidade) => (
                    <label
                      key={cidade.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#fdfbf7]"
                    >
                      <Checkbox
                        checked={cidadeIds.includes(cidade.id)}
                        onCheckedChange={() => alternarCidade(cidade.id)}
                      />
                      <span className="text-sm text-[#393316]">{cidade.nome}</span>
                    </label>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            <div className="w-full sm:w-auto">
              <SmartDateRangePicker range={dateRange} onChange={setDateRange} />
            </div>
          </div>
        </div>

        {loading && (
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#e8e1d6] bg-white px-4 py-2 text-xs text-[#7b705f] shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
              <Loader2 className="size-3.5 animate-spin text-[#9a8f7c]" />
              Atualizando vendas...
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className={`${shellClass} flex flex-col gap-2 p-4`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">
                Obras fechadas
              </span>
              <HardHat className="h-4 w-4 text-[#7b705f]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#393316]">{resumo.obras}</span>
              <Delta atual={resumo.obras} anterior={resumoAnterior.obras} />
            </div>
          </div>

          <div className={`${shellClass} flex flex-col gap-2 p-4`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">
                Valor contratado
              </span>
              <Banknote className="h-4 w-4 text-[#7b705f]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#2f7a52]">
                {formatCurrency(resumo.valorContratado)}
              </span>
              <Delta atual={resumo.valorContratado} anterior={resumoAnterior.valorContratado} />
            </div>
          </div>

          <div className={`${shellClass} flex flex-col gap-2 p-4`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">
                Ticket médio
              </span>
              <Receipt className="h-4 w-4 text-[#7b705f]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-[#393316]">
                {formatCurrency(resumo.ticketMedio)}
              </span>
              <Delta atual={resumo.ticketMedio} anterior={resumoAnterior.ticketMedio} />
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="flex min-h-[400px] flex-col lg:col-span-2">
            <VendasMensalChart data={data.serieMensal} mesParcial={mesParcial} />
          </div>
          <div className="flex flex-col lg:col-span-1">
            <VendasPorRegiao regioes={data.porRegiao} />
          </div>
        </div>

        <ObrasVendidasTable obras={data.obras} />
      </div>
    </PageLayout>
  )
}
