import { Prisma } from "@prisma/client"

import { ACRESCIMO_ORIGEM_PREFIXO } from "@/app/obras/lib/acrescimos"
import { getTodayDateOnly } from "@/lib/date-only"
import { EXCLUDED_FINANCIAL_GROUP_NAMES } from "@/lib/financial/fixed-category-taxonomy"
import { prisma } from "@/lib/prisma"
import {
  calcularContador,
  calcularCentenas,
  mesesFaltando,
  montarSerie,
  type ContadorMilhaoDTO,
  type MesFaturamento,
} from "@/lib/marcos/contador-milhao"
import { HISTORICO_FATURAMENTO, INICIO_CADASTRO_COMPLETO, INICIO_GD } from "@/lib/marcos/historico-faturamento"

type LinhaMes = {
  mes: string
  faturamento: number
  lucro: number
  obras: number
  obras_finalizadas: number
  receita_finalizadas: number
}

/**
 * Faturamento por mês: a obra entra com o `valor_obra` no mês da `data_criacao`
 * (a mesma regra do relatório de vendas), tirando os acréscimos, que entram no
 * mês em que foram lançados. Venda de novembro conta em novembro, e um milhão
 * já fechado não muda depois. O lucro é o das obras já finalizadas: o que
 * entrou no centro de custo da obra menos o que saiu dele, como no Orçado vs
 * Realizado.
 */
async function apurarMesesDoSistema(): Promise<LinhaMes[]> {
  const desde = `${INICIO_CADASTRO_COMPLETO}-01`
  const origemAcrescimo = `${ACRESCIMO_ORIGEM_PREFIXO}-%`
  return prisma.$queryRaw<LinhaMes[]>(Prisma.sql`
    WITH acrescimos AS (
      SELECT cr.obra_id, cr.data_emissao, cr.valor_total
      FROM contas_receber cr
      WHERE cr.obra_id IS NOT NULL
        AND cr.origem_obra_tipo LIKE ${origemAcrescimo}
        AND cr.status <> 'Cancelado'
    ),
    acrescimo_obra AS (
      SELECT obra_id, SUM(valor_total) AS valor
      FROM acrescimos
      GROUP BY obra_id
    ),
    resultado_obra AS (
      SELECT
        cc.obra_id,
        SUM(CASE WHEN l.tipo = 'Receita' THEN l.valor ELSE 0 END) AS receita,
        SUM(CASE
              WHEN l.tipo = 'Despesa'
               AND COALESCE(pai.nome, cat.nome) NOT IN (${Prisma.join(EXCLUDED_FINANCIAL_GROUP_NAMES)})
              THEN l.valor ELSE 0
            END) AS custo
      FROM lancamentos l
      INNER JOIN centros_custo cc ON cc.id = l.centro_custo_id
      INNER JOIN categorias cat ON cat.id = l.categoria_id
      LEFT JOIN categorias pai ON pai.id = cat.categoria_pai_id
      WHERE cc.obra_id IS NOT NULL
      GROUP BY cc.obra_id
    ),
    por_mes AS (
      SELECT
        to_char(o.data_criacao, 'YYYY-MM') AS mes,
        o.valor_obra - COALESCE(a.valor, 0) AS faturamento,
        CASE WHEN o.status = 'Finalizado' THEN r.receita - r.custo END AS lucro,
        1 AS obras,
        CASE WHEN o.status = 'Finalizado' THEN 1 ELSE 0 END AS obras_finalizadas,
        CASE WHEN o.status = 'Finalizado' THEN r.receita END AS receita_finalizadas
      FROM obras o
      LEFT JOIN resultado_obra r ON r.obra_id = o.id
      LEFT JOIN acrescimo_obra a ON a.obra_id = o.id
      WHERE o.data_criacao >= ${desde}::date
      UNION ALL
      -- Acréscimo de obra aberta antes do corte também entra: é venda nova.
      SELECT to_char(ac.data_emissao, 'YYYY-MM'), ac.valor_total, NULL, 0, 0, NULL
      FROM acrescimos ac
      WHERE ac.data_emissao >= ${desde}::date
    )
    SELECT
      mes,
      COALESCE(SUM(faturamento), 0)::float AS faturamento,
      COALESCE(SUM(lucro), 0)::float AS lucro,
      SUM(obras)::int AS obras,
      SUM(obras_finalizadas)::int AS obras_finalizadas,
      COALESCE(SUM(receita_finalizadas), 0)::float AS receita_finalizadas
    FROM por_mes
    GROUP BY 1
    ORDER BY 1
  `)
}

export async function getContadorMilhaoDB(): Promise<ContadorMilhaoDTO> {
  const linhas = await apurarMesesDoSistema()
  const sistema: MesFaturamento[] = linhas.map((linha) => ({
    mes: linha.mes,
    faturamento: Number(linha.faturamento),
    lucro: Number(linha.lucro),
  }))

  const historicoFaltando = mesesFaltando(HISTORICO_FATURAMENTO, INICIO_GD, INICIO_CADASTRO_COMPLETO)
  const completo = historicoFaltando.length === 0
  // Histórico pela metade daria milhão e recorde errados: só entra inteiro.
  const serie = completo ? montarSerie(HISTORICO_FATURAMENTO, sistema, INICIO_CADASTRO_COMPLETO) : sistema
  const mesAtual = getTodayDateOnly().slice(0, 7)

  const centenas = calcularCentenas(linhas, INICIO_CADASTRO_COMPLETO, mesAtual)
  const somar = (campo: "lucro" | "receita_finalizadas" | "obras_finalizadas") =>
    Math.round(linhas.reduce((soma, linha) => soma + Number(linha[campo]) * 100, 0)) / 100

  return {
    ...calcularContador(serie, mesAtual),
    mesAtual,
    completo,
    historicoFaltando,
    obrasNoSistema: centenas.total,
    centenas,
    lucroFinalizadas: {
      total: somar("lucro"),
      receita: somar("receita_finalizadas"),
      obras: somar("obras_finalizadas"),
      desde: INICIO_CADASTRO_COMPLETO,
    },
  }
}
