"use client"

import React from "react"
import Link from "next/link"
import { format, parseISO } from "date-fns"

import type { VendaObraDTO } from "@/actions/relatorios/get-vendas"
import { formatCurrency } from "@/lib/utils"

interface Props {
  obras: VendaObraDTO[]
}

export default function ObrasVendidasTable({ obras }: Props) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e8e1d6] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="border-b border-[#f0eade] p-6">
        <h3 className="text-base font-semibold text-[#393316]">Obras fechadas no período</h3>
        <p className="mt-1 text-sm text-[#6f6556]">
          {obras.length === 0
            ? "Nenhuma obra no período"
            : `${obras.length} ${obras.length === 1 ? "obra" : "obras"}, da mais recente para a mais antiga`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#f0eade] text-left">
              <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Data</th>
              <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Cliente</th>
              <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Região</th>
              <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Produto</th>
              <th className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Valor</th>
              <th className="px-6 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f7c]">Status</th>
            </tr>
          </thead>
          <tbody>
            {obras.map((o) => (
              <tr key={o.obraId} className="border-b border-[#f7f3eb] transition-colors last:border-0 hover:bg-[#fdfbf7]">
                <td className="whitespace-nowrap px-6 py-3 tabular-nums text-[#6f6556]">
                  {o.data ? format(parseISO(o.data), "dd/MM") : "—"}
                </td>
                <td className="max-w-[220px] px-3 py-3">
                  <Link
                    href={o.obraUrl}
                    className="block truncate font-medium text-[#393316] hover:text-[#2f7a52] hover:underline"
                    title={o.titulo}
                  >
                    {o.cliente}
                  </Link>
                </td>
                <td className="px-3 py-3 text-[#6f6556]">
                  <span className="block">{o.cidade}</span>
                  {o.bairro ? <span className="block text-[11px] text-[#9a8f7c]">{o.bairro}</span> : null}
                </td>
                <td className="max-w-[200px] truncate px-3 py-3 text-[#6f6556]" title={o.tipo}>
                  {o.tipo}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-[#393316]">
                  {formatCurrency(o.valor)}
                </td>
                <td className="px-6 py-3">
                  <span className="inline-flex whitespace-nowrap rounded-full bg-[#f3ece1] px-2.5 py-1 text-[11px] font-medium text-[#6f6556]">
                    {o.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
