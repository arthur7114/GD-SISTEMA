import { IntegracaoFinanceiraStatus, ObraStatus, Prisma, StatusFinanceiro } from "@prisma/client"
import { z } from "zod"

import { calculatePedidoAmount } from "@/actions/pedido_compra/manage-finance-integration"
import { fromDateOnlyDb } from "@/lib/date-only"
import { calculateAmortizedAmount } from "@/lib/financial/money"
import { type Balde, baldeDoLancamento, grupoDaCategoria, round2 } from "@/lib/mcp/classificacao"
import { McpToolError, requireModule } from "@/lib/mcp/context"
import { MODULO_FINANCEIRO, type Toolkit } from "@/lib/mcp/toolkit"
import { prisma } from "@/lib/prisma"

const MODULO_OBRAS = { key: "obras", label: "Obras" }
const MODULO_ORCAMENTO = { key: "orcamento", label: "Orçamentos" }

const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
const zMes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use AAAA-MM")
const DAY_MS = 86_400_000

/**
 * Fechamento = orcamento.lancado_obra_em (quando o orçamento virou obra). obras.data_criacao veio de
 * backfill com hora fixa e diverge; não serve para recorte. Antes de jul/2026 faltam obras no cadastro
 * (fechadas fora do sistema), então vendas anteriores a isso saem menores que a realidade.
 */
const CADASTRO_OBRAS_COMPLETO_DESDE = "2026-07"
const avisoCadastro = (de?: string) =>
  !de || de.slice(0, 7) < CADASTRO_OBRAS_COMPLETO_DESDE
    ? `O cadastro de obras só está completo a partir de ${CADASTRO_OBRAS_COMPLETO_DESDE}; antes disso faltam obras fechadas fora do sistema e os totais de venda saem menores que a realidade.`
    : undefined
const carimbo = () => new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"

const STATUS_OBRA = Object.keys(ObraStatus) as [keyof typeof ObraStatus, ...(keyof typeof ObraStatus)[]]

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`)
const fimDoDia = (iso: string) => new Date(`${iso}T23:59:59.999Z`)
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const diasEntre = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY_MS)
const mediana = (xs: number[]) => {
  if (xs.length === 0) return null
  const s = [...xs].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pct = (parte: number, todo: number) => (todo > 0 ? round2((parte / todo) * 100) : null)

/** Último dia do mês AAAA-MM, como AAAA-MM-DD. */
function fimDoMes(mes: string) {
  const [y, m] = mes.split("-").map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}
function mesesEntre(de: string, ate: string) {
  const out: string[] = []
  let [y, m] = de.split("-").map(Number)
  const [yf, mf] = ate.split("-").map(Number)
  while (y < yf || (y === yf && m <= mf)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`)
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return out
}

/** Antes de mai/2026 menos de 90% do custo direto tinha obra; margem por obra só vale daí em diante. */
const VINCULO_CUSTO_CONFIAVEL_DESDE = "2026-05"

function filtroFechamento(de?: string, ate?: string): Prisma.obrasWhereInput {
  return {
    orcamento: {
      lancado_obra_em: { ...(de ? { gte: dia(de) } : {}), ...(ate ? { lte: fimDoDia(ate) } : {}) },
    },
  }
}

/** Obra de um lançamento: pelo centro de custo da obra ou pela conta vinculada. */
const LANCAMENTO_SELECT = {
  id: true, tipo: true, valor: true, data_lancamento: true, data_competencia: true, transferencia_id: true,
  categoria: { select: { nome: true, categoria_pai: { select: { nome: true } } } },
  centro_custo: { select: { obra_id: true } },
  conta_pagar: { select: { obra_id: true } },
  conta_receber: { select: { obra_id: true } },
} satisfies Prisma.LancamentoSelect

type LancamentoRow = Prisma.LancamentoGetPayload<{ select: typeof LANCAMENTO_SELECT }>

function obraDoLancamento(l: LancamentoRow) {
  return l.centro_custo?.obra_id ?? l.conta_pagar?.obra_id ?? l.conta_receber?.obra_id ?? null
}

/** Valor com sinal dentro do balde: estorno (tipo oposto ao do balde) reduz o total. */
function valorNoBalde(l: LancamentoRow, balde: Balde) {
  const v = Number(l.valor)
  if (balde === "receita") return l.tipo === "RECEITA" ? v : -v
  return l.tipo === "DESPESA" ? v : -v
}

export function registerGestao({ ctx, read }: Toolkit) {
  read(
    "listar_obras",
    {
      title: "Listar obras fechadas (vendas)",
      description:
        "Obras fechadas num período, com preço de contrato, cliente, cidade, tipo, status e datas (fechamento, início, prazo, conclusão), mais os dias do primeiro orçamento do cliente e do orçamento final até fechar. Devolve totais: quantidade, valor contratado, ticket médio e quebra por tipo, cidade e status. Fechamento = data em que o orçamento foi lançado como obra. Não filtre por status para contar venda: obra não é cancelada, só anda até FINALIZADO. Antes, consulte guia com assunto \"relatorio-gerencial\".",
      module: MODULO_OBRAS,
      input: {
        fechadas_de: zData.optional(),
        fechadas_ate: zData.optional(),
        concluidas_de: zData.optional().describe("Filtra pela data de conclusão (obra finalizada)"),
        concluidas_ate: zData.optional(),
        status: z.array(z.enum(STATUS_OBRA)).optional(),
        cliente_id: z.number().int().positive().optional(),
        busca: z.string().optional().describe("Parte do título, do cliente ou do endereço"),
        limite: z.number().int().min(1).max(500).optional().default(200),
        pagina: z.number().int().min(1).optional().default(1),
      },
    },
    async (a) => {
      const filtros: Prisma.obrasWhereInput[] = []
      if (a.fechadas_de || a.fechadas_ate) filtros.push(filtroFechamento(a.fechadas_de, a.fechadas_ate))
      if (a.concluidas_de || a.concluidas_ate) {
        filtros.push({
          data_conclusao: { ...(a.concluidas_de ? { gte: dia(a.concluidas_de) } : {}), ...(a.concluidas_ate ? { lte: fimDoDia(a.concluidas_ate) } : {}) },
        })
      }
      if (a.status?.length) filtros.push({ status: { in: a.status as ObraStatus[] } })
      if (a.cliente_id) filtros.push({ cliente_id: a.cliente_id })
      if (a.busca?.trim()) {
        const termo = { contains: a.busca.trim(), mode: "insensitive" as const }
        filtros.push({ OR: [{ titulo: termo }, { endereco_obra: termo }, { cliente: { nome: termo } }] })
      }

      const obras = await prisma.obras.findMany({
        where: { AND: filtros },
        orderBy: [{ orcamento: { lancado_obra_em: "asc" } }, { id: "asc" }],
        select: {
          id: true, titulo: true, tipo_obra: true, telha_escolhida: true, largura: true, comprimento: true, status: true,
          valor_obra: true, valor_mao_de_obra: true, data_criacao: true, data_contrato: true, data_inicio_obra: true,
          data_fim_obra: true, data_conclusao: true, endereco_obra: true, cliente_id: true, orcamento_id: true,
          cliente: { select: { nome: true, bairro: true, cidades: { select: { nome: true } } } },
          orcamento: { select: { data_criacao: true, lancado_obra_em: true } },
        },
      })

      // Primeiro orçamento do cliente antes do fechamento (até 1 ano), para o prazo de venda.
      const clientes = [...new Set(obras.map((o) => o.cliente_id))]
      const orcamentos = clientes.length
        ? await prisma.orcamento.findMany({
            where: { cliente_id: { in: clientes }, excluido: false },
            select: { cliente_id: true, data_criacao: true },
          })
        : []
      const porCliente = new Map<number, Date[]>()
      for (const o of orcamentos) {
        if (!o.data_criacao) continue
        porCliente.set(o.cliente_id, [...(porCliente.get(o.cliente_id) ?? []), o.data_criacao])
      }

      const linhas = obras.map((o) => {
        const fechamento = o.orcamento?.lancado_obra_em ?? null
        const anteriores = (porCliente.get(o.cliente_id) ?? []).filter(
          (d) => fechamento && d <= fechamento && diasEntre(d, fechamento) <= 365
        )
        const primeiro = anteriores.length ? new Date(Math.min(...anteriores.map((d) => d.getTime()))) : null
        return {
          id: o.id,
          titulo: o.titulo,
          cliente: o.cliente.nome,
          cidade: o.cliente.cidades?.nome ?? null,
          bairro: o.cliente.bairro,
          tipo_obra: o.tipo_obra,
          telha: o.telha_escolhida,
          area_m2: round2(Number(o.largura) * Number(o.comprimento)),
          preco_contrato: Number(o.valor_obra),
          valor_mao_de_obra: Number(o.valor_mao_de_obra),
          status: o.status,
          data_fechamento: ymd(fechamento),
          data_inicio: o.data_inicio_obra ? fromDateOnlyDb(o.data_inicio_obra) : null,
          prazo_contratual: o.data_fim_obra ? fromDateOnlyDb(o.data_fim_obra) : null,
          data_conclusao: ymd(o.data_conclusao),
          orcamento_id: o.orcamento_id,
          dias_do_primeiro_orcamento: primeiro && fechamento ? diasEntre(primeiro, fechamento) : null,
          dias_do_orcamento_final: o.orcamento?.data_criacao && fechamento ? diasEntre(o.orcamento.data_criacao, fechamento) : null,
        }
      })

      const somar = (chave: (l: (typeof linhas)[number]) => string | null) => {
        const mapa = new Map<string, { quantidade: number; valor: number }>()
        for (const l of linhas) {
          const k = chave(l) ?? "(sem)"
          const atual = mapa.get(k) ?? { quantidade: 0, valor: 0 }
          atual.quantidade += 1
          atual.valor += l.preco_contrato
          mapa.set(k, atual)
        }
        return [...mapa.entries()]
          .map(([nome, v]) => ({ nome, quantidade: v.quantidade, valor: round2(v.valor) }))
          .sort((x, y) => y.valor - x.valor)
      }
      const valorTotal = linhas.reduce((s, l) => s + l.preco_contrato, 0)
      const prazos = linhas.map((l) => l.dias_do_primeiro_orcamento).filter((d): d is number => d != null)
      const skip = (a.pagina - 1) * a.limite

      return {
        dados_em: carimbo(),
        aviso: a.fechadas_de || a.fechadas_ate ? avisoCadastro(a.fechadas_de) : undefined,
        totais: {
          quantidade: linhas.length,
          valor_contratado: round2(valorTotal),
          ticket_medio: linhas.length ? round2(valorTotal / linhas.length) : null,
          mediana_dias_do_primeiro_orcamento: mediana(prazos),
          por_tipo: somar((l) => l.tipo_obra),
          por_cidade: somar((l) => l.cidade),
          por_status: somar((l) => l.status),
        },
        total_registros: linhas.length,
        pagina: a.pagina,
        obras: linhas.slice(skip, skip + a.limite),
      }
    }
  )

  read(
    "funil_orcamentos",
    {
      title: "Funil de orçamentos",
      description:
        "Orçamentos e oportunidades por mês de criação do orçamento, com quantos viraram obra e o prazo até fechar. Oportunidade = cliente distinto com orçamento no mês (revisões do mesmo cliente contam uma vez). Fechados = orçamentos do mês já lançados como obra. Meses recentes ainda estão amadurecendo: orçamento de um mês pode fechar dois meses depois, então a conversão deles tende a subir.",
      module: MODULO_ORCAMENTO,
      input: {
        de_mes: zMes,
        ate_mes: zMes,
      },
    },
    async (a) => {
      const meses = mesesEntre(a.de_mes, a.ate_mes)
      if (meses.length === 0) throw new McpToolError("Período vazio: de_mes deve ser anterior ou igual a ate_mes.")
      if (meses.length > 24) throw new McpToolError("No máximo 24 meses por consulta.")
      const orcamentos = await prisma.orcamento.findMany({
        where: { excluido: false, data_criacao: { gte: dia(`${a.de_mes}-01`), lte: fimDoDia(fimDoMes(a.ate_mes)) } },
        select: { cliente_id: true, data_criacao: true, lancado_obra: true, lancado_obra_em: true, obra: { select: { valor_obra: true } } },
      })

      const hoje = new Date()
      const linhas = meses.map((mes) => {
        const doMes = orcamentos.filter((o) => ymd(o.data_criacao)?.startsWith(mes))
        const fechados = doMes.filter((o) => o.lancado_obra)
        const prazos = fechados
          .filter((o) => o.lancado_obra_em && o.data_criacao)
          .map((o) => diasEntre(o.data_criacao!, o.lancado_obra_em!))
        const oportunidades = new Set(doMes.map((o) => o.cliente_id)).size
        return {
          mes,
          orcamentos: doMes.length,
          oportunidades,
          revisoes_por_oportunidade: oportunidades ? round2(doMes.length / oportunidades) : null,
          fechados: fechados.length,
          valor_fechado: round2(fechados.reduce((s, o) => s + Number(o.obra?.valor_obra ?? 0), 0)),
          conversao: `${fechados.length} de ${oportunidades}`,
          conversao_pct: pct(fechados.length, oportunidades),
          mediana_dias_ate_fechar: mediana(prazos),
          amadurecendo: diasEntre(dia(fimDoMes(mes)), hoje) < 60,
        }
      })

      return {
        dados_em: carimbo(),
        regra:
          "Por mês de criação do orçamento (não excluído). Oportunidade = cliente distinto no mês. Fechados = orçamentos do mês lançados como obra; prazo = do orçamento ao lançamento como obra (mediana). Não confunda com obras fechadas no mês (listar_obras), que conta pela data de fechamento.",
        meses: linhas,
      }
    }
  )

  read(
    "resultado_obras",
    {
      title: "Resultado por obra",
      description:
        "Preço, recebido, a receber, custo realizado por categoria, custo comprometido (pedidos não integrados e contas a pagar em aberto), comissão orçada x paga e margem bruta de uma obra ou de uma lista de obras. Margem bruta não desconta despesas da empresa. Traz alertas de vínculo suspeito (custo acima do preço, obra finalizada sem custo) e, para listas, a margem ponderada só das obras finalizadas. Antes, consulte guia com assunto \"margem-por-obra\".",
      module: MODULO_FINANCEIRO,
      input: {
        obra_id: z.number().int().positive().optional(),
        concluidas_de: zData.optional().describe("Lista as obras concluídas no período"),
        concluidas_ate: zData.optional(),
        fechadas_de: zData.optional().describe("Ou as obras fechadas no período"),
        fechadas_ate: zData.optional(),
        status: z.array(z.enum(STATUS_OBRA)).optional(),
        limite: z.number().int().min(1).max(200).optional().default(100),
      },
    },
    async (a) => {
      requireModule(ctx, MODULO_OBRAS.key, MODULO_OBRAS.label)
      const filtros: Prisma.obrasWhereInput[] = []
      if (a.obra_id) filtros.push({ id: a.obra_id })
      if (a.concluidas_de || a.concluidas_ate) {
        filtros.push({
          data_conclusao: { ...(a.concluidas_de ? { gte: dia(a.concluidas_de) } : {}), ...(a.concluidas_ate ? { lte: fimDoDia(a.concluidas_ate) } : {}) },
        })
      }
      if (a.fechadas_de || a.fechadas_ate) filtros.push(filtroFechamento(a.fechadas_de, a.fechadas_ate))
      if (a.status?.length) filtros.push({ status: { in: a.status as ObraStatus[] } })
      if (filtros.length === 0) throw new McpToolError("Informe obra_id ou um período (concluídas ou fechadas).")

      const obras = await prisma.obras.findMany({
        where: { AND: filtros },
        orderBy: { id: "asc" },
        take: a.limite,
        select: {
          id: true, titulo: true, tipo_obra: true, status: true, valor_obra: true, data_conclusao: true,
          cliente: { select: { nome: true } },
          orcamento: { select: { totais_comissao_preco: true, lancado_obra_em: true } },
        },
      })
      if (obras.length === 0) return { obras: [], totais: null }
      const ids = obras.map((o) => o.id)

      const [lancamentos, abertasPagar, abertasReceber, pedidos] = await Promise.all([
        prisma.lancamento.findMany({
          where: {
            transferencia_id: null,
            OR: [
              { centro_custo: { obra_id: { in: ids } } },
              { conta_pagar: { obra_id: { in: ids } } },
              { conta_receber: { obra_id: { in: ids } } },
            ],
          },
          select: LANCAMENTO_SELECT,
        }),
        prisma.contaPagar.findMany({
          where: {
            status: { in: [StatusFinanceiro.PENDENTE, StatusFinanceiro.PARCIAL, StatusFinanceiro.ATRASADO] },
            OR: [{ obra_id: { in: ids } }, { centro_custo: { obra_id: { in: ids } } }],
          },
          select: { obra_id: true, valor_total: true, valor_pago: true, centro_custo: { select: { obra_id: true } } },
        }),
        prisma.contaReceber.findMany({
          where: {
            status: { in: [StatusFinanceiro.PENDENTE, StatusFinanceiro.PARCIAL, StatusFinanceiro.ATRASADO] },
            OR: [{ obra_id: { in: ids } }, { centro_custo: { obra_id: { in: ids } } }],
          },
          select: { obra_id: true, valor_total: true, valor_recebido: true, centro_custo: { select: { obra_id: true } } },
        }),
        prisma.pedido_compra.findMany({
          where: {
            obra_id: { in: ids },
            // Antes de integrar, o pedido ainda vai virar conta a pagar. Pedido antigo entregue sem
            // integração é da época anterior à integração: o custo dele já está nos lançamentos.
            status: { in: ["PENDENTE", "APROVADO", "EM_COMPRA"] },
            financeiro_integracao_status: { not: IntegracaoFinanceiraStatus.INTEGRADO },
          },
          select: { obra_id: true, frete: true, valor_fechado: true, itens: { select: { total: true } } },
        }),
      ])

      const linhas = obras.map((o) => {
        const custoPorCategoria = new Map<string, number>()
        let recebido = 0
        let custo = 0
        let comissaoPaga = 0
        let lancamentosDeCusto = 0
        for (const l of lancamentos) {
          if (obraDoLancamento(l) !== o.id) continue
          const balde = baldeDoLancamento(grupoDaCategoria(l.categoria), l.tipo, l.transferencia_id)
          const v = valorNoBalde(l, balde)
          if (balde === "receita") recebido += v
          if (balde === "custo_direto") {
            custo += v
            lancamentosDeCusto += 1
            custoPorCategoria.set(l.categoria.nome, (custoPorCategoria.get(l.categoria.nome) ?? 0) + v)
            if (l.categoria.nome === "Comissão") comissaoPaga += v
          }
        }
        const daObra = (c: { obra_id: number | null; centro_custo: { obra_id: number | null } | null }) =>
          (c.obra_id ?? c.centro_custo?.obra_id) === o.id
        const aPagarAberto = abertasPagar.filter(daObra).reduce((s, c) => s + Number(c.valor_total) - Number(c.valor_pago), 0)
        const aReceberAberto = abertasReceber.filter(daObra).reduce((s, c) => s + Number(c.valor_total) - Number(c.valor_recebido), 0)
        const pedidosAbertos = pedidos
          .filter((p) => p.obra_id === o.id)
          .reduce(
            (s, p) =>
              s +
              Number(
                calculatePedidoAmount({
                  itens: p.itens.map((i) => ({ total: Number(i.total) })),
                  frete: Number(p.frete ?? 0),
                  valor_fechado: p.valor_fechado == null ? null : Number(p.valor_fechado),
                })
              ),
            0
          )
        const preco = Number(o.valor_obra)
        const comprometido = aPagarAberto + pedidosAbertos
        const margem = preco - custo
        const finalizada = o.status === ObraStatus.FINALIZADO
        const alertas: string[] = []
        const fechadaEm = ymd(o.orcamento?.lancado_obra_em)
        if (fechadaEm && fechadaEm.slice(0, 7) < VINCULO_CUSTO_CONFIAVEL_DESDE) {
          alertas.push(`fechada antes de ${VINCULO_CUSTO_CONFIAVEL_DESDE}: nessa época parte do custo foi lançada sem a obra; não use em média nem ranking`)
        }
        if (custo > preco) alertas.push("custo acima do preço: quase sempre é custo de outra obra vinculado aqui; confira antes de falar em prejuízo")
        if (finalizada && lancamentosDeCusto === 0) alertas.push("obra finalizada sem custo vinculado: o custo foi lançado sem a obra")
        if (!finalizada) alertas.push("obra em andamento: custo parcial, margem ainda vai cair")
        return {
          id: o.id,
          titulo: o.titulo,
          cliente: o.cliente.nome,
          tipo_obra: o.tipo_obra,
          status: o.status,
          data_fechamento: ymd(o.orcamento?.lancado_obra_em),
          data_conclusao: ymd(o.data_conclusao),
          preco_contrato: round2(preco),
          recebido: round2(recebido),
          a_receber_em_aberto: round2(aReceberAberto),
          custo_realizado: round2(custo),
          custo_por_categoria: Object.fromEntries(
            [...custoPorCategoria.entries()].sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, round2(v)])
          ),
          lancamentos_de_custo: lancamentosDeCusto,
          custo_comprometido: round2(comprometido),
          comissao_orcada: round2(Number(o.orcamento?.totais_comissao_preco ?? 0)),
          comissao_paga: round2(comissaoPaga),
          margem_bruta: round2(margem),
          margem_bruta_pct: pct(margem, preco),
          margem_projetada: round2(margem - comprometido),
          margem_projetada_pct: pct(margem - comprometido, preco),
          alertas,
        }
      })

      const finalizadas = linhas.filter((l) => l.status === ObraStatus.FINALIZADO)
      const limpas = finalizadas.filter(
        (l) =>
          l.custo_realizado <= l.preco_contrato &&
          l.lancamentos_de_custo > 0 &&
          (l.data_fechamento ?? "").slice(0, 7) >= VINCULO_CUSTO_CONFIAVEL_DESDE
      )
      const ponderada = (ls: typeof linhas) => {
        const preco = ls.reduce((s, l) => s + l.preco_contrato, 0)
        const margem = ls.reduce((s, l) => s + l.margem_bruta, 0)
        return { obras: ls.length, preco: round2(preco), margem: round2(margem), margem_pct: pct(margem, preco) }
      }

      return {
        dados_em: carimbo(),
        totais:
          linhas.length > 1
            ? {
                finalizadas: ponderada(finalizadas),
                finalizadas_confiaveis: ponderada(limpas),
                observacao: `Margem ponderada (soma das margens ÷ soma dos preços), só de obras finalizadas. "Confiáveis" tira as de custo acima do preço, sem custo vinculado ou fechadas antes de ${VINCULO_CUSTO_CONFIAVEL_DESDE} (antes disso o custo não era vinculado à obra com regularidade).`,
              }
            : null,
        obras: linhas,
      }
    }
  )

  read(
    "resumo_financeiro_mensal",
    {
      title: "Resumo financeiro mensal",
      description:
        "Por mês: receita, custo direto, despesa, retirada, geração de caixa (antes da retirada), saldo bancário inicial e final, contas a receber e a pagar em aberto e vencidas no fim do mês, quebra por grupo de categoria e o percentual do custo direto vinculado a obra (confiabilidade da margem por obra). Transferências entre contas ficam fora. Em competência, os saldos continuam sendo de caixa. Antes, consulte guia com assunto \"relatorio-de-caixa\".",
      module: MODULO_FINANCEIRO,
      input: {
        de_mes: zMes,
        ate_mes: zMes,
        data_base: z.enum(["caixa", "competencia"]).optional().default("caixa"),
      },
    },
    async (a) => {
      const meses = mesesEntre(a.de_mes, a.ate_mes)
      if (meses.length === 0) throw new McpToolError("Período vazio: de_mes deve ser anterior ou igual a ate_mes.")
      if (meses.length > 24) throw new McpToolError("No máximo 24 meses por consulta.")
      const inicio = dia(`${a.de_mes}-01`)
      const fim = dia(fimDoMes(a.ate_mes))
      const campo = a.data_base === "competencia" ? "data_competencia" : "data_lancamento"

      const [lancamentos, contasBancarias, anteriores, pagar, receber] = await Promise.all([
        prisma.lancamento.findMany({ where: { [campo]: { gte: inicio, lte: fim } }, select: LANCAMENTO_SELECT }),
        prisma.contasBancaria.findMany({ select: { saldo_inicial: true } }),
        prisma.lancamento.groupBy({
          by: ["tipo"],
          where: { data_lancamento: { lt: inicio }, conta_bancaria_id: { not: null } },
          _sum: { valor: true },
        }),
        prisma.contaPagar.findMany({
          where: { data_emissao: { lte: fim } },
          select: {
            valor_total: true, data_emissao: true, data_vencimento: true, status: true, cancelado_em: true,
            lancamentos: { select: { valor: true, valor_juros: true, valor_desconto: true, data_lancamento: true } },
          },
        }),
        prisma.contaReceber.findMany({
          where: { data_emissao: { lte: fim } },
          select: {
            valor_total: true, data_emissao: true, data_vencimento: true, status: true, updated_at: true,
            lancamentos: { select: { valor: true, valor_juros: true, valor_desconto: true, data_lancamento: true } },
          },
        }),
      ])

      // Saldo de caixa: saldo inicial das contas + tudo o que andou nelas (transferências se anulam entre contas).
      const caixaLancamentos =
        a.data_base === "caixa"
          ? lancamentos
          : await prisma.lancamento.findMany({ where: { data_lancamento: { gte: inicio, lte: fim } }, select: LANCAMENTO_SELECT })
      let saldo =
        contasBancarias.reduce((s, c) => s + Number(c.saldo_inicial), 0) +
        Number(anteriores.find((x) => x.tipo === "RECEITA")?._sum.valor ?? 0) -
        Number(anteriores.find((x) => x.tipo === "DESPESA")?._sum.valor ?? 0)

      const emAberto = (
        contas: Array<{
          valor_total: Prisma.Decimal
          data_emissao: Date
          data_vencimento: Date
          status: StatusFinanceiro
          cancelada_em: Date | null
          lancamentos: Array<{ valor: Prisma.Decimal; valor_juros: Prisma.Decimal; valor_desconto: Prisma.Decimal; data_lancamento: Date }>
        }>,
        corte: Date
      ) => {
        let aberto = 0
        let vencido = 0
        for (const c of contas) {
          if (c.data_emissao > corte) continue
          if (c.status === StatusFinanceiro.CANCELADO && (!c.cancelada_em || c.cancelada_em <= corte)) continue
          const quitado = c.lancamentos
            .filter((l) => l.data_lancamento <= corte)
            .reduce((s, l) => s + calculateAmortizedAmount(Number(l.valor), Number(l.valor_juros), Number(l.valor_desconto)), 0)
          const resto = Number(c.valor_total) - quitado
          if (resto <= 0.009) continue
          aberto += resto
          if (c.data_vencimento < corte) vencido += resto
        }
        return { em_aberto: round2(aberto), vencido: round2(vencido) }
      }
      const pagarNorm = pagar.map((c) => ({ ...c, cancelada_em: c.cancelado_em }))
      // Conta a receber não guarda a data do cancelamento: a última alteração é a melhor aproximação.
      const receberNorm = receber.map((c) => ({ ...c, cancelada_em: c.status === StatusFinanceiro.CANCELADO ? c.updated_at : null }))

      const hoje = dia(new Date().toISOString().slice(0, 10))
      const linhas = meses.map((mes) => {
        const fimMes = dia(fimDoMes(mes))
        // Mês corrente: a posição é a de hoje, não a do fim do mês que ainda não chegou.
        const corte = fimMes < hoje ? fimMes : hoje
        const doMes = lancamentos.filter((l) => ymd(l[campo])?.startsWith(mes))
        const totais = { receita: 0, custo_direto: 0, despesa: 0, retirada: 0 }
        const porGrupo = new Map<string, number>()
        let custoVinculado = 0
        for (const l of doMes) {
          const grupo = grupoDaCategoria(l.categoria)
          const balde = baldeDoLancamento(grupo, l.tipo, l.transferencia_id)
          if (balde === "transferencia") continue
          const v = valorNoBalde(l, balde)
          totais[balde] += v
          porGrupo.set(grupo, (porGrupo.get(grupo) ?? 0) + v)
          if (balde === "custo_direto" && obraDoLancamento(l) != null) custoVinculado += v
        }
        const saldoInicial = saldo
        for (const l of caixaLancamentos) {
          if (!ymd(l.data_lancamento)?.startsWith(mes)) continue
          saldo += l.tipo === "RECEITA" ? Number(l.valor) : -Number(l.valor)
        }
        const geracao = totais.receita - totais.custo_direto - totais.despesa
        return {
          mes,
          receita: round2(totais.receita),
          custo_direto: round2(totais.custo_direto),
          despesa: round2(totais.despesa),
          resultado_bruto: round2(totais.receita - totais.custo_direto),
          geracao_de_caixa: round2(geracao),
          retirada: round2(totais.retirada),
          variacao_apos_retirada: round2(geracao - totais.retirada),
          saldo_inicial: round2(saldoInicial),
          saldo_final: round2(saldo),
          posicao_em: ymd(corte),
          a_receber: emAberto(receberNorm, corte),
          a_pagar: emAberto(pagarNorm, corte),
          por_grupo: Object.fromEntries([...porGrupo.entries()].sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, round2(v)])),
          custo_vinculado_a_obra_pct: pct(custoVinculado, totais.custo_direto),
        }
      })

      return {
        dados_em: carimbo(),
        data_base: a.data_base,
        observacao:
          "Geração de caixa = receita − custo direto − despesa, antes da retirada. Saldos são sempre de caixa (todas as contas bancárias). A receber e a pagar são a posição no último dia de cada mês (no mês corrente, a de hoje). Mês corrente é parcial e ainda recebe lançamentos retroativos.",
        meses: linhas,
      }
    }
  )
}
