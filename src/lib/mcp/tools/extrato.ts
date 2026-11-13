import { Prisma, StatusConferencia } from "@prisma/client"
import { z } from "zod"

import { bulkConfirmTransactions } from "@/actions/financeiro/transactions/manage-transactions"
import { fromDateOnlyDb } from "@/lib/date-only"
import { type Balde, BALDES, baldeDoLancamento, grupoDaCategoria, round2 } from "@/lib/mcp/classificacao"
import { brl, McpToolError } from "@/lib/mcp/context"
import { MODULO_FINANCEIRO, type Toolkit } from "@/lib/mcp/toolkit"
import { prisma } from "@/lib/prisma"

const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
const MAX_ITENS_POR_LISTA = 300
const MAX_LANCAMENTOS = 5000

type TransacaoExtrato = { data: string; valor: number; descricao: string; id_banco?: string }

const DAY_MS = 86_400_000
const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS
const cents = (v: number) => Math.round(v * 100)
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** OFX 1.x (SGML) e 2.x (XML): tags sem fechamento são comuns. */
export function parseOfx(raw: string) {
  const tag = (bloco: string, nome: string) =>
    new RegExp(`<${nome}>\\s*([^<\\r\\n]+)`, "i").exec(bloco)?.[1]?.trim() ?? null
  const data = (valor: string | null) =>
    valor && /^\d{8}/.test(valor) ? `${valor.slice(0, 4)}-${valor.slice(4, 6)}-${valor.slice(6, 8)}` : null

  const transacoes: TransacaoExtrato[] = []
  for (const bloco of raw.split(/<STMTTRN>/i).slice(1)) {
    const corpo = bloco.split(/<\/STMTTRN>/i)[0]
    const quando = data(tag(corpo, "DTPOSTED"))
    const valor = Number((tag(corpo, "TRNAMT") ?? "").replace(",", "."))
    if (!quando || !Number.isFinite(valor)) continue
    transacoes.push({
      data: quando,
      valor,
      descricao: [tag(corpo, "NAME"), tag(corpo, "MEMO")].filter(Boolean).join(" · ") || "(sem descrição)",
      id_banco: tag(corpo, "FITID") ?? undefined,
    })
  }

  const ledger = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|$)/i.exec(raw)?.[1] ?? ""
  const saldo = Number((tag(ledger, "BALAMT") ?? "").replace(",", "."))
  return {
    transacoes,
    saldo_final: Number.isFinite(saldo) && tag(ledger, "BALAMT") ? saldo : null,
    data_saldo: data(tag(ledger, "DTASOF")),
  }
}

function cap<T>(itens: T[]) {
  return { quantidade: itens.length, itens: itens.slice(0, MAX_ITENS_POR_LISTA), cortado: itens.length > MAX_ITENS_POR_LISTA }
}

export function registerExtrato({ ctx, read, write }: Toolkit) {
  const modulo = MODULO_FINANCEIRO

  read(
    "listar_lancamentos",
    {
      title: "Listar lançamentos (razão financeiro)",
      description:
        "Movimentos de caixa num período, de uma conta bancária ou de todas. Cada lançamento vem classificado no balde gerencial (receita, custo_direto, despesa, retirada, transferencia), com categoria, grupo, centro de custo, obra, fornecedor/cliente e data de competência. Traz os totais por balde e a geração de caixa do filtro inteiro. Com uma conta bancária só e sem outros filtros, traz também o saldo antes e o saldo corrido.",
      module: modulo,
      input: {
        de: zData,
        ate: zData,
        conta_bancaria_id: z.number().int().positive().optional().describe("Omitir para todas as contas"),
        data_base: z.enum(["caixa", "competencia"]).optional().default("caixa")
          .describe("caixa = data em que o dinheiro andou; competencia = data a que o lançamento se refere (DRE)"),
        tipo: z.enum(["RECEITA", "DESPESA"]).optional(),
        balde: z.enum(BALDES as [Balde, ...Balde[]]).optional(),
        categoria_id: z.number().int().positive().optional().describe("Categoria ou grupo (categoria pai)"),
        obra_id: z.number().int().positive().optional().describe("Pelo centro de custo da obra ou pela conta vinculada à obra"),
        fornecedor_id: z.number().int().positive().optional(),
        cliente_id: z.number().int().positive().optional(),
        status_conferencia: z.enum(["PENDENTE", "CONFERIDO", "PENDENCIA"]).optional(),
        limite: z.number().int().min(1).max(2000).optional().default(500),
        pagina: z.number().int().min(1).optional().default(1),
      },
    },
    async (a) => {
      const banco = a.conta_bancaria_id ? await prisma.contasBancaria.findUnique({ where: { id: a.conta_bancaria_id } }) : null
      if (a.conta_bancaria_id && !banco) throw new McpToolError("Conta bancária não encontrada.")
      const inicio = new Date(`${a.de}T00:00:00Z`)
      const fim = new Date(`${a.ate}T00:00:00Z`)
      const campoData = a.data_base === "competencia" ? "data_competencia" : "data_lancamento"

      const filtros: Prisma.LancamentoWhereInput[] = [{ [campoData]: { gte: inicio, lte: fim } }]
      if (banco) filtros.push({ conta_bancaria_id: banco.id })
      if (a.tipo) filtros.push({ tipo: a.tipo })
      if (a.status_conferencia) filtros.push({ status_conferencia: a.status_conferencia })
      if (a.categoria_id) filtros.push({ OR: [{ categoria_id: a.categoria_id }, { categoria: { categoria_pai_id: a.categoria_id } }] })
      if (a.obra_id) {
        filtros.push({
          OR: [
            { centro_custo: { obra_id: a.obra_id } },
            { conta_pagar: { obra_id: a.obra_id } },
            { conta_receber: { obra_id: a.obra_id } },
          ],
        })
      }
      if (a.fornecedor_id) filtros.push({ conta_pagar: { fornecedor_id: a.fornecedor_id } })
      if (a.cliente_id) filtros.push({ conta_receber: { cliente_id: a.cliente_id } })
      const where: Prisma.LancamentoWhereInput = { AND: filtros }

      const total = await prisma.lancamento.count({ where })
      if (total > MAX_LANCAMENTOS) {
        throw new McpToolError(`${total} lançamentos no filtro; o máximo por consulta é ${MAX_LANCAMENTOS}. Reduza o período ou filtre mais.`)
      }

      const rows = await prisma.lancamento.findMany({
        where,
        orderBy: [{ [campoData]: "asc" }, { id: "asc" }],
        select: {
          id: true, tipo: true, descricao: true, valor: true, valor_juros: true, valor_desconto: true,
          data_lancamento: true, data_competencia: true, status_conferencia: true, transferencia_id: true,
          conta_pagar_id: true, conta_receber_id: true,
          conta_bancaria: { select: { nome: true } },
          categoria: { select: { nome: true, categoria_pai: { select: { nome: true } } } },
          centro_custo: { select: { nome: true, obra_id: true } },
          conta_pagar: { select: { obra_id: true, fornecedor: { select: { nome: true } } } },
          conta_receber: { select: { obra_id: true, cliente: { select: { nome: true } } } },
        },
      })

      // Saldo corrido só faz sentido no extrato puro de uma conta, por data de caixa.
      const comSaldo =
        Boolean(banco) && a.data_base === "caixa" && !a.tipo && !a.balde && !a.categoria_id && !a.obra_id && !a.fornecedor_id && !a.cliente_id && !a.status_conferencia
      let saldo = 0
      let saldoAntes: number | null = null
      if (comSaldo && banco) {
        const anteriores = await prisma.lancamento.groupBy({
          by: ["tipo"],
          where: { conta_bancaria_id: banco.id, data_lancamento: { lt: inicio } },
          _sum: { valor: true },
        })
        saldoAntes =
          Number(banco.saldo_inicial) +
          Number(anteriores.find((s) => s.tipo === "RECEITA")?._sum.valor ?? 0) -
          Number(anteriores.find((s) => s.tipo === "DESPESA")?._sum.valor ?? 0)
        saldo = saldoAntes
      }

      const totais = { receita: 0, custo_direto: 0, despesa: 0, retirada: 0, transferencia_entrada: 0, transferencia_saida: 0 }
      const todos = rows.map((r) => {
        const valor = Number(r.valor)
        const grupo = grupoDaCategoria(r.categoria)
        const balde = baldeDoLancamento(grupo, r.tipo, r.transferencia_id)
        if (balde === "transferencia") {
          if (r.tipo === "RECEITA") totais.transferencia_entrada += valor
          else totais.transferencia_saida += valor
        } else if (balde === "receita") {
          // Estorno lançado como despesa em grupo de receita reduz a receita.
          totais.receita += r.tipo === "RECEITA" ? valor : -valor
        } else {
          totais[balde] += r.tipo === "DESPESA" ? valor : -valor
        }
        if (comSaldo) saldo += r.tipo === "RECEITA" ? valor : -valor
        return {
          id: r.id,
          data: fromDateOnlyDb(r.data_lancamento),
          competencia: fromDateOnlyDb(r.data_competencia),
          tipo: r.tipo,
          valor,
          juros: Number(r.valor_juros),
          desconto: Number(r.valor_desconto),
          descricao: r.descricao,
          balde,
          grupo,
          categoria: r.categoria.nome,
          conta_bancaria: r.conta_bancaria?.nome ?? null,
          centro_custo: r.centro_custo?.nome ?? null,
          obra_id: r.centro_custo?.obra_id ?? r.conta_pagar?.obra_id ?? r.conta_receber?.obra_id ?? null,
          fornecedor: r.conta_pagar?.fornecedor?.nome ?? null,
          cliente: r.conta_receber?.cliente?.nome ?? null,
          conta_pagar_id: r.conta_pagar_id,
          conta_receber_id: r.conta_receber_id,
          transferencia_id: r.transferencia_id,
          status_conferencia: r.status_conferencia,
          ...(comSaldo ? { saldo_apos: round2(saldo) } : {}),
        }
      })

      const filtrados = a.balde ? todos.filter((l) => l.balde === a.balde) : todos
      const skip = (a.pagina - 1) * a.limite
      const geracao = totais.receita - totais.custo_direto - totais.despesa

      return {
        periodo: { de: a.de, ate: a.ate, data_base: a.data_base },
        conta_bancaria: banco?.nome ?? "todas",
        ...(comSaldo ? { saldo_antes: round2(saldoAntes ?? 0), saldo_no_fim: round2(saldo) } : {}),
        totais: {
          ...Object.fromEntries(Object.entries(totais).map(([k, v]) => [k, round2(v)])),
          geracao_de_caixa: round2(geracao),
          variacao_apos_retirada: round2(geracao - totais.retirada),
        },
        observacao_totais: a.balde ? "Os totais consideram o filtro sem o balde; a lista mostra só o balde pedido." : undefined,
        total_registros: filtrados.length,
        pagina: a.pagina,
        lancamentos: filtrados.slice(skip, skip + a.limite),
      }
    }
  )

  read(
    "conciliar_extrato",
    {
      title: "Conferir extrato bancário",
      description:
        "Confere um extrato contra os lançamentos de uma conta bancária. Mande as transações (lidas de PDF, CSV ou print: valor negativo = saída) ou o texto bruto de um OFX. Casa por valor exato e data próxima e devolve: o que bateu, o que está só no extrato, o que está só no sistema e a diferença de saldo. Não grava nada; para marcar como conferido use marcar_conferidos. Antes, consulte guia com assunto \"conciliar-extrato\".",
      module: modulo,
      input: {
        conta_bancaria_id: z.number().int().positive(),
        transacoes: z
          .array(z.object({ data: zData, valor: z.number(), descricao: z.string().default(""), id_banco: z.string().optional() }))
          .optional(),
        ofx: z.string().optional().describe("Texto completo do arquivo OFX"),
        de: zData.optional().describe("Início do período; padrão: primeira data do extrato"),
        ate: zData.optional().describe("Fim do período; padrão: última data do extrato"),
        saldo_final_extrato: z.number().optional().describe("Saldo no fim do período segundo o banco"),
        tolerancia_dias: z.number().int().min(0).max(10).optional().default(3),
      },
    },
    async (a) => {
      const banco = await prisma.contasBancaria.findUnique({ where: { id: a.conta_bancaria_id } })
      if (!banco) throw new McpToolError("Conta bancária não encontrada.")

      const ofx = a.ofx ? parseOfx(a.ofx) : null
      const extrato: TransacaoExtrato[] = [...(a.transacoes ?? []), ...(ofx?.transacoes ?? [])].sort((x, y) =>
        x.data.localeCompare(y.data)
      )
      if (extrato.length === 0) throw new McpToolError("Nenhuma transação no extrato (mande transacoes ou ofx).")

      const de = a.de ?? extrato[0].data
      // O saldo do OFX vale na data dele; o período vai até lá para comparar a mesma coisa.
      const ultimaData = extrato[extrato.length - 1].data
      const ate = a.ate ?? (ofx?.data_saldo && ofx.data_saldo > ultimaData ? ofx.data_saldo : ultimaData)
      const tol = a.tolerancia_dias
      const saldoFinalExtrato = a.saldo_final_extrato ?? ofx?.saldo_final ?? null

      const sistema = (
        await prisma.lancamento.findMany({
          where: {
            conta_bancaria_id: banco.id,
            data_lancamento: { gte: new Date(`${shift(de, -tol)}T00:00:00Z`), lte: new Date(`${shift(ate, tol)}T00:00:00Z`) },
          },
          orderBy: [{ data_lancamento: "asc" }, { id: "asc" }],
          select: {
            id: true, tipo: true, descricao: true, valor: true, data_lancamento: true, status_conferencia: true,
            conta_pagar_id: true, conta_receber_id: true, transferencia_id: true,
          },
        })
      ).map((l) => ({
        id: l.id,
        data: fromDateOnlyDb(l.data_lancamento) as string,
        valor: l.tipo === "RECEITA" ? Number(l.valor) : -Number(l.valor),
        descricao: l.descricao,
        status_conferencia: l.status_conferencia,
        origem: l.conta_pagar_id ? `conta a pagar #${l.conta_pagar_id}` : l.conta_receber_id ? `conta a receber #${l.conta_receber_id}` : l.transferencia_id ? "transferência" : "lançamento avulso",
      }))

      const usados = new Set<number>()
      const conciliados: Array<{ extrato: TransacaoExtrato; lancamento: (typeof sistema)[number]; dias_de_diferenca: number }> = []
      const soNoExtrato: Array<TransacaoExtrato & { possiveis_lancamentos?: Array<{ id: number; data: string; descricao: string }> }> = []

      for (const t of extrato) {
        const candidatos = sistema
          .filter((l) => !usados.has(l.id) && cents(l.valor) === cents(t.valor) && Math.abs(toDay(l.data) - toDay(t.data)) <= tol)
          .sort((x, y) => Math.abs(toDay(x.data) - toDay(t.data)) - Math.abs(toDay(y.data) - toDay(t.data)) || x.id - y.id)
        const par = candidatos[0]
        if (par) {
          usados.add(par.id)
          conciliados.push({ extrato: t, lancamento: par, dias_de_diferenca: Math.round(toDay(par.data) - toDay(t.data)) })
        } else {
          soNoExtrato.push(t)
        }
      }

      const soNoSistema = sistema.filter((l) => !usados.has(l.id) && l.data >= de && l.data <= ate)

      // Pista para o que sobrou: mesmo valor, data mais distante.
      for (const t of soNoExtrato) {
        const pistas = soNoSistema
          .filter((l) => cents(l.valor) === cents(t.valor) && Math.abs(toDay(l.data) - toDay(t.data)) <= 15)
          .map((l) => ({ id: l.id, data: l.data, descricao: l.descricao }))
        if (pistas.length) t.possiveis_lancamentos = pistas
      }

      const somaAte = await prisma.lancamento.groupBy({
        by: ["tipo"],
        where: { conta_bancaria_id: banco.id, data_lancamento: { lte: new Date(`${ate}T00:00:00Z`) } },
        _sum: { valor: true },
      })
      const saldoSistemaNoFim =
        Number(banco.saldo_inicial) +
        Number(somaAte.find((s) => s.tipo === "RECEITA")?._sum.valor ?? 0) -
        Number(somaAte.find((s) => s.tipo === "DESPESA")?._sum.valor ?? 0)

      const soma = (itens: Array<{ valor: number }>) => Number(itens.reduce((s, i) => s + i.valor, 0).toFixed(2))
      const diferenca = saldoFinalExtrato == null ? null : Number((saldoFinalExtrato - saldoSistemaNoFim).toFixed(2))

      return {
        conta_bancaria: banco.nome,
        periodo: { de, ate, tolerancia_dias: tol },
        resumo: {
          transacoes_no_extrato: extrato.length,
          conciliadas: conciliados.length,
          so_no_extrato: soNoExtrato.length,
          so_no_sistema: soNoSistema.length,
          soma_so_no_extrato: soma(soNoExtrato),
          soma_so_no_sistema: soma(soNoSistema),
        },
        saldo: {
          sistema_no_fim: Number(saldoSistemaNoFim.toFixed(2)),
          extrato_no_fim: saldoFinalExtrato,
          diferenca,
          bate: diferenca === null ? null : Math.abs(diferenca) < 0.01,
          leitura:
            diferenca === null
              ? "Sem saldo final do extrato: informe saldo_final_extrato para comparar."
              : Math.abs(diferenca) < 0.01
                ? `Saldo bate em ${brl(saldoFinalExtrato)}.`
                : `Extrato tem ${brl(Math.abs(diferenca))} ${diferenca > 0 ? "a mais" : "a menos"} que o sistema. Os itens "só no extrato" somam ${brl(soma(soNoExtrato))} e os "só no sistema" ${brl(soma(soNoSistema))}.`,
        },
        conciliados_ids_lancamento: conciliados.map((c) => c.lancamento.id),
        conciliados_ainda_nao_conferidos: conciliados.filter((c) => c.lancamento.status_conferencia !== StatusConferencia.CONFERIDO).map((c) => c.lancamento.id),
        so_no_extrato: cap(soNoExtrato),
        so_no_sistema: cap(soNoSistema),
        conciliados_com_data_diferente: cap(conciliados.filter((c) => c.dias_de_diferenca !== 0)),
      }
    }
  )

  write(
    "marcar_conferidos",
    {
      title: "Marcar lançamentos como conferidos",
      description: "Marca lançamentos como conferidos contra o extrato (normalmente os ids de conciliados_ainda_nao_conferidos do conciliar_extrato).",
      module: modulo,
      input: { lancamento_ids: z.array(z.number().int().positive()).min(1).max(1000) },
    },
    {
      async preview(a) {
        const rows = await prisma.lancamento.findMany({
          where: { id: { in: a.lancamento_ids } },
          select: { id: true, tipo: true, valor: true, status_conferencia: true, conta_bancaria: { select: { nome: true } }, conferencia_sessoes: { select: { status: true } } },
        })
        const faltando = a.lancamento_ids.filter((id) => !rows.some((r) => r.id === id))
        if (faltando.length) throw new McpToolError(`Lançamentos não encontrados: ${faltando.join(", ")}`)
        if (rows.some((r) => r.conferencia_sessoes?.status === "LOCKED")) throw new McpToolError("Há lançamento em revisão encerrada; reabra a revisão antes.")
        return {
          lancamentos: rows.length,
          ja_conferidos: rows.filter((r) => r.status_conferencia === "CONFERIDO").length,
          contas_bancarias: [...new Set(rows.map((r) => r.conta_bancaria?.nome ?? "sem conta"))],
          entradas: brl(rows.filter((r) => r.tipo === "RECEITA").reduce((s, r) => s + Number(r.valor), 0)),
          saidas: brl(rows.filter((r) => r.tipo === "DESPESA").reduce((s, r) => s + Number(r.valor), 0)),
        }
      },
      async execute(a) {
        const result = await bulkConfirmTransactions(a.lancamento_ids, ctx.userId)
        return { marcados: result.count }
      },
    }
  )
}
