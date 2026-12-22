// Leitura dos números da retirada de lucro direto do banco.
// Recalcula sempre: sem cache, para refletir baixa, estorno ou lançamento novo na hora.

import { Prisma } from "@prisma/client"

import { fromDateOnlyDb, getTodayDateOnly, toDateOnlyValue } from "@/lib/date-only"
import { EXCLUDED_FINANCIAL_GROUP_NAMES } from "@/lib/financial/fixed-category-taxonomy"
import { prisma } from "@/lib/prisma"
import {
  calcularReservaObra,
  calcularSaldoObra,
  calcularTeto,
  calcularTotaisMes,
  fimDoMes,
  ordenarParaRetirada,
  somarMeses,
  type NumerosObra,
  type SaldoObra,
  type Teto,
  type TotaisMes,
} from "@/lib/retiradas/calculo"

type Db = Prisma.TransactionClient | typeof prisma

const ABERTOS = Prisma.sql`('Pendente', 'Parcial', 'Atrasado')`

function cents(value: unknown): number {
  if (value == null) return 0
  return Math.round(Number(value) * 100)
}

export const RETIRADA_PARAM_ID = 1

export const CATEGORIA_RETIRADA = "Retirada de Lucro"
export const GRUPO_RETIRADA = "Distribuição de Lucros"

/** Sem exigir categoria ativa: retirada antiga continua valendo se a categoria for desativada. */
const DA_CATEGORIA_RETIRADA = {
  nome: CATEGORIA_RETIRADA,
  categoria_pai: { nome: GRUPO_RETIRADA },
} satisfies Prisma.CategoriaWhereInput

export async function getDataCorte(db: Db = prisma): Promise<string> {
  const p = await db.fluxoCaixaParametro.findUnique({
    where: { id: RETIRADA_PARAM_ID },
    select: { retirada_data_corte: true },
  })
  // Sem data gravada, vale hoje: melhor esconder obra antiga do que mostrar lucro que já saiu.
  return fromDateOnlyDb(p?.retirada_data_corte) ?? getTodayDateOnly()
}

/** Data de corte como início do dia, no mesmo referencial de `obras.data_conclusao` (timestamp sem fuso). */
export function inicioDoDia(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`)
}

type LinhaNumeros = {
  obra_id: number
  recebido: Prisma.Decimal | null
  pago: Prisma.Decimal | null
  a_pagar: Prisma.Decimal | null
  a_receber: Prisma.Decimal | null
  retirado: Prisma.Decimal | null
}

/** Números brutos por obra, em uma ida ao banco. Ajustes vêm do fechamento. */
export async function lerNumerosObras(obraIds: number[], db: Db = prisma): Promise<Map<number, Omit<NumerosObra, "ajustesC">>> {
  const mapa = new Map<number, Omit<NumerosObra, "ajustesC">>()
  if (obraIds.length === 0) return mapa

  const ids = Prisma.join(obraIds)
  const linhas = await db.$queryRaw<LinhaNumeros[]>(Prisma.sql`
    WITH caixa AS (
      SELECT
        cc.obra_id,
        SUM(CASE WHEN l.tipo = 'Receita' THEN l.valor ELSE 0 END) AS recebido,
        SUM(CASE
              WHEN l.tipo = 'Despesa'
               AND COALESCE(pai.nome, cat.nome) NOT IN (${Prisma.join(EXCLUDED_FINANCIAL_GROUP_NAMES)})
              THEN l.valor ELSE 0
            END) AS pago
      FROM lancamentos l
      JOIN centros_custo cc ON cc.id = l.centro_custo_id
      JOIN categorias cat ON cat.id = l.categoria_id
      LEFT JOIN categorias pai ON pai.id = cat.categoria_pai_id
      WHERE cc.obra_id IN (${ids})
      GROUP BY cc.obra_id
    ),
    pagar AS (
      SELECT COALESCE(cp.obra_id, cc.obra_id) AS obra_id,
             SUM(cp.valor_total - cp.valor_pago) AS a_pagar
      FROM contas_pagar cp
      LEFT JOIN centros_custo cc ON cc.id = cp.centro_custo_id
      WHERE COALESCE(cp.obra_id, cc.obra_id) IN (${ids})
        AND cp.status IN ${ABERTOS}
        AND NOT EXISTS (SELECT 1 FROM retiradas r WHERE r.conta_pagar_id = cp.id)
      GROUP BY 1
    ),
    receber AS (
      SELECT COALESCE(cr.obra_id, cc.obra_id) AS obra_id,
             SUM(cr.valor_total - cr.valor_recebido) AS a_receber
      FROM contas_receber cr
      LEFT JOIN centros_custo cc ON cc.id = cr.centro_custo_id
      WHERE COALESCE(cr.obra_id, cc.obra_id) IN (${ids})
        AND cr.status IN ${ABERTOS}
      GROUP BY 1
    ),
    retirado AS (
      SELECT ri.obra_id, SUM(ri.valor) AS retirado
      FROM retirada_itens ri
      JOIN retiradas r ON r.id = ri.retirada_id
      JOIN contas_pagar cp ON cp.id = r.conta_pagar_id
      WHERE ri.obra_id IN (${ids}) AND cp.status <> 'Cancelado'
      GROUP BY ri.obra_id
    )
    SELECT o.id AS obra_id, caixa.recebido, caixa.pago, pagar.a_pagar, receber.a_receber, retirado.retirado
    FROM obras o
    LEFT JOIN caixa ON caixa.obra_id = o.id
    LEFT JOIN pagar ON pagar.obra_id = o.id
    LEFT JOIN receber ON receber.obra_id = o.id
    LEFT JOIN retirado ON retirado.obra_id = o.id
    WHERE o.id IN (${ids})
  `)

  for (const l of linhas) {
    mapa.set(Number(l.obra_id), {
      recebidoC: cents(l.recebido),
      pagoC: cents(l.pago),
      aPagarAbertoC: cents(l.a_pagar),
      aReceberAbertoC: cents(l.a_receber),
      retiradoC: cents(l.retirado),
    })
  }
  return mapa
}

export type ObraPainel = {
  obraId: number
  titulo: string
  cliente: string
  dataConclusao: string | null
  status: string
  finalizada: boolean
  fechada: boolean
  fechadoEm: string | null
  reaberta: boolean
  incluidaManual: boolean
  saldo: SaldoObra
  aPagarAbertoC: number
  aReceberAbertoC: number
  /** Contas a pagar da obra em aberto: já descontadas do lucro. */
  contasPagarAbertas: number
  /** Contas a receber da obra em aberto: são elas que travam lucro. */
  contasReceberAbertas: number
}

export type PainelRetiradas = {
  dataCorte: string
  teto: Teto
  hoje: string
  /** Obras ainda não finalizadas com dinheiro movimentado: explicam a reserva do teto. */
  emAndamento: ObraEmAndamento[]
  /** Média das despesas fora de obra nos últimos 3 meses fechados. Só aviso: não entra no teto. */
  despesaFixaMediaC: number
  liberadas: ObraPainel[]
  semFechamento: ObraPainel[]
  semSaldo: ObraPainel[]
  /** Fechadas que voltaram de FINALIZADO ou foram reabertas. */
  atencao: ObraPainel[]
  /** Fechadas com retirada acima do lucro. */
  retiradoAcima: ObraPainel[]
  /** Retiradas do próprio dono ainda sem baixa, de qualquer vencimento. */
  retiradasAPagarC: number
  recorrentesSemParcelaNoMes: number
  /** Retiradas já pagas, desde a data de corte, que ainda não foram ligadas a obra nenhuma. */
  pagasSemObra: RetiradaSemObra[]
}

export type RetiradaSemObra = { contaPagarId: number; descricao: string; valorC: number; pagaEm: string | null }

/**
 * Contas de retirada pagas que o painel não enxerga: foram lançadas direto em contas a pagar.
 * As anteriores ao corte ficam de fora: são de obras que o painel também não mostra.
 */
async function lerPagasSemObra(corte: Date): Promise<RetiradaSemObra[]> {
  const contas = await prisma.contaPagar.findMany({
    where: { status: "PAGO", retirada: { is: null }, categoria: DA_CATEGORIA_RETIRADA, data_pagamento: { gte: corte } },
    orderBy: [{ data_pagamento: "asc" }, { id: "asc" }],
    select: { id: true, descricao: true, valor_total: true, data_pagamento: true },
  })
  return contas.map((c) => ({
    contaPagarId: c.id,
    descricao: c.descricao,
    valorC: cents(c.valor_total),
    pagaEm: fromDateOnlyDb(c.data_pagamento),
  }))
}

export async function lerPainel(): Promise<PainelRetiradas> {
  const dataCorte = await getDataCorte()
  const corte = inicioDoDia(dataCorte)

  const obras = await prisma.obras.findMany({
    where: {
      OR: [
        { status: "FINALIZADO", data_conclusao: { gte: corte } },
        { retirada_incluida_em: { not: null } },
        { fechamento: { isNot: null } },
      ],
    },
    select: {
      id: true,
      titulo: true,
      status: true,
      data_conclusao: true,
      retirada_incluida_em: true,
      cliente: { select: { nome: true } },
      fechamento: {
        select: { ajuste_reserva: true, ajuste_imposto: true, fechado_em: true, reaberto_em: true },
      },
    },
  })

  const numeros = await lerNumerosObras(obras.map((o) => o.id))
  const contas = await contarContasAbertas(obras.map((o) => o.id))

  const linhas: ObraPainel[] = obras.map((o) => {
    const n = numeros.get(o.id) ?? { recebidoC: 0, pagoC: 0, aPagarAbertoC: 0, aReceberAbertoC: 0, retiradoC: 0 }
    const f = o.fechamento
    const fechadaValida = Boolean(f && !f.reaberto_em)
    const ajustesC = f ? cents(f.ajuste_reserva) + cents(f.ajuste_imposto) : 0
    const saldo = calcularSaldoObra({ ...n, ajustesC })
    return {
      obraId: o.id,
      titulo: o.titulo || `Obra #${o.id}`,
      cliente: o.cliente?.nome ?? "",
      dataConclusao: o.data_conclusao ? o.data_conclusao.toISOString().slice(0, 10) : null,
      status: o.status,
      finalizada: o.status === "FINALIZADO",
      fechada: fechadaValida,
      fechadoEm: f?.fechado_em ? f.fechado_em.toISOString() : null,
      reaberta: Boolean(f?.reaberto_em),
      incluidaManual: Boolean(o.retirada_incluida_em),
      saldo,
      aPagarAbertoC: n.aPagarAbertoC,
      aReceberAbertoC: n.aReceberAbertoC,
      contasPagarAbertas: contas.get(o.id)?.pagar ?? 0,
      contasReceberAbertas: contas.get(o.id)?.receber ?? 0,
    }
  })

  const ordenar = (lista: ObraPainel[]) =>
    ordenarParaRetirada(lista.map((l) => ({ ...l, disponivelC: l.saldo.disponivelC })))

  // Só conta como liberada a obra fechada E ainda finalizada.
  const ativa = (l: ObraPainel) => l.fechada && l.finalizada
  const liberadas = ordenar(linhas.filter((l) => ativa(l) && l.saldo.disponivelC > 0))
  const semSaldo = ordenar(linhas.filter((l) => ativa(l) && l.saldo.disponivelC <= 0))
  const semFechamento = ordenar(linhas.filter((l) => l.finalizada && !l.fechada))
  const atencao = ordenar(linhas.filter((l) => !l.finalizada && (l.fechada || l.reaberta)))
  const retiradoAcima = ordenar(linhas.filter((l) => l.saldo.retiradoAcimaC > 0))

  const disponivelObrasC = liberadas.reduce((s, l) => s + l.saldo.disponivelC, 0)
  const hoje = getTodayDateOnly()
  const dinheiro = await lerDinheiroDaGd()
  const teto = calcularTeto({ ...dinheiro, disponivelObrasC })

  return {
    dataCorte,
    teto,
    hoje,
    emAndamento: dinheiro.obras,
    despesaFixaMediaC: await lerDespesaFixaMedia(hoje),
    liberadas,
    semFechamento,
    semSaldo,
    atencao,
    retiradoAcima,
    retiradasAPagarC: dinheiro.retiradasAPagarC,
    recorrentesSemParcelaNoMes: await contarRecorrentesSemParcelaNoMes(hoje, fimDoMes(hoje)),
    pagasSemObra: await lerPagasSemObra(corte),
  }
}

async function contarContasAbertas(obraIds: number[]): Promise<Map<number, { pagar: number; receber: number }>> {
  const mapa = new Map<number, { pagar: number; receber: number }>()
  if (obraIds.length === 0) return mapa
  const ids = Prisma.join(obraIds)
  const linhas = await prisma.$queryRaw<{ obra_id: number; pagar: bigint; receber: bigint }[]>(Prisma.sql`
    SELECT obra_id,
           COUNT(*) FILTER (WHERE tipo = 'pagar') AS pagar,
           COUNT(*) FILTER (WHERE tipo = 'receber') AS receber
    FROM (
      SELECT COALESCE(cp.obra_id, cc.obra_id) AS obra_id, 'pagar' AS tipo
      FROM contas_pagar cp LEFT JOIN centros_custo cc ON cc.id = cp.centro_custo_id
      WHERE COALESCE(cp.obra_id, cc.obra_id) IN (${ids}) AND cp.status IN ${ABERTOS}
        AND NOT EXISTS (SELECT 1 FROM retiradas r WHERE r.conta_pagar_id = cp.id)
      UNION ALL
      SELECT COALESCE(cr.obra_id, cc.obra_id), 'receber'
      FROM contas_receber cr LEFT JOIN centros_custo cc ON cc.id = cr.centro_custo_id
      WHERE COALESCE(cr.obra_id, cc.obra_id) IN (${ids}) AND cr.status IN ${ABERTOS}
    ) x GROUP BY obra_id
  `)
  for (const l of linhas) mapa.set(Number(l.obra_id), { pagar: Number(l.pagar), receber: Number(l.receber) })
  return mapa
}

export type ObraEmAndamento = { obraId: number; titulo: string; recebidoC: number; pagoC: number; reservaC: number }

/**
 * Separa o dinheiro da GD do dinheiro das obras em andamento (R3 da spec).
 * As contas dessas obras não são descontadas à parte: saem da reserva ou da quitação do cliente.
 */
export async function lerDinheiroDaGd(db: Db = prisma) {
  const caixa = await db.contasBancaria.aggregate({ _sum: { saldo_atual: true }, where: { ativo: true } })
  const andamento = await db.obras.findMany({
    where: { status: { not: "FINALIZADO" } },
    select: { id: true, titulo: true },
    orderBy: { id: "asc" },
  })
  const numeros = await lerNumerosObras(andamento.map((o) => o.id), db)
  const obras: ObraEmAndamento[] = andamento
    .map((o) => {
      const n = numeros.get(o.id)!
      return {
        obraId: o.id,
        titulo: o.titulo || `Obra #${o.id}`,
        recebidoC: n.recebidoC,
        pagoC: n.pagoC,
        reservaC: calcularReservaObra(n),
      }
    })
    .filter((o) => o.recebidoC !== 0 || o.pagoC !== 0 || o.reservaC !== 0)

  // Sem filtro de vencimento de propósito: conta que ficasse de fora derrubaria o teto ao ser paga.
  const [linha] = await db.$queryRaw<{ total: Prisma.Decimal | null; retiradas: Prisma.Decimal | null }[]>(Prisma.sql`
    SELECT SUM(cp.valor_total - cp.valor_pago) AS total,
           SUM(cp.valor_total - cp.valor_pago)
             FILTER (WHERE EXISTS (SELECT 1 FROM retiradas r WHERE r.conta_pagar_id = cp.id)) AS retiradas
    FROM contas_pagar cp
    LEFT JOIN centros_custo cc ON cc.id = cp.centro_custo_id
    LEFT JOIN obras o ON o.id = COALESCE(cp.obra_id, cc.obra_id)
    WHERE cp.status IN ${ABERTOS} AND (o.id IS NULL OR o.status = 'Finalizado')
  `)
  return {
    caixaC: cents(caixa._sum.saldo_atual),
    obras,
    /** Com sinal: quem adiantou compensa quem tem sobra. */
    reservaObrasC: obras.reduce((s, o) => s + o.reservaC, 0),
    /** Contas abertas fora das obras em andamento, retiradas incluídas. */
    outrasContasC: cents(linha?.total),
    retiradasAPagarC: cents(linha?.retiradas),
  }
}

/** Média mensal do que sai fora de obra (marketing, contador, imposto), sem retiradas e transferências. */
async function lerDespesaFixaMedia(hoje: string): Promise<number> {
  const fim = `${hoje.slice(0, 7)}-01`
  const inicio = `${somarMeses(hoje.slice(0, 7), -3)}-01`
  const [linha] = await prisma.$queryRaw<{ media: Prisma.Decimal | null }[]>(Prisma.sql`
    SELECT SUM(l.valor) / 3 AS media
    FROM lancamentos l
    JOIN categorias cat ON cat.id = l.categoria_id
    LEFT JOIN categorias pai ON pai.id = cat.categoria_pai_id
    LEFT JOIN centros_custo cc ON cc.id = l.centro_custo_id
    WHERE l.tipo = 'Despesa' AND cc.obra_id IS NULL AND l.transferencia_id IS NULL
      AND COALESCE(pai.nome, cat.nome) NOT IN (${Prisma.join(EXCLUDED_FINANCIAL_GROUP_NAMES)})
      AND l.data_lancamento >= ${inicio}::date AND l.data_lancamento < ${fim}::date
  `)
  return cents(linha?.media)
}

/** Contas recorrentes que ainda não têm a parcela deste mês lançada. */
async function contarRecorrentesSemParcelaNoMes(hoje: string, fim: string): Promise<number> {
  const inicio = `${hoje.slice(0, 7)}-01`
  const [linha] = await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
    SELECT COUNT(DISTINCT descricao) AS n
    FROM contas_pagar cp
    WHERE cp.recorrente = true AND cp.frequencia = 'Mensal' AND cp.status <> 'Cancelado'
      AND cp.data_vencimento < ${inicio}::date
      AND NOT EXISTS (
        SELECT 1 FROM contas_pagar m
        WHERE m.recorrente = true AND m.descricao = cp.descricao
          AND m.data_vencimento BETWEEN ${inicio}::date AND ${fim}::date
      )
      AND cp.data_vencimento >= (${inicio}::date - INTERVAL '2 months')
  `)
  return Number(linha?.n ?? 0)
}

export type DetalheFechamento = Awaited<ReturnType<typeof lerDetalheFechamento>>

/** Tudo que a tela "Fechar financeiro" precisa: números, contas abertas e alertas. */
export async function lerDetalheFechamento(obraId: number) {
  const obra = await prisma.obras.findUnique({
    where: { id: obraId },
    select: {
      id: true,
      titulo: true,
      status: true,
      data_conclusao: true,
      cliente: { select: { nome: true } },
      budget_snapshot: true,
      fechamento: true,
    },
  })
  if (!obra) return null

  const n = (await lerNumerosObras([obraId])).get(obraId)!
  const f = obra.fechamento && !obra.fechamento.reaberto_em ? obra.fechamento : null
  const ajustesC = f ? cents(f.ajuste_reserva) + cents(f.ajuste_imposto) : 0
  const saldo = calcularSaldoObra({ ...n, ajustesC })

  const [pagar, receber, pedidos, contasSemCentro] = await Promise.all([
    prisma.$queryRaw<{ id: number; descricao: string; saldo: Prisma.Decimal; data_vencimento: Date }[]>(Prisma.sql`
      SELECT cp.id, cp.descricao, (cp.valor_total - cp.valor_pago) AS saldo, cp.data_vencimento
      FROM contas_pagar cp LEFT JOIN centros_custo cc ON cc.id = cp.centro_custo_id
      WHERE COALESCE(cp.obra_id, cc.obra_id) = ${obraId} AND cp.status IN ${ABERTOS}
        AND NOT EXISTS (SELECT 1 FROM retiradas r WHERE r.conta_pagar_id = cp.id)
      ORDER BY cp.data_vencimento
    `),
    prisma.$queryRaw<{ id: number; descricao: string; saldo: Prisma.Decimal; data_vencimento: Date }[]>(Prisma.sql`
      SELECT cr.id, cr.descricao, (cr.valor_total - cr.valor_recebido) AS saldo, cr.data_vencimento
      FROM contas_receber cr LEFT JOIN centros_custo cc ON cc.id = cr.centro_custo_id
      WHERE COALESCE(cr.obra_id, cc.obra_id) = ${obraId} AND cr.status IN ${ABERTOS}
      ORDER BY cr.data_vencimento
    `),
    prisma.pedido_compra.findMany({
      where: {
        obra_id: obraId,
        status: { notIn: ["RASCUNHO", "CANCELADO"] },
        OR: [{ financeiro_integracao_status: "NAO_INTEGRADO" }, { status: { not: "ENTREGUE" } }],
      },
      select: { id: true, categoria: true, status: true, financeiro_integracao_status: true },
    }),
    prisma.contaPagar.count({
      where: { obra_id: obraId, centro_custo_id: null, status: { notIn: ["CANCELADO"] } },
    }),
  ])

  const s = obra.budget_snapshot
  const lucroPrevistoC = s
    ? cents(s.receita_orcada) -
      [
        s.mao_de_obra_orcada,
        s.materiais_previsto,
        s.madeira_previsto,
        s.telha_previsto,
        s.andaime_previsto,
        s.comissao_previsto,
        s.frete_previsto,
        s.empresa_ps_previsto,
        s.empresa_gd_previsto,
        s.taxa_cartao_previsto,
      ].reduce((acc, v) => acc + cents(v), 0)
    : null

  const alertas: { tipo: string; texto: string; href?: string }[] = []
  for (const p of pedidos) {
    alertas.push({
      tipo: "pedido",
      texto:
        p.financeiro_integracao_status === "NAO_INTEGRADO"
          ? `Pedido #${p.id} (${p.categoria.toLowerCase()}) não foi lançado no financeiro. O custo dele pode estar faltando.`
          : `Pedido #${p.id} (${p.categoria.toLowerCase()}) ainda não foi entregue.`,
      href: `/pedido_compra/ver/${p.id}`,
    })
  }
  if (contasSemCentro > 0) {
    alertas.push({
      tipo: "centro",
      texto: `${contasSemCentro} conta(s) a pagar da obra sem centro de custo. Quando forem pagas, não entram no custo da obra.`,
      href: `/contas-pagar?search=${encodeURIComponent(obra.titulo ?? "")}`,
    })
  }
  if (n.recebidoC === 0 && n.aReceberAbertoC === 0) {
    alertas.push({
      tipo: "sem-receita",
      texto: "Nenhuma receita lançada nesta obra. Confira se os recebimentos estão no centro de custo dela.",
    })
  }
  if (n.pagoC === 0 && n.aPagarAbertoC === 0) {
    alertas.push({
      tipo: "sem-custo",
      texto: "Nenhum custo lançado nesta obra. Confira se os pagamentos estão no centro de custo dela.",
    })
  }
  if (saldo.lucroC < 0) {
    alertas.push({ tipo: "prejuizo", texto: "Esta obra deu prejuízo. Nada a retirar." })
  }
  if (lucroPrevistoC != null && lucroPrevistoC > 0 && saldo.lucroC > lucroPrevistoC * 2) {
    alertas.push({ tipo: "acima", texto: "Lucro bem acima do previsto no orçamento. Confira se faltam custos lançados." })
  }
  if (!s) {
    alertas.push({ tipo: "sem-previsto", texto: "Obra sem previsto do orçamento: dá para fechar, mas sem comparação." })
  }

  return {
    obraId: obra.id,
    titulo: obra.titulo || `Obra #${obra.id}`,
    cliente: obra.cliente?.nome ?? "",
    status: obra.status,
    finalizada: obra.status === "FINALIZADO",
    dataConclusao: obra.data_conclusao ? obra.data_conclusao.toISOString().slice(0, 10) : null,
    fechada: Boolean(f),
    fechamento: obra.fechamento
      ? {
          fechadoEm: obra.fechamento.fechado_em.toISOString(),
          reabertoEm: obra.fechamento.reaberto_em?.toISOString() ?? null,
          reservaC: cents(obra.fechamento.ajuste_reserva),
          impostoC: cents(obra.fechamento.ajuste_imposto),
          motivo: obra.fechamento.ajuste_motivo,
        }
      : null,
    numeros: n,
    saldo,
    lucroPrevistoC,
    contasPagar: pagar.map((c) => ({ id: c.id, descricao: c.descricao, saldoC: cents(c.saldo), vencimento: fromDateOnlyDb(c.data_vencimento) })),
    contasReceber: receber.map((c) => ({ id: c.id, descricao: c.descricao, saldoC: cents(c.saldo), vencimento: fromDateOnlyDb(c.data_vencimento) })),
    alertas,
  }
}

export type RetiradaHistorico = {
  id: number
  criadoEm: string
  valorC: number
  contaPagarId: number
  contaStatus: string
  contaVencimento: string | null
  pagaEm: string | null
  /** Conta lançada direto em contas a pagar e ligada às obras depois de paga. */
  vinculada: boolean
  obras: { obraId: number; titulo: string; valorC: number }[]
}

export async function lerHistorico(limite = 50): Promise<RetiradaHistorico[]> {
  const rs = await prisma.retirada.findMany({
    orderBy: { criado_em: "desc" },
    take: limite,
    include: {
      conta_pagar: { select: { id: true, status: true, data_vencimento: true, data_pagamento: true, auto_gerado: true } },
      itens: { include: { obra: { select: { id: true, titulo: true } } } },
    },
  })
  return rs.map((r) => ({
    id: r.id,
    // Dia local: em UTC, o que é feito à noite apareceria como do dia seguinte.
    criadoEm: toDateOnlyValue(r.criado_em)!,
    valorC: cents(r.valor_total),
    contaPagarId: r.conta_pagar.id,
    contaStatus: r.conta_pagar.status,
    contaVencimento: fromDateOnlyDb(r.conta_pagar.data_vencimento),
    pagaEm: fromDateOnlyDb(r.conta_pagar.data_pagamento),
    vinculada: !r.conta_pagar.auto_gerado,
    obras: r.itens.map((i) => ({ obraId: i.obra_id, titulo: i.obra.titulo || `Obra #${i.obra_id}`, valorC: cents(i.valor) })),
  }))
}

export type ObraDoMes = {
  obraId: number
  titulo: string
  cliente: string
  dataConclusao: string
  lucroC: number
  /** Parte do lucro que ainda depende de recebimento. */
  travadoC: number
}

export type RetiradaDoMes = {
  lancamentoId: number
  data: string
  descricao: string
  valorC: number
  contaPagarId: number | null
  /** Obras de onde o dinheiro saiu; vazio quando ninguém ligou ainda. */
  obras: { obraId: number; titulo: string }[]
  /** Preenchido quando a conta está paga e ainda dá para ligar às obras. */
  semObra: RetiradaSemObra | null
}

export type ResumoMes = { mes: string; totais: TotaisMes; obras: ObraDoMes[]; retiradas: RetiradaDoMes[] }

/**
 * Lucro das obras concluídas no mês contra o que saiu de retirada no mês.
 * A retirada conta pela data da baixa, ligada a obra ou não.
 */
export async function lerResumoMes(mes: string): Promise<ResumoMes> {
  // Início do dia em UTC serve aos dois: `data_conclusao` é gravada ao meio-dia UTC
  // e `data_lancamento` é só data.
  const periodo = { gte: inicioDoDia(`${mes}-01`), lt: inicioDoDia(`${somarMeses(mes, 1)}-01`) }

  const [obras, lancamentos] = await Promise.all([
    prisma.obras.findMany({
      where: { status: "FINALIZADO", data_conclusao: periodo },
      orderBy: [{ data_conclusao: "asc" }, { id: "asc" }],
      select: {
        id: true,
        titulo: true,
        data_conclusao: true,
        cliente: { select: { nome: true } },
        fechamento: { select: { ajuste_reserva: true, ajuste_imposto: true } },
      },
    }),
    prisma.lancamento.findMany({
      where: { tipo: "DESPESA", categoria: DA_CATEGORIA_RETIRADA, data_lancamento: periodo },
      orderBy: [{ data_lancamento: "asc" }, { id: "asc" }],
      select: {
        id: true,
        descricao: true,
        valor: true,
        data_lancamento: true,
        conta_pagar: {
          select: {
            id: true,
            descricao: true,
            status: true,
            valor_total: true,
            data_pagamento: true,
            categoria: { select: { nome: true, categoria_pai: { select: { nome: true } } } },
            retirada: { select: { itens: { select: { obra: { select: { id: true, titulo: true } } } } } },
          },
        },
      },
    }),
  ])

  const numeros = await lerNumerosObras(obras.map((o) => o.id))
  const linhasObras: ObraDoMes[] = obras.map((o) => {
    const f = o.fechamento
    const saldo = calcularSaldoObra({
      ...numeros.get(o.id)!,
      ajustesC: f ? cents(f.ajuste_reserva) + cents(f.ajuste_imposto) : 0,
    })
    return {
      obraId: o.id,
      titulo: o.titulo || `Obra #${o.id}`,
      cliente: o.cliente?.nome ?? "",
      dataConclusao: o.data_conclusao!.toISOString().slice(0, 10),
      lucroC: saldo.lucroC,
      travadoC: saldo.travadoC,
    }
  })

  const linhasRetiradas: RetiradaDoMes[] = lancamentos.map((l) => {
    const conta = l.conta_pagar
    const podeLigar =
      conta != null &&
      conta.status === "PAGO" &&
      !conta.retirada &&
      conta.categoria.nome === CATEGORIA_RETIRADA &&
      conta.categoria.categoria_pai?.nome === GRUPO_RETIRADA
    return {
      lancamentoId: l.id,
      data: fromDateOnlyDb(l.data_lancamento)!,
      descricao: conta?.descricao ?? l.descricao,
      valorC: cents(l.valor),
      contaPagarId: conta?.id ?? null,
      obras: (conta?.retirada?.itens ?? []).map((i) => ({ obraId: i.obra.id, titulo: i.obra.titulo || `Obra #${i.obra.id}` })),
      semObra: podeLigar
        ? {
            contaPagarId: conta.id,
            descricao: conta.descricao,
            valorC: cents(conta.valor_total),
            pagaEm: fromDateOnlyDb(conta.data_pagamento),
          }
        : null,
    }
  })

  return {
    mes,
    totais: calcularTotaisMes(
      linhasObras.map((o) => o.lucroC),
      linhasRetiradas.map((r) => r.valorC)
    ),
    obras: linhasObras,
    retiradas: linhasRetiradas,
  }
}
