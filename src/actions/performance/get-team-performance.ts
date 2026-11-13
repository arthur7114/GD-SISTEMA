"use server"

import { prisma } from "@/lib/prisma"
import { startOfMonth, endOfMonth, startOfDay, endOfDay } from "date-fns"

export type ConvertedObraDTO = {
  obraId: number
  orcamentoId: number
  titulo: string
  cliente: string
  valorObra: number
  status: string
  dataFechamento: string | null
  obraUrl: string
}

export type UserPerformanceDTO = {
  userId: number
  userName: string
  email: string
  lastLoginAt: string | null
  orcamentosCriados: number
  orcamentosConvertidos: number
  taxaConversao: number // 0 a 100
  valorConvertido: number
  ticketMedio: number
  convertedObras: ConvertedObraDTO[]
}

export type GlobalPerformanceSummary = {
  totalOrcamentos: number
  totalConvertidos: number
  taxaConversaoGlobal: number
  faturamentoTotal: number
  ticketMedioGlobal: number
}

export type TeamPerformanceResult = {
  globalSummary: GlobalPerformanceSummary
  dailyBudgets: { date: string; count: number }[]
  usersPerformance: UserPerformanceDTO[]
}

/**
 * `data_criacao` de orçamento e obra é timestamp sem fuso gravado no horário de
 * Brasília. O app roda em America/Sao_Paulo, e o Prisma manda o Date em UTC, então
 * startOfDay(01/10) chegava ao banco como "01/10 03:00" e a janela ficava 3h deslocada.
 * Aqui o horário local vira o mesmo relógio "sem fuso" que está gravado.
 */
function toDbLocalTimestamp(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
}

export async function getTeamPerformance(
  startDate?: Date, 
  endDate?: Date, 
  uniquePerClient: boolean = false
): Promise<TeamPerformanceResult> {
  const baseDate = new Date()
  const startParam = startDate ? startOfDay(startDate) : startOfMonth(baseDate)
  const endParam = endDate ? endOfDay(endDate) : endOfMonth(baseDate)
  const dbStart = toDbLocalTimestamp(startParam)
  const dbEnd = toDbLocalTimestamp(endParam)

  // 1. Daily Budgets in the period
  let dailyBudgetsRaw
  if (uniquePerClient) {
    dailyBudgetsRaw = await prisma.$queryRaw<{ date: Date; count: number | bigint }[]>`
      SELECT DATE(data_criacao) AS date, COUNT(DISTINCT cliente_id) as count
      FROM orcamento
      WHERE excluido = false
        AND data_criacao >= ${dbStart}
        AND data_criacao <= ${dbEnd}
      GROUP BY DATE(data_criacao)
      ORDER BY date ASC
    `
  } else {
    dailyBudgetsRaw = await prisma.$queryRaw<{ date: Date; count: number | bigint }[]>`
      SELECT DATE(data_criacao) AS date, COUNT(*) as count
      FROM orcamento
      WHERE excluido = false
        AND data_criacao >= ${dbStart}
        AND data_criacao <= ${dbEnd}
      GROUP BY DATE(data_criacao)
      ORDER BY date ASC
    `
  }

  const dailyBudgets = dailyBudgetsRaw.map((row) => ({
    date: row.date.toISOString(),
    count: Number(row.count)
  }))

  // 2. Usuários: inclui inativos, para a venda de quem saiu continuar no total.
  // Quem não teve orçamento nem obra no período é filtrado no fim.
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" }
  })

  // 3. For each user, get stats
  let usersPerformance: UserPerformanceDTO[] = []

  let globalTotalOrcamentos = 0
  let globalTotalConvertidos = 0
  let globalFaturamento = 0

  for (const user of users) {
    // 3.1 Last Login
    const lastLog = await prisma.auditLog.findFirst({
      where: { user_id: user.id, action: "LOGIN" },
      orderBy: { created_at: "desc" },
      select: { created_at: true }
    })

    // 3.2 Budgets This Period
    const orcamentosRaw = await prisma.orcamento.findMany({
      where: {
        created_by: user.id,
        excluido: false,
        data_criacao: { gte: dbStart, lte: dbEnd }
      },
      select: {
        id: true,
        lancado_obra: true,
        cliente_id: true,
        obra: { select: { id: true } }
      },
      orderBy: [
        { data_criacao: "asc" },
        { id: "asc" }
      ]
    })

    let filteredOrcamentos = orcamentosRaw
    if (uniquePerClient) {
      const clientMap = new Map<number, (typeof orcamentosRaw)[number]>()
      for (const o of orcamentosRaw) {
        if (!clientMap.has(o.cliente_id)) {
          clientMap.set(o.cliente_id, o)
        } else {
          // Se o atual foi convertido, e o do mapa não, substitui pra ganhar a conversão
          const current = clientMap.get(o.cliente_id)
          const currentConverted = Boolean(current?.obra || current?.lancado_obra)
          const nextConverted = Boolean(o.obra || o.lancado_obra)

          if (nextConverted && !currentConverted) {
            clientMap.set(o.cliente_id, o)
          }
        }
      }
      filteredOrcamentos = Array.from(clientMap.values())
    }

    const orcamentosCriados = filteredOrcamentos.length

    // 3.3 Conversões: obras FECHADAS no período, creditadas a quem criou o orçamento,
    // mesmo que o orçamento seja de um mês anterior. Contar pelo mês do orçamento
    // jogava a venda para trás e o mês corrente sempre parecia fraco.
    const obrasFechadas = await prisma.obras.findMany({
      where: {
        data_criacao: { gte: dbStart, lte: dbEnd },
        orcamento: { created_by: user.id }
      },
      select: {
        id: true,
        titulo: true,
        valor_obra: true,
        status: true,
        data_criacao: true,
        orcamento_id: true,
        orcamento: { select: { titulo: true } },
        cliente: { select: { nome: true } }
      },
      orderBy: [{ data_criacao: "asc" }, { id: "asc" }]
    })
    const convertedObras = obrasFechadas.map((o) => ({
      obraId: o.id,
      orcamentoId: o.orcamento_id!,
      titulo: o.titulo || o.orcamento?.titulo || `Obra #${o.id}`,
      cliente: o.cliente?.nome || "Cliente não informado",
      valorObra: Number(o.valor_obra || 0),
      status: o.status,
      dataFechamento: o.data_criacao?.toISOString() ?? null,
      obraUrl: `/obras/${o.id}`
    }))
    const orcamentosConvertidos = convertedObras.length
    const taxaConversao = orcamentosCriados > 0 ? (orcamentosConvertidos / orcamentosCriados) * 100 : 0

    // Taxa = obras fechadas no período / orçamentos criados no período.
    const valorConvertido = convertedObras.reduce((total, obra) => total + obra.valorObra, 0)
    const ticketMedio = orcamentosConvertidos > 0 ? valorConvertido / orcamentosConvertidos : 0

    // Agrega ao global
    globalTotalOrcamentos += orcamentosCriados
    globalTotalConvertidos += orcamentosConvertidos
    globalFaturamento += valorConvertido

    usersPerformance.push({
      userId: user.id,
      userName: user.name,
      email: user.email,
      lastLoginAt: lastLog ? lastLog.created_at.toISOString() : null,
      orcamentosCriados,
      orcamentosConvertidos,
      taxaConversao,
      valorConvertido,
      ticketMedio,
      convertedObras
    })
  }

  // Só quem teve orçamento ou obra fechada no período
  usersPerformance = usersPerformance.filter(u => u.orcamentosCriados > 0 || u.orcamentosConvertidos > 0)
  usersPerformance.sort((a, b) => b.orcamentosCriados - a.orcamentosCriados)

  const taxaConversaoGlobal = globalTotalOrcamentos > 0 ? (globalTotalConvertidos / globalTotalOrcamentos) * 100 : 0
  const ticketMedioGlobal = globalTotalConvertidos > 0 ? globalFaturamento / globalTotalConvertidos : 0

  return {
    globalSummary: {
      totalOrcamentos: globalTotalOrcamentos,
      totalConvertidos: globalTotalConvertidos,
      taxaConversaoGlobal,
      faturamentoTotal: globalFaturamento,
      ticketMedioGlobal
    },
    dailyBudgets,
    usersPerformance
  }
}

