import { createHash } from "node:crypto"

import { Prisma, StatusFinanceiro } from "@prisma/client"
import { z } from "zod"

import {
  createPayable,
  createPayableInstallments,
  createPayableInstallmentSchema,
  createPayableSchema,
} from "@/actions/financeiro/payables/create"
import { payBill, payBillSchema } from "@/actions/financeiro/payables/pay"
import { revertPayable } from "@/actions/financeiro/payables/revert"
import { updatePayable, updatePayableSchema } from "@/actions/financeiro/payables/update"
import { receiveBill, receiveBillSchema } from "@/actions/financeiro/receivables/receive"
import { revertReceivable } from "@/actions/financeiro/receivables/revert"
import {
  createReceivable,
  createReceivableInstallments,
  createReceivableInstallmentSchema,
  createReceivableSchema,
} from "@/actions/financeiro/receivables/service"
import { updateReceivable, updateReceivableSchema } from "@/actions/financeiro/receivables/update"
import { buildSearchWhere } from "@/actions/financeiro/shared/search"
import { fromDateOnlyDb, getTodayDateOnly } from "@/lib/date-only"
import { isPayableCategory, isReceivableCategory } from "@/lib/financial/fixed-category-taxonomy"
import { calculateInstallments } from "@/lib/financial/installments"
import { calculateAmortizedAmount } from "@/lib/financial/money"
import {
  type Anexo,
  type ArquivoEntrada,
  describeArquivo,
  enviarAnexo,
  linkTemporario,
  parseAnexos,
} from "@/lib/mcp/attachments"
import { brl, McpToolError } from "@/lib/mcp/context"
import { MODULO_FINANCEIRO, type Toolkit } from "@/lib/mcp/toolkit"
import { prisma } from "@/lib/prisma"

const zTipo = z.enum(["pagar", "receber"]).describe("pagar = conta a pagar (despesa); receber = conta a receber (receita)")
const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
const zValor = z.number().positive().refine((v) => Number(v.toFixed(2)) === v, "Máximo 2 casas decimais")
const zArquivo = z
  .object({
    nome_arquivo: z.string().min(1).describe("Nome com extensão, ex.: comprovante-pix.pdf"),
    conteudo_base64: z.string().optional().describe("Conteúdo do arquivo em base64"),
    url: z.string().optional().describe("Ou um link https público para baixar o arquivo"),
  })
  .describe("Arquivo do comprovante: conteudo_base64 ou url")

const STATUS_ABERTOS: StatusFinanceiro[] = [StatusFinanceiro.PENDENTE, StatusFinanceiro.PARCIAL, StatusFinanceiro.ATRASADO]

type TipoConta = z.infer<typeof zTipo>

const pasta = (tipo: TipoConta): "contas-pagar" | "contas-receber" => (tipo === "pagar" ? "contas-pagar" : "contas-receber")
const rotulo = (tipo: TipoConta, id: number) => `${tipo === "pagar" ? "Conta a pagar" : "Conta a receber"} #${id}`

/** Observação acrescentada com data e autor, sem apagar o que já havia. */
function appendObservacao(atual: string | null, texto: string, autor: string, origem: string) {
  const linha = `[${getTodayDateOnly()} · ${autor} via ${origem}] ${texto.trim()}`
  return atual?.trim() ? `${atual.trim()}\n${linha}` : linha
}

async function carregarConta(tipo: TipoConta, id: number) {
  if (tipo === "pagar") {
    const conta = await prisma.contaPagar.findUnique({
      where: { id },
      include: {
        categoria: { select: { id: true, nome: true } },
        fornecedor: { select: { id: true, nome: true } },
        centro_custo: { select: { id: true, nome: true } },
        pedido_compra: { select: { id: true, status: true } },
        lancamentos: {
          orderBy: { id: "asc" },
          select: {
            id: true, tipo: true, valor: true, valor_juros: true, valor_desconto: true, data_lancamento: true,
            conta_bancaria: { select: { id: true, nome: true } }, status_conferencia: true, observacoes: true,
          },
        },
      },
    })
    if (!conta) throw new McpToolError(`${rotulo(tipo, id)} não encontrada.`)
    return { ...conta, pago: Number(conta.valor_pago), contraparte: conta.fornecedor }
  }

  const conta = await prisma.contaReceber.findUnique({
    where: { id },
    include: {
      categoria: { select: { id: true, nome: true } },
      cliente: { select: { id: true, nome: true } },
      centro_custo: { select: { id: true, nome: true } },
      lancamentos: {
        orderBy: { id: "asc" },
        select: {
          id: true, tipo: true, valor: true, valor_juros: true, valor_desconto: true, data_lancamento: true,
          conta_bancaria: { select: { id: true, nome: true } }, status_conferencia: true, observacoes: true,
        },
      },
    },
  })
  if (!conta) throw new McpToolError(`${rotulo(tipo, id)} não encontrada.`)
  return { ...conta, pago: Number(conta.valor_recebido), contraparte: conta.cliente }
}

async function salvarAnexos(tipo: TipoConta, id: number, anexos: Anexo[], observacoes?: string) {
  const data = { anexos: JSON.stringify(anexos), ...(observacoes !== undefined ? { observacoes } : {}) }
  if (tipo === "pagar") await prisma.contaPagar.update({ where: { id }, data })
  else await prisma.contaReceber.update({ where: { id }, data })
}

async function nomesDoLancamento(args: {
  categoria_id: number
  fornecedor_id?: number | null
  cliente_id?: number | null
  centro_custo_id?: number | null
}) {
  const [categoria, fornecedor, cliente, centro] = await Promise.all([
    prisma.categoria.findUnique({
      where: { id: args.categoria_id },
      select: { id: true, nome: true, tipo: true, ativo: true, categoria_pai_id: true, categoria_pai: { select: { nome: true } } },
    }),
    args.fornecedor_id ? prisma.fornecedores.findUnique({ where: { id: args.fornecedor_id }, select: { id: true, nome: true } }) : null,
    args.cliente_id ? prisma.cliente.findUnique({ where: { id: args.cliente_id }, select: { id: true, nome: true } }) : null,
    args.centro_custo_id ? prisma.centroCusto.findUnique({ where: { id: args.centro_custo_id }, select: { id: true, nome: true } }) : null,
  ])
  if (!categoria || !categoria.ativo) throw new McpToolError("Categoria não encontrada ou inativa.")
  if (args.fornecedor_id && !fornecedor) throw new McpToolError("Fornecedor não encontrado.")
  if (args.cliente_id && !cliente) throw new McpToolError("Cliente não encontrado.")
  if (args.centro_custo_id && !centro) throw new McpToolError("Centro de custo não encontrado.")
  return { categoria, fornecedor, cliente, centro }
}

export function registerFinanceiro({ ctx, read, write, direct }: Toolkit) {
  const modulo = MODULO_FINANCEIRO

  /* ------------------------------ consultas ------------------------------ */

  read(
    "listar_contas",
    {
      title: "Listar contas a pagar ou a receber",
      description:
        "Lista contas com filtros de status, vencimento, emissão, data do último pagamento/recebimento, fornecedor/cliente, categoria (ou grupo), centro de custo, obra e texto (descrição ou #id). Traz o valor em aberto de cada uma e o total do filtro. Para o que de fato entrou e saiu no caixa num período, use listar_lancamentos.",
      module: modulo,
      input: {
        tipo: zTipo,
        status: z.array(z.enum(["PENDENTE", "PARCIAL", "ATRASADO", "PAGO", "CANCELADO"])).optional()
          .describe("Padrão: só as em aberto (PENDENTE, PARCIAL, ATRASADO)"),
        vencimento_de: zData.optional(),
        vencimento_ate: zData.optional(),
        emissao_de: zData.optional(),
        emissao_ate: zData.optional(),
        pagamento_de: zData.optional().describe("Data do último pagamento/recebimento"),
        pagamento_ate: zData.optional(),
        fornecedor_id: z.number().int().positive().optional(),
        cliente_id: z.number().int().positive().optional(),
        categoria_id: z.number().int().positive().optional().describe("Categoria ou grupo (categoria pai)"),
        centro_custo_id: z.number().int().positive().optional(),
        obra_id: z.number().int().positive().optional().describe("Conta vinculada à obra ou ao centro de custo da obra"),
        busca: z.string().optional(),
        limite: z.number().int().min(1).max(200).optional().default(50),
        pagina: z.number().int().min(1).optional().default(1),
      },
    },
    async (a) => {
      const status = (a.status ?? STATUS_ABERTOS) as StatusFinanceiro[]
      const intervalo = (de?: string, ate?: string) =>
        de || ate
          ? {
              ...(de ? { gte: new Date(`${de}T00:00:00Z`) } : {}),
              ...(ate ? { lte: new Date(`${ate}T00:00:00Z`) } : {}),
            }
          : undefined
      const vencimento = intervalo(a.vencimento_de, a.vencimento_ate)
      const emissao = intervalo(a.emissao_de, a.emissao_ate)
      const pagamento = intervalo(a.pagamento_de, a.pagamento_ate)
      // AND explícito: busca e obra usam OR cada uma e não podem se sobrescrever.
      const filtros = [
        { status: { in: status } },
        ...(vencimento ? [{ data_vencimento: vencimento }] : []),
        ...(emissao ? [{ data_emissao: emissao }] : []),
        ...(a.categoria_id ? [{ OR: [{ categoria_id: a.categoria_id }, { categoria: { categoria_pai_id: a.categoria_id } }] }] : []),
        ...(a.centro_custo_id ? [{ centro_custo_id: a.centro_custo_id }] : []),
        ...(a.obra_id ? [{ OR: [{ obra_id: a.obra_id }, { centro_custo: { obra_id: a.obra_id } }] }] : []),
        ...(a.busca?.trim() ? [buildSearchWhere(a.busca)] : []),
      ]
      const skip = (a.pagina - 1) * a.limite

      if (a.tipo === "pagar") {
        const where: Prisma.ContaPagarWhereInput = {
          AND: [
            ...filtros,
            ...(pagamento ? [{ data_pagamento: pagamento }] : []),
            ...(a.fornecedor_id ? [{ fornecedor_id: a.fornecedor_id }] : []),
          ] as Prisma.ContaPagarWhereInput[],
        }
        const [rows, total, soma] = await Promise.all([
          prisma.contaPagar.findMany({
            where,
            orderBy: [{ data_vencimento: "asc" }, { id: "asc" }],
            skip,
            take: a.limite,
            select: {
              id: true, descricao: true, valor_total: true, valor_pago: true, data_emissao: true, data_vencimento: true,
              data_pagamento: true, status: true, parcela_atual: true, total_parcelas: true, pedido_compra_id: true, obra_id: true,
              fornecedor: { select: { nome: true } }, categoria: { select: { nome: true } },
              centro_custo: { select: { nome: true, obra_id: true } },
            },
          }),
          prisma.contaPagar.count({ where }),
          prisma.contaPagar.aggregate({ where, _sum: { valor_total: true, valor_pago: true } }),
        ])
        return {
          total_registros: total,
          pagina: a.pagina,
          soma_valor: soma._sum.valor_total,
          soma_em_aberto: Number(soma._sum.valor_total ?? 0) - Number(soma._sum.valor_pago ?? 0),
          contas: rows.map((r) => ({
            ...r,
            obra_id: r.obra_id ?? r.centro_custo?.obra_id ?? null,
            fornecedor: r.fornecedor?.nome ?? null,
            categoria: r.categoria.nome,
            centro_custo: r.centro_custo?.nome ?? null,
            em_aberto: Number(r.valor_total) - Number(r.valor_pago),
          })),
        }
      }

      const where: Prisma.ContaReceberWhereInput = {
        AND: [
          ...filtros,
          ...(pagamento ? [{ data_recebimento: pagamento }] : []),
          ...(a.cliente_id ? [{ cliente_id: a.cliente_id }] : []),
        ] as Prisma.ContaReceberWhereInput[],
      }
      const [rows, total, soma] = await Promise.all([
        prisma.contaReceber.findMany({
          where,
          orderBy: [{ data_vencimento: "asc" }, { id: "asc" }],
          skip,
          take: a.limite,
          select: {
            id: true, descricao: true, valor_total: true, valor_recebido: true, data_emissao: true, data_vencimento: true,
            data_recebimento: true, status: true, parcela_atual: true, total_parcelas: true, obra_id: true,
            cliente: { select: { nome: true } }, categoria: { select: { nome: true } },
            centro_custo: { select: { nome: true, obra_id: true } },
          },
        }),
        prisma.contaReceber.count({ where }),
        prisma.contaReceber.aggregate({ where, _sum: { valor_total: true, valor_recebido: true } }),
      ])
      return {
        total_registros: total,
        pagina: a.pagina,
        soma_valor: soma._sum.valor_total,
        soma_em_aberto: Number(soma._sum.valor_total ?? 0) - Number(soma._sum.valor_recebido ?? 0),
        contas: rows.map((r) => ({
          ...r,
          obra_id: r.obra_id ?? r.centro_custo?.obra_id ?? null,
          cliente: r.cliente?.nome ?? null,
          categoria: r.categoria.nome,
          centro_custo: r.centro_custo?.nome ?? null,
          em_aberto: Number(r.valor_total) - Number(r.valor_recebido),
        })),
      }
    }
  )

  read(
    "detalhar_conta",
    {
      title: "Detalhar conta",
      description: "Mostra uma conta a pagar ou a receber com baixas (lançamentos), anexos com link temporário e observações.",
      module: modulo,
      input: { tipo: zTipo, id: z.number().int().positive() },
    },
    async ({ tipo, id }) => {
      const conta = await carregarConta(tipo, id)
      const anexos = await Promise.all(
        parseAnexos(conta.anexos).map(async (anexo) => ({ ...anexo, link: await linkTemporario(anexo.key).catch(() => null) }))
      )
      return { ...conta, em_aberto: Number(conta.valor_total) - conta.pago, anexos }
    }
  )

  read(
    "saldos_bancarios",
    {
      title: "Saldos das contas bancárias",
      description:
        "Saldo de cada conta bancária ativa: o saldo guardado e o recalculado pelos lançamentos (saldo inicial + entradas − saídas). Diferença entre os dois indica lançamento que não mexeu no saldo.",
      module: modulo,
      input: {},
    },
    async () => {
      const contas = await prisma.contasBancaria.findMany({
        where: { ativo: true },
        orderBy: { nome: "asc" },
        select: { id: true, nome: true, banco: true, saldo_inicial: true, saldo_atual: true },
      })
      const somas = await prisma.lancamento.groupBy({
        by: ["conta_bancaria_id", "tipo"],
        where: { conta_bancaria_id: { in: contas.map((c) => c.id) } },
        _sum: { valor: true },
      })
      return {
        contas: contas.map((c) => {
          const entradas = Number(somas.find((s) => s.conta_bancaria_id === c.id && s.tipo === "RECEITA")?._sum.valor ?? 0)
          const saidas = Number(somas.find((s) => s.conta_bancaria_id === c.id && s.tipo === "DESPESA")?._sum.valor ?? 0)
          const recalculado = Number(c.saldo_inicial) + entradas - saidas
          return {
            ...c,
            saldo_recalculado: Number(recalculado.toFixed(2)),
            diferenca: Number((Number(c.saldo_atual) - recalculado).toFixed(2)),
          }
        }),
      }
    }
  )

  /* ------------------------------ lançar ------------------------------ */

  const lancarInput = {
    tipo: zTipo,
    descricao: z.string().min(1).max(200),
    valor: zValor.describe("Valor da conta; com parcelas, o valor TOTAL a dividir"),
    data_emissao: zData,
    data_vencimento: zData.describe("Vencimento; com parcelas, o da primeira"),
    categoria_id: z.number().int().positive(),
    fornecedor_id: z.number().int().positive().optional().describe("Só para conta a pagar"),
    cliente_id: z.number().int().positive().optional().describe("Só para conta a receber"),
    centro_custo_id: z.number().int().positive().optional(),
    parcelas: z.number().int().min(1).max(36).optional().default(1),
    observacoes: z.string().max(2000).optional(),
  }

  write(
    "lancar_conta",
    {
      title: "Lançar conta a pagar ou a receber",
      description: "Cria uma conta (ou várias parcelas mensais). Use buscar_cadastro para achar categoria, fornecedor/cliente e centro de custo. Antes, consulte guia com assunto \"lancar-contas\".",
      module: modulo,
      input: lancarInput,
    },
    {
      async preview(a) {
        if (a.tipo === "pagar" && a.cliente_id) throw new McpToolError("Conta a pagar usa fornecedor_id, não cliente_id.")
        if (a.tipo === "receber" && a.fornecedor_id) throw new McpToolError("Conta a receber usa cliente_id, não fornecedor_id.")
        if (a.data_vencimento < a.data_emissao) throw new McpToolError("Vencimento antes da emissão.")

        const nomes = await nomesDoLancamento(a)
        const serve = a.tipo === "pagar" ? isPayableCategory(nomes.categoria) : isReceivableCategory(nomes.categoria)
        if (!serve) throw new McpToolError(`A categoria "${nomes.categoria.nome}" não serve para conta a ${a.tipo}.`)

        const parcelas =
          a.parcelas > 1
            ? calculateInstallments(a.valor, a.parcelas, new Date(`${a.data_vencimento}T00:00:00Z`)).map((p) => ({
                parcela: p.parcela,
                valor: p.valor,
                vencimento: fromDateOnlyDb(p.data_vencimento),
              }))
            : null

        return {
          o_que: `Criar ${a.parcelas > 1 ? `${a.parcelas} parcelas de ` : ""}conta a ${a.tipo}: ${a.descricao}`,
          valor_total: brl(a.valor),
          emissao: a.data_emissao,
          vencimento: a.data_vencimento,
          categoria: `${nomes.categoria.categoria_pai?.nome ? `${nomes.categoria.categoria_pai.nome} › ` : ""}${nomes.categoria.nome}`,
          fornecedor: nomes.fornecedor?.nome,
          cliente: nomes.cliente?.nome,
          centro_custo: nomes.centro?.nome,
          parcelas,
          observacoes: a.observacoes,
        }
      },
      async execute(a) {
        const comum = {
          descricao: a.descricao,
          data_emissao: a.data_emissao,
          categoria_id: a.categoria_id,
          centro_custo_id: a.centro_custo_id ?? null,
          observacoes: a.observacoes,
        }
        if (a.tipo === "pagar") {
          const criado =
            a.parcelas > 1
              ? await createPayableInstallments(
                  createPayableInstallmentSchema.parse({ ...comum, valor_total: a.valor, total_parcelas: a.parcelas, primeiro_vencimento: a.data_vencimento, fornecedor_id: a.fornecedor_id ?? null }),
                  ctx.userId
                )
              : await createPayable(
                  createPayableSchema.parse({ ...comum, valor: a.valor, data_vencimento: a.data_vencimento, fornecedor_id: a.fornecedor_id ?? null }),
                  ctx.userId
                )
          const ids = (Array.isArray(criado) ? criado : [criado]).map((c: { id: number }) => c.id)
          return { contas_criadas: ids }
        }
        const criado =
          a.parcelas > 1
            ? await createReceivableInstallments(
                createReceivableInstallmentSchema.parse({ ...comum, valor_total: a.valor, total_parcelas: a.parcelas, primeiro_vencimento: a.data_vencimento, cliente_id: a.cliente_id ?? null }),
                ctx.userId
              )
            : await createReceivable(
                createReceivableSchema.parse({ ...comum, valor: a.valor, data_vencimento: a.data_vencimento, cliente_id: a.cliente_id ?? null }),
                ctx.userId
              )
        const ids = (Array.isArray(criado) ? criado : [criado]).map((c: { id: number }) => c.id)
        return { contas_criadas: ids }
      },
    }
  )

  write(
    "editar_conta",
    {
      title: "Editar conta a pagar ou a receber",
      description: "Altera campos de uma conta. Mande só o que muda; o resto continua como está.",
      module: modulo,
      input: {
        tipo: zTipo,
        id: z.number().int().positive(),
        descricao: z.string().min(1).max(200).optional(),
        valor: zValor.optional(),
        data_emissao: zData.optional(),
        data_vencimento: zData.optional(),
        categoria_id: z.number().int().positive().optional(),
        fornecedor_id: z.number().int().positive().nullable().optional(),
        cliente_id: z.number().int().positive().nullable().optional(),
        centro_custo_id: z.number().int().positive().nullable().optional(),
        observacoes: z.string().max(4000).nullable().optional(),
      },
    },
    {
      async preview(a) {
        const conta = await carregarConta(a.tipo, a.id)
        const campos = ["descricao", "valor", "data_emissao", "data_vencimento", "categoria_id", "fornecedor_id", "cliente_id", "centro_custo_id", "observacoes"] as const
        const atual: Record<string, unknown> = {
          descricao: conta.descricao,
          valor: Number(conta.valor_total),
          data_emissao: fromDateOnlyDb(conta.data_emissao),
          data_vencimento: fromDateOnlyDb(conta.data_vencimento),
          categoria_id: conta.categoria_id,
          fornecedor_id: "fornecedor_id" in conta ? conta.fornecedor_id : undefined,
          cliente_id: "cliente_id" in conta ? conta.cliente_id : undefined,
          centro_custo_id: conta.centro_custo_id,
          observacoes: conta.observacoes,
        }
        const mudancas = campos
          .filter((campo) => a[campo] !== undefined && a[campo] !== atual[campo])
          .map((campo) => ({ campo, de: atual[campo] ?? null, para: a[campo] ?? null }))
        if (mudancas.length === 0) throw new McpToolError("Nada a alterar: os valores informados já são os atuais.")
        if (a.categoria_id || a.fornecedor_id || a.cliente_id || a.centro_custo_id) {
          await nomesDoLancamento({
            categoria_id: a.categoria_id ?? conta.categoria_id,
            fornecedor_id: a.fornecedor_id,
            cliente_id: a.cliente_id,
            centro_custo_id: a.centro_custo_id,
          })
        }
        return { conta: rotulo(a.tipo, a.id), descricao_atual: conta.descricao, status: conta.status, mudancas }
      },
      async execute(a) {
        const conta = await carregarConta(a.tipo, a.id)
        const comum = {
          descricao: a.descricao ?? conta.descricao,
          valor: a.valor ?? Number(conta.valor_total),
          data_emissao: a.data_emissao ?? fromDateOnlyDb(conta.data_emissao),
          data_vencimento: a.data_vencimento ?? fromDateOnlyDb(conta.data_vencimento),
          categoria_id: a.categoria_id ?? conta.categoria_id,
          centro_custo_id: a.centro_custo_id !== undefined ? a.centro_custo_id : conta.centro_custo_id,
          observacoes: a.observacoes !== undefined ? a.observacoes : conta.observacoes,
        }
        if (a.tipo === "pagar") {
          const fornecedorAtual = "fornecedor_id" in conta ? conta.fornecedor_id : null
          await updatePayable(
            a.id,
            updatePayableSchema.parse({ ...comum, fornecedor_id: a.fornecedor_id !== undefined ? a.fornecedor_id : fornecedorAtual }),
            { allowLocked: ctx.isAdmin, userId: ctx.userId }
          )
        } else {
          const clienteAtual = "cliente_id" in conta ? conta.cliente_id : null
          await updateReceivable(
            a.id,
            updateReceivableSchema.parse({ ...comum, cliente_id: a.cliente_id !== undefined ? a.cliente_id : clienteAtual })
          )
        }
        return { conta: rotulo(a.tipo, a.id) }
      },
    }
  )

  /* ------------------------------ baixa ------------------------------ */

  write(
    "baixar_conta",
    {
      title: "Dar baixa (pagar ou receber)",
      description:
        "Registra o pagamento de uma conta a pagar ou o recebimento de uma conta a receber, na conta bancária informada, com juros/descontos. Opcionalmente anexa o comprovante e acrescenta uma observação. Baixa parcial é aceita. Antes, consulte guia com assunto \"baixa-com-comprovante\".",
      module: modulo,
      input: {
        tipo: zTipo,
        id: z.number().int().positive(),
        conta_bancaria_id: z.number().int().positive(),
        valor: zValor.describe("Valor que saiu/entrou no banco"),
        data: zData.describe("Data do pagamento/recebimento"),
        juros: z.number().min(0).optional().default(0),
        descontos: z.number().min(0).optional().default(0),
        ajustar_valor_total: z.boolean().optional().describe("Só pagar: fecha a conta pelo valor pago, mesmo menor que o total"),
        observacao: z.string().max(1000).optional(),
        comprovante: zArquivo.optional(),
      },
    },
    {
      async preview(a) {
        const conta = await carregarConta(a.tipo, a.id)
        if (!STATUS_ABERTOS.includes(conta.status)) {
          throw new McpToolError(`${rotulo(a.tipo, a.id)} está ${conta.status}; só conta em aberto recebe baixa.`)
        }
        if (a.tipo === "receber" && a.ajustar_valor_total) throw new McpToolError("ajustar_valor_total vale só para conta a pagar.")

        const banco = await prisma.contasBancaria.findUnique({ where: { id: a.conta_bancaria_id } })
        if (!banco?.ativo) throw new McpToolError("Conta bancária não encontrada ou inativa.")

        const total = Number(conta.valor_total)
        const emAberto = Number((total - conta.pago).toFixed(2))
        const amortizado = Number(calculateAmortizedAmount(a.valor, a.juros, a.descontos).toFixed(2))
        if (amortizado <= 0) throw new McpToolError("O valor abatido da conta precisa ser maior que zero.")
        if (amortizado > emAberto + 0.004) {
          throw new McpToolError(`Abate ${brl(amortizado)}, mas a conta tem só ${brl(emAberto)} em aberto.`)
        }
        const restante = Number((emAberto - amortizado).toFixed(2))
        const saldoDepois = Number(banco.saldo_atual) + (a.tipo === "pagar" ? -a.valor : a.valor)

        return {
          conta: rotulo(a.tipo, a.id),
          descricao: conta.descricao,
          [a.tipo === "pagar" ? "fornecedor" : "cliente"]: conta.contraparte?.nome ?? null,
          vencimento: fromDateOnlyDb(conta.data_vencimento),
          valor_da_conta: brl(total),
          em_aberto_antes: brl(emAberto),
          movimento_no_banco: `${a.tipo === "pagar" ? "saída" : "entrada"} de ${brl(a.valor)} em ${a.data}`,
          juros: a.juros ? brl(a.juros) : undefined,
          descontos: a.descontos ? brl(a.descontos) : undefined,
          abatido_da_conta: brl(amortizado),
          situacao_depois:
            restante <= 0.004 || a.ajustar_valor_total ? "quitada" : `parcial, restando ${brl(restante)}`,
          conta_bancaria: banco.nome,
          saldo_bancario: `${brl(banco.saldo_atual)} → ${brl(saldoDepois)}`,
          comprovante: a.comprovante ? describeArquivo(a.comprovante as ArquivoEntrada) : "nenhum",
          observacao: a.observacao,
        }
      },
      async execute(a, confirmacao) {
        // A confirmação vira chave de idempotência: repetir a chamada não paga duas vezes.
        const idempotencyKey = `mcp-baixa-${createHash("sha256").update(confirmacao).digest("hex").slice(0, 40)}`
        const jaFeita = await prisma.idempotencyLog.findUnique({ where: { key: idempotencyKey } })
        if (jaFeita) {
          return { conta: rotulo(a.tipo, a.id), aviso: "Esta baixa já foi gravada com este código; nada foi repetido." }
        }
        if (a.tipo === "pagar") {
          await payBill(
            payBillSchema.parse({
              conta_pagar_id: a.id, conta_bancaria_id: a.conta_bancaria_id, valor: a.valor, data_pagamento: a.data,
              juros: a.juros, descontos: a.descontos, ajustar_valor_total: a.ajustar_valor_total, idempotencyKey,
            }),
            ctx.userId
          )
        } else {
          await receiveBill(
            receiveBillSchema.parse({
              conta_receber_id: a.id, conta_bancaria_id: a.conta_bancaria_id, valor: a.valor, data_recebimento: a.data,
              juros: a.juros, descontos: a.descontos, idempotencyKey,
            }),
            ctx.userId
          )
        }

        const depois = await carregarConta(a.tipo, a.id)
        const lancamento = depois.lancamentos.at(-1)
        const resultado: Record<string, unknown> = {
          conta: rotulo(a.tipo, a.id),
          situacao_da_conta: depois.status,
          em_aberto: Number(depois.valor_total) - depois.pago,
          lancamento_id: lancamento?.id ?? null,
        }

        // Anexo e observação vêm depois da baixa: se falharem, a baixa já está feita e isso é dito.
        try {
          const anexos = parseAnexos(depois.anexos)
          if (a.comprovante) {
            anexos.push(
              await enviarAnexo({
                pasta: pasta(a.tipo), contaId: a.id, arquivo: a.comprovante as ArquivoEntrada, userId: ctx.userId,
                observacao: `Comprovante da baixa de ${brl(a.valor)} em ${a.data}${lancamento ? ` (lançamento #${lancamento.id})` : ""}`,
              })
            )
          }
          const observacoes = a.observacao
            ? appendObservacao(depois.observacoes, `Baixa de ${brl(a.valor)} em ${a.data}: ${a.observacao}`, ctx.userName, ctx.clientName)
            : undefined
          if (a.comprovante || observacoes !== undefined) await salvarAnexos(a.tipo, a.id, anexos, observacoes)
          resultado.comprovante = a.comprovante ? "anexado" : "nenhum"
        } catch (error) {
          resultado.aviso = `Baixa gravada, mas o comprovante/observação falhou: ${(error as Error).message}. Use anexar_arquivo para tentar de novo.`
        }
        return resultado
      },
    }
  )

  write(
    "estornar_baixa",
    {
      title: "Estornar baixa",
      description: "Desfaz uma baixa (pagamento ou recebimento) pelo id do lançamento. O valor volta para a conta e o saldo bancário é corrigido. Lançamento em revisão encerrada não pode ser estornado.",
      module: modulo,
      destructive: true,
      input: { tipo: zTipo, lancamento_id: z.number().int().positive() },
    },
    {
      async preview(a) {
        const lanc = await prisma.lancamento.findUnique({
          where: { id: a.lancamento_id },
          include: { conta_bancaria: { select: { nome: true, saldo_atual: true } }, conferencia_sessoes: { select: { status: true } } },
        })
        if (!lanc) throw new McpToolError("Lançamento não encontrado.")
        const contaId = a.tipo === "pagar" ? lanc.conta_pagar_id : lanc.conta_receber_id
        if (!contaId) throw new McpToolError(`O lançamento #${a.lancamento_id} não é baixa de conta a ${a.tipo}.`)
        if (lanc.conferencia_sessoes?.status === "LOCKED") throw new McpToolError("Lançamento está numa revisão encerrada; reabra a revisão antes.")
        const conta = await carregarConta(a.tipo, contaId)
        return {
          lancamento: `#${lanc.id} · ${fromDateOnlyDb(lanc.data_lancamento)} · ${brl(lanc.valor)}`,
          conta: `${rotulo(a.tipo, contaId)} · ${conta.descricao}`,
          efeito_na_conta: `volta a ter ${brl(Number(conta.valor_total) - conta.pago + Number(lanc.valor))} em aberto (aprox.)`,
          efeito_no_banco: lanc.conta_bancaria
            ? `${lanc.conta_bancaria.nome}: ${a.tipo === "pagar" ? "+" : "−"}${brl(lanc.valor)}`
            : "sem conta bancária",
          conferido: lanc.status_conferencia,
        }
      },
      async execute(a) {
        if (a.tipo === "pagar") await revertPayable(a.lancamento_id)
        else await revertReceivable(a.lancamento_id)
        return { estornado: a.lancamento_id }
      },
    }
  )

  /* ------------------------------ anexos ------------------------------ */

  direct(
    "anexar_arquivo",
    {
      title: "Anexar arquivo a uma conta",
      description: "Anexa um comprovante, nota ou boleto a uma conta a pagar ou a receber e, se quiser, acrescenta uma observação. Não mexe em valores.",
      module: modulo,
      input: {
        tipo: zTipo,
        id: z.number().int().positive(),
        arquivo: zArquivo,
        observacao: z.string().max(1000).optional(),
      },
    },
    async (a) => {
      const conta = await carregarConta(a.tipo, a.id)
      describeArquivo(a.arquivo as ArquivoEntrada)
      const anexo = await enviarAnexo({
        pasta: pasta(a.tipo), contaId: a.id, arquivo: a.arquivo as ArquivoEntrada, userId: ctx.userId, observacao: a.observacao,
      })
      const observacoes = a.observacao ? appendObservacao(conta.observacoes, a.observacao, ctx.userName, ctx.clientName) : undefined
      await salvarAnexos(a.tipo, a.id, [...parseAnexos(conta.anexos), anexo], observacoes)
      return { conta: rotulo(a.tipo, a.id), anexado: anexo.nome, tamanho_bytes: anexo.tamanho }
    }
  )
}
