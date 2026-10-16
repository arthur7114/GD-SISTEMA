"use client"

import React from "react"
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"

import type { VendasMesDTO } from "@/actions/relatorios/get-vendas"

interface Props {
  data: VendasMesDTO[]
  /** Mês parcial (o corrente) — recebe destaque visual diferente. */
  mesParcial?: string
}

const compacto = (valor: number) =>
  valor >= 1000 ? `${Math.round(valor / 1000)}k` : String(Math.round(valor))

export default function VendasMensalChart({ data, mesParcial }: Props) {
  const formattedData = data.map((d) => ({
    ...d,
    label: format(parseISO(`${d.mes}-01`), "MMM", { locale: ptBR }),
    parcial: d.mes === mesParcial,
  }))

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e8e1d6] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="mb-6">
        <h3 className="text-base font-semibold text-[#393316]">Vendas por mês</h3>
        <p className="mt-1 text-sm text-[#6f6556]">
          Valor contratado e número de obras nos últimos 12 meses
          {mesParcial ? " — o último mês ainda está em andamento" : ""}
        </p>
      </div>

      <div className="min-h-[300px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={formattedData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#efe8dc" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#9a8f7c", fontSize: 11 }}
            />
            <YAxis
              yAxisId="valor"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#9a8f7c", fontSize: 11 }}
              tickFormatter={compacto}
            />
            <YAxis
              yAxisId="obras"
              orientation="right"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#c0a062", fontSize: 11 }}
              allowDecimals={false}
              width={28}
            />
            <Tooltip
              cursor={{ fill: "rgba(57,51,22,0.04)" }}
              contentStyle={{
                borderRadius: 12,
                border: "1px solid #e8e1d6",
                boxShadow: "0 4px 16px rgba(44,32,27,0.10)",
                fontSize: 12,
              }}
              labelStyle={{ color: "#2c201b", fontWeight: 600 }}
              formatter={(value, name) =>
                name === "Obras"
                  ? String(value)
                  : new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                      maximumFractionDigits: 0,
                    }).format(Number(value))
              }
            />
            <Bar
              yAxisId="valor"
              name="Valor contratado"
              dataKey="valor"
              radius={[6, 6, 0, 0]}
              fill="#2f7a52"
              maxBarSize={38}
            />
            <Line
              yAxisId="obras"
              name="Obras"
              type="monotone"
              dataKey="obras"
              stroke="#c0a062"
              strokeWidth={2}
              dot={{ r: 3, fill: "#c0a062", strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
