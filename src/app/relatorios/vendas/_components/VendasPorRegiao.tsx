"use client"

import React from "react"
import { MapPin } from "lucide-react"

import type { VendasRegiaoDTO } from "@/actions/relatorios/get-vendas"
import { formatCurrency } from "@/lib/utils"

interface Props {
  regioes: VendasRegiaoDTO[]
}

export default function VendasPorRegiao({ regioes }: Props) {
  const maiorValor = regioes.reduce((max, r) => Math.max(max, r.valor), 0)

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e8e1d6] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#393316]">Vendas por região</h3>
          <p className="mt-1 text-sm text-[#6f6556]">Cidade do cliente, ordenada por valor contratado</p>
        </div>
        <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#7b705f]" />
      </div>

      {regioes.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#9a8f7c]">Nenhuma obra no período.</p>
      ) : (
        <div className="space-y-3">
          {regioes.map((r) => (
            <div key={r.cidadeId ?? r.cidade} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm font-medium text-[#393316]">{r.cidade}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[#393316]">
                  {formatCurrency(r.valor)}
                </span>
              </div>

              <div className="h-1.5 overflow-hidden rounded-full bg-[#f3ece1]">
                <div
                  className="h-full rounded-full bg-[#2f7a52]"
                  style={{ width: maiorValor > 0 ? `${(r.valor / maiorValor) * 100}%` : "0%" }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#9a8f7c]">
                <span>
                  {r.obras} {r.obras === 1 ? "obra" : "obras"} · ticket {formatCurrency(r.ticket)}
                </span>
                <span className="tabular-nums">{r.pctValor.toFixed(0)}% do total</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
