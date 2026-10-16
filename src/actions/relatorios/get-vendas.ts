"use server"

import { prisma } from "@/lib/prisma"
import {
  startOfDay,
  endOfDay,
  startOfMonth,
  endOfMonth,
  subMonths,
  subDays,
  differenceInCalendarDays,
  format,
} from "date-fns"

/**
 * Relatório de vendas — obras fechadas no período.
 *
 * A data que conta como venda é `obras.data_criacao`: é a data da obra que
 * aparece na tela e a mesma que o sistema usa para gerar as contas vinculadas
 * à obra. NÃO use `orcamento.lancado_obra_em`, que é o carimbo do clique de
 * lançamento — uma obra fechada às 23h50 do dia 30 pode ter o clique
 * registrado depois da meia-noite e cair no mês seguinte.
 */

export type VendasResumo = {
  obras: number
  valorContratado: number
  ticketMedio: number
}

export type VendasMesDTO = {
  mes: string // yyyy-MM
  obras: number
  valor: number
}

export type VendasRegiaoDTO = {
  cidadeId: number | null
  cidade: string
  obras: number
  valor: number
  ticket: number
  pctValor: number // 0 a 100
}

export type VendaObraDTO = {
  obraId: number
  data: string
  titulo: string
  cliente: string
  cidade: string
  bairro: string | null
  tipo: string
  valor: number
  status: string
  obraUrl: string
}

export type VendasResult = {
  periodo: { from: string; to: string }
  periodoAnterior: { from: string; to: string }
  resumo: VendasResumo
  resumoAnterior: VendasResumo
  serieMensal: VendasMesDTO[]
  porRegiao: VendasRegiaoDTO[]
  obras: VendaObraDTO[]
}

const obraSelect = {
  id: true,
  titulo: true,
  tipo_obra: true,
  valor_obra: true,
  status: true,
  data_criacao: true,
  cliente: {
    select: {
      nome: true,
      bairro: true,
      cidade_id: true,
      cidades: { select: { id: true, nome: true } },
    },
  },
} as const

type ObraRow = {
  id: number
  titulo: string | null
  tipo_obra: string
  valor_obra: unknown
  status: string
  data_criacao: Date | null
  cliente: {
    nome: string
    bairro: string | null
    cidade_id: number | null
    cidades: { id: number; nome: string } | null
  }
}

function resumir(obras: ObraRow[]): VendasResumo {
  const valorContratado = obras.reduce((total, o) => total + Number(o.valor_obra ?? 0), 0)

  return {
    obras: obras.length,
    valorContratado,
    ticketMedio: obras.length > 0 ? valorContratado / obras.length : 0,
  }
}

export async function getVendas(
  startDate?: Date,
  endDate?: Date,
  cidadeIds?: number[],
): Promise<VendasResult> {
  const baseDate = new Date()
  const from = startOfDay(startDate ?? startOfMonth(baseDate))
  const to = endOfDay(endDate ?? endOfMonth(baseDate))

  // Período anterior. Quando o recorte é um mês cheio, compara com o mês cheio
  // anterior — é assim que o dono pensa ("setembro contra agosto"). Uma janela
  // de 30 dias para trás cortaria o dia 1º de agosto e mudaria a seta do card.
  // Em qualquer outro recorte, usa a mesma quantidade de dias imediatamente antes.
  const mesCheio =
    from.getTime() === startOfDay(startOfMonth(from)).getTime() &&
    to.getTime() === endOfDay(endOfMonth(from)).getTime()

  const anteriorFrom = mesCheio
    ? startOfDay(startOfMonth(subMonths(from, 1)))
    : startOfDay(subDays(from, differenceInCalendarDays(to, from) + 1))
  const anteriorTo = mesCheio
    ? endOfDay(endOfMonth(subMonths(from, 1)))
    : endOfDay(subDays(from, 1))

  // A série mensal ignora o recorte de datas de propósito: um filtro de um mês
  // renderia um gráfico de uma barra só. Ela mostra sempre os 12 meses que
  // terminam no fim do período escolhido, respeitando o filtro de cidade.
  const serieFrom = startOfMonth(subMonths(to, 11))

  const cidadeFilter =
    cidadeIds && cidadeIds.length > 0
      ? { cliente: { cidade_id: { in: cidadeIds } } }
      : {}

  const [obrasPeriodo, obrasAnterior, obrasSerie] = await Promise.all([
    prisma.obras.findMany({
      where: { data_criacao: { gte: from, lte: to }, ...cidadeFilter },
      select: obraSelect,
      orderBy: [{ data_criacao: "desc" }, { id: "desc" }],
    }),
    prisma.obras.findMany({
      where: { data_criacao: { gte: anteriorFrom, lte: anteriorTo }, ...cidadeFilter },
      select: obraSelect,
      orderBy: { data_criacao: "desc" },
    }),
    prisma.obras.findMany({
      where: { data_criacao: { gte: serieFrom, lte: to }, ...cidadeFilter },
      select: { valor_obra: true, data_criacao: true },
      orderBy: { data_criacao: "asc" },
    }),
  ])

  // Série mensal — meses sem obra aparecem zerados, senão o gráfico mente
  // sobre a continuidade do tempo.
  const porMes = new Map<string, VendasMesDTO>()
  for (let i = 0; i < 12; i++) {
    const mes = format(subMonths(to, 11 - i), "yyyy-MM")
    porMes.set(mes, { mes, obras: 0, valor: 0 })
  }
  for (const o of obrasSerie) {
    if (!o.data_criacao) continue
    const chave = format(o.data_criacao, "yyyy-MM")
    const atual = porMes.get(chave)
    if (!atual) continue
    atual.obras += 1
    atual.valor += Number(o.valor_obra ?? 0)
  }

  // Por região (cidade do cliente — 100% das obras têm cidade cadastrada).
  const resumo = resumir(obrasPeriodo as ObraRow[])
  const regioes = new Map<string, VendasRegiaoDTO>()
  for (const o of obrasPeriodo as ObraRow[]) {
    const cidade = o.cliente.cidades
    const chave = cidade ? String(cidade.id) : "sem-cidade"
    const atual = regioes.get(chave) ?? {
      cidadeId: cidade?.id ?? null,
      cidade: cidade?.nome ?? "Sem cidade cadastrada",
      obras: 0,
      valor: 0,
      ticket: 0,
      pctValor: 0,
    }
    atual.obras += 1
    atual.valor += Number(o.valor_obra ?? 0)
    regioes.set(chave, atual)
  }

  const porRegiao = Array.from(regioes.values())
    .map((r) => ({
      ...r,
      ticket: r.obras > 0 ? r.valor / r.obras : 0,
      pctValor: resumo.valorContratado > 0 ? (r.valor / resumo.valorContratado) * 100 : 0,
    }))
    .sort((a, b) => b.valor - a.valor)

  return {
    periodo: { from: from.toISOString(), to: to.toISOString() },
    periodoAnterior: { from: anteriorFrom.toISOString(), to: anteriorTo.toISOString() },
    resumo,
    resumoAnterior: resumir(obrasAnterior as ObraRow[]),
    serieMensal: Array.from(porMes.values()),
    porRegiao,
    obras: (obrasPeriodo as ObraRow[]).map((o) => ({
      obraId: o.id,
      data: o.data_criacao ? o.data_criacao.toISOString() : "",
      titulo: o.titulo || `Obra #${o.id}`,
      cliente: o.cliente.nome,
      cidade: o.cliente.cidades?.nome ?? "—",
      bairro: o.cliente.bairro,
      tipo: o.tipo_obra,
      valor: Number(o.valor_obra ?? 0),
      status: o.status,
      obraUrl: `/obras/${o.id}`,
    })),
  }
}
