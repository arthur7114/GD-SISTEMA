import { IntegracaoFinanceiraStatus, PedidoCompraStatus } from "@prisma/client"
import { z } from "zod"

import { criarPedidoCompraComItens } from "@/actions/pedido_compra/create-pedido-compra-db"
import { editarPedidoCompraComItens } from "@/actions/pedido_compra/edit-pedido-compra-db"
import { isPedidoEditLocked } from "@/actions/pedido_compra/edit-lock"
import { getPedidoCompraDetalhado } from "@/actions/pedido_compra/get-pedido-compra-detalhado-db"
import { listarPedidosCompra } from "@/actions/pedido_compra/listar-pedido-compra-db"
import {
  calculatePedidoAmount,
  estornarIntegracaoFinanceiraPedido,
} from "@/actions/pedido_compra/manage-finance-integration"
import { atualizarStatusPedidoCompra } from "@/actions/pedido_compra/update-pedido-compra-status-db"
import { fromDateOnlyDb } from "@/lib/date-only"
import { brl, McpToolError } from "@/lib/mcp/context"
import { MODULO_COMPRAS, type Toolkit } from "@/lib/mcp/toolkit"
import { formatPedidoId } from "@/lib/pedido-compra-utils"
import { prisma } from "@/lib/prisma"

const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
const zCategoria = z.enum(["TELHA", "MADEIRA", "MATERIAIS", "ANDAIMES"])
const zStatus = z.enum(["RASCUNHO", "PENDENTE", "APROVADO", "EM_COMPRA", "AGUARDANDO_PAGAMENTO", "AGUARDANDO_ENTREGA", "ENTREGUE", "CANCELADO"])
const zItem = z.object({
  descricao: z.string().min(1),
  quantidade: z.number().positive(),
  preco_unitario: z.number().min(0),
  tamanho: z.number().positive().optional().describe("Só madeira: comprimento; entra na conta do total"),
  total: z.number().min(0).optional().describe("Omitir para calcular como na tela"),
})

const ORDEM_STATUS: PedidoCompraStatus[] = [
  "RASCUNHO", "PENDENTE", "APROVADO", "EM_COMPRA", "AGUARDANDO_PAGAMENTO", "AGUARDANDO_ENTREGA", "ENTREGUE",
]
const integraNoFinanceiro = (status: PedidoCompraStatus) =>
  status !== "CANCELADO" && ORDEM_STATUS.indexOf(status) >= ORDEM_STATUS.indexOf("AGUARDANDO_PAGAMENTO")

type ItemEntrada = z.infer<typeof zItem>

/** Mesma conta da tela: madeira com tamanho = qtd × preço × tamanho. */
function montarItens(categoria: string, itens: ItemEntrada[]) {
  return itens.map((item) => {
    const usaTamanho = categoria === "MADEIRA" && item.tamanho && item.tamanho > 0
    const total = item.total ?? Number((item.quantidade * item.preco_unitario * (usaTamanho ? item.tamanho! : 1)).toFixed(2))
    return {
      descricao: item.descricao,
      quantidade: item.quantidade,
      preco_unitario: item.preco_unitario,
      tamanho: categoria === "MADEIRA" ? (item.tamanho ?? null) : null,
      total,
    }
  })
}

function valorDoPedido(itens: Array<{ total: number }>, frete?: number | null, valorFechado?: number | null) {
  return Number(calculatePedidoAmount({ itens, frete: frete ?? 0, valor_fechado: valorFechado ?? null }))
}

async function carregarPedido(id: number) {
  const pedido = await prisma.pedido_compra.findUnique({
    where: { id },
    include: {
      itens: { orderBy: { id: "asc" } },
      fornecedor: { select: { id: true, nome: true } },
      obra: { select: { id: true, titulo: true } },
      contas_pagar: {
        where: { status: { not: "CANCELADO" } },
        orderBy: { id: "desc" },
        take: 1,
        select: { id: true, status: true, valor_total: true, valor_pago: true },
      },
    },
  })
  if (!pedido) throw new McpToolError(`Pedido ${formatPedidoId(id)} não encontrado.`)
  return pedido
}

export function registerPedidos({ ctx, read, write }: Toolkit) {
  const modulo = MODULO_COMPRAS

  read(
    "listar_pedidos",
    {
      title: "Listar pedidos de compra",
      description: "Lista pedidos de compra com filtros por obra, fornecedor, status, categoria e texto. Traz valor e situação da conta a pagar vinculada.",
      module: modulo,
      input: {
        obra_id: z.number().int().positive().optional(),
        fornecedor_id: z.number().int().positive().optional(),
        status: zStatus.optional(),
        categoria: zCategoria.optional(),
        busca: z.string().optional(),
        pagina: z.number().int().min(1).optional().default(1),
        limite: z.number().int().min(1).max(100).optional().default(30),
      },
    },
    async (a) => {
      const result = await listarPedidosCompra({
        page: a.pagina,
        pageSize: a.limite,
        obraId: a.obra_id ?? null,
        fornecedorId: a.fornecedor_id ?? null,
        status: a.status ?? "TODOS",
        categoria: a.categoria ?? null,
        q: a.busca ?? null,
        orderBy: "created_at" as never,
        orderDir: "desc",
      })
      return {
        ...result,
        items: (result as { items?: Array<{ id: number }> }).items?.map((p) => ({ numero: formatPedidoId(p.id), ...p })),
      }
    }
  )

  read(
    "detalhar_pedido",
    {
      title: "Detalhar pedido de compra",
      description: "Mostra um pedido com itens, valores (orçado, itens, fechado, realizado), entrega e a conta a pagar vinculada.",
      module: modulo,
      input: { id: z.number().int().positive().describe("Número do pedido sem o prefixo, ex.: 359 para PC-0359") },
    },
    async ({ id }) => ({ numero: formatPedidoId(id), ...(await getPedidoCompraDetalhado(id)) })
  )

  const camposPedido = {
    fornecedor_id: z.number().int().positive().optional(),
    descricao: z.string().max(500).optional(),
    observacoes: z.string().max(4000).optional(),
    valor_fechado: z.number().positive().nullable().optional().describe("Valor negociado; quando informado substitui itens + frete"),
    frete: z.number().min(0).optional(),
    data_entrega: zData.optional(),
    endereco_entrega: z.string().max(500).optional(),
    nome_receptor: z.string().max(150).optional(),
    telefone_receptor: z.string().max(20).optional(),
    link_maps: z.string().max(500).optional(),
    nao_previsto: z.boolean().optional(),
    motivo_extra: z.string().max(2000).optional(),
  }

  write(
    "criar_pedido",
    {
      title: "Criar pedido de compra",
      description: "Cria um pedido de compra numa obra. Status padrão RASCUNHO; para já mandar a pagamento, crie e depois use mudar_status_pedido. Antes, consulte guia com assunto \"pedidos-de-compra\".",
      module: modulo,
      input: {
        obra_id: z.number().int().positive(),
        categoria: zCategoria,
        itens: z.array(zItem).min(1),
        status: z.enum(["RASCUNHO", "PENDENTE", "APROVADO", "EM_COMPRA"]).optional().default("RASCUNHO"),
        ...camposPedido,
      },
    },
    {
      async preview(a) {
        const [obra, fornecedor] = await Promise.all([
          prisma.obras.findUnique({ where: { id: a.obra_id }, select: { id: true, titulo: true, endereco_obra: true } }),
          a.fornecedor_id ? prisma.fornecedores.findUnique({ where: { id: a.fornecedor_id }, select: { nome: true } }) : null,
        ])
        if (!obra) throw new McpToolError("Obra não encontrada.")
        if (a.fornecedor_id && !fornecedor) throw new McpToolError("Fornecedor não encontrado.")
        const itens = montarItens(a.categoria, a.itens)
        const somaItens = itens.reduce((s, i) => s + i.total, 0)
        return {
          obra: `#${obra.id} ${obra.titulo ?? obra.endereco_obra}`,
          categoria: a.categoria,
          status: a.status,
          fornecedor: fornecedor?.nome ?? "sem fornecedor",
          itens: itens.map((i) => ({ ...i, total: brl(i.total) })),
          soma_itens: brl(somaItens),
          frete: a.frete ? brl(a.frete) : undefined,
          valor_fechado: a.valor_fechado ? brl(a.valor_fechado) : undefined,
          valor_do_pedido: brl(valorDoPedido(itens, a.frete, a.valor_fechado)),
          entrega: a.data_entrega,
        }
      },
      async execute(a) {
        const result = await criarPedidoCompraComItens({
          ...a,
          valor_fechado: a.valor_fechado ?? null,
          itens: montarItens(a.categoria, a.itens),
          actorUserId: ctx.userId,
        })
        return { pedido: formatPedidoId(result.pedidoCompraId), id: result.pedidoCompraId }
      },
    }
  )

  write(
    "editar_pedido",
    {
      title: "Editar pedido de compra",
      description:
        "Altera um pedido. Mande só o que muda; `itens`, se enviado, substitui a lista inteira. Pedido integrado e ainda não pago também atualiza a conta a pagar. Pedido com pagamento feito não pode ser editado.",
      module: modulo,
      input: {
        id: z.number().int().positive(),
        categoria: zCategoria.optional(),
        itens: z.array(zItem).min(1).optional(),
        ...camposPedido,
      },
    },
    {
      async preview(a) {
        const pedido = await carregarPedido(a.id)
        const conta = pedido.contas_pagar[0]
        if (isPedidoEditLocked({ integracaoStatus: pedido.financeiro_integracao_status, contaAtivaValorPago: Number(conta?.valor_pago ?? 0) })) {
          throw new McpToolError("Pedido com pagamento registrado: estorne a baixa antes de editar.")
        }
        const categoria = a.categoria ?? pedido.categoria
        const itensAtuais = pedido.itens.map((i) => ({ total: Number(i.total) }))
        const itensNovos = a.itens ? montarItens(categoria, a.itens) : itensAtuais
        const valorFechado = a.valor_fechado !== undefined ? a.valor_fechado : pedido.valor_fechado == null ? null : Number(pedido.valor_fechado)
        const antes = valorDoPedido(itensAtuais, Number(pedido.frete ?? 0), pedido.valor_fechado == null ? null : Number(pedido.valor_fechado))
        const depois = valorDoPedido(itensNovos, a.frete ?? Number(pedido.frete ?? 0), valorFechado)

        const mudancas = Object.entries(a)
          .filter(([campo, valor]) => campo !== "id" && valor !== undefined)
          .map(([campo, valor]) => ({
            campo,
            de: campo === "itens" ? `${pedido.itens.length} itens` : ((pedido as Record<string, unknown>)[campo] ?? null),
            para: campo === "itens" ? `${(valor as unknown[]).length} itens` : valor,
          }))
        if (mudancas.length === 0) throw new McpToolError("Nada a alterar.")

        return {
          pedido: formatPedidoId(pedido.id),
          descricao: pedido.descricao,
          status: pedido.status,
          mudancas,
          valor_do_pedido: `${brl(antes)} → ${brl(depois)}`,
          conta_a_pagar: conta
            ? `#${conta.id} passa de ${brl(conta.valor_total)} para ${brl(depois)}`
            : "sem conta a pagar vinculada",
        }
      },
      async execute(a) {
        const p = await carregarPedido(a.id)
        const categoria = a.categoria ?? p.categoria
        const itens = a.itens
          ? montarItens(categoria, a.itens)
          : p.itens.map((i) => ({
              descricao: i.descricao,
              quantidade: Number(i.quantidade),
              preco_unitario: Number(i.preco_unitario),
              tamanho: i.tamanho == null ? null : Number(i.tamanho),
              total: Number(i.total),
              componente: i.componente,
            }))
        const pick = <T,>(novo: T | undefined, atual: T) => (novo !== undefined ? novo : atual)

        await editarPedidoCompraComItens({
          pedidoCompraId: p.id,
          obra_id: p.obra_id,
          categoria,
          status: p.status,
          valor_orcado: p.valor_orcado == null ? null : Number(p.valor_orcado),
          valor_fechado: pick(a.valor_fechado, p.valor_fechado == null ? null : Number(p.valor_fechado)),
          frete: pick(a.frete, p.frete == null ? null : Number(p.frete)),
          descricao: pick(a.descricao, p.descricao),
          observacoes: pick(a.observacoes, p.observacoes),
          nao_previsto: pick(a.nao_previsto, p.nao_previsto),
          motivo_extra: pick(a.motivo_extra, p.motivo_extra),
          fornecedor_id: pick(a.fornecedor_id, p.fornecedor_id),
          data_entrega: pick(a.data_entrega, fromDateOnlyDb(p.data_entrega)),
          endereco_entrega: pick(a.endereco_entrega, p.endereco_entrega),
          nome_receptor: pick(a.nome_receptor, p.nome_receptor),
          telefone_receptor: pick(a.telefone_receptor, p.telefone_receptor),
          link_maps: pick(a.link_maps, p.link_maps),
          itens,
          actorUserId: ctx.userId,
        })
        return { pedido: formatPedidoId(p.id) }
      },
    }
  )

  write(
    "mudar_status_pedido",
    {
      title: "Mudar status do pedido de compra",
      description:
        "Troca o status de um pedido. Ao chegar em AGUARDANDO_PAGAMENTO (ou depois) sem integração, cria a conta a pagar: informe data_emissao e data_vencimento. Fornecedor e valor do pedido são obrigatórios a partir de APROVADO.",
      module: modulo,
      input: {
        id: z.number().int().positive(),
        status: zStatus,
        data_emissao: zData.optional().describe("Para criar a conta a pagar"),
        data_vencimento: zData.optional().describe("Para criar a conta a pagar"),
        numero_documento: z.string().max(50).optional(),
        observacoes_financeiro: z.string().max(1000).optional(),
      },
    },
    {
      async preview(a) {
        const pedido = await carregarPedido(a.id)
        if (pedido.status === a.status) throw new McpToolError(`O pedido já está em ${a.status}.`)
        const valor = valorDoPedido(
          pedido.itens.map((i) => ({ total: Number(i.total) })),
          Number(pedido.frete ?? 0),
          pedido.valor_fechado == null ? null : Number(pedido.valor_fechado)
        )
        const vaiIntegrar =
          integraNoFinanceiro(a.status as PedidoCompraStatus) &&
          pedido.financeiro_integracao_status !== IntegracaoFinanceiraStatus.INTEGRADO &&
          pedido.contas_pagar.length === 0
        if (vaiIntegrar) {
          if (!pedido.fornecedor_id) throw new McpToolError("Defina o fornecedor antes (editar_pedido).")
          if (!a.data_emissao || !a.data_vencimento) {
            throw new McpToolError("Este status cria a conta a pagar: informe data_emissao e data_vencimento.")
          }
        }
        return {
          pedido: formatPedidoId(pedido.id),
          descricao: pedido.descricao,
          status: `${pedido.status} → ${a.status}`,
          valor_do_pedido: brl(valor),
          financeiro: vaiIntegrar
            ? `cria conta a pagar de ${brl(valor)} para ${pedido.fornecedor?.nome}, emissão ${a.data_emissao}, vencimento ${a.data_vencimento}`
            : pedido.contas_pagar[0]
              ? `já tem a conta a pagar #${pedido.contas_pagar[0].id}`
              : "não mexe no financeiro",
        }
      },
      async execute(a) {
        const pedido = await carregarPedido(a.id)
        const integration =
          a.data_emissao && a.data_vencimento && pedido.fornecedor_id
            ? {
                fornecedorId: pedido.fornecedor_id,
                dataEmissao: a.data_emissao,
                dataVencimento: a.data_vencimento,
                numeroDocumento: a.numero_documento ?? null,
                observacoes: a.observacoes_financeiro ?? null,
              }
            : undefined
        const result = await atualizarStatusPedidoCompra(a.id, a.status, ctx.userId, integration)
        const depois = await carregarPedido(a.id)
        return {
          pedido: formatPedidoId(a.id),
          status_do_pedido: result.status,
          conta_a_pagar: depois.contas_pagar[0] ? { id: depois.contas_pagar[0].id, valor: depois.contas_pagar[0].valor_total } : null,
        }
      },
    }
  )

  write(
    "estornar_integracao_pedido",
    {
      title: "Desfazer integração financeira do pedido",
      description: "Cancela a conta a pagar criada pelo pedido e volta o pedido para não integrado. Com pagamento já feito, só ADMIN/DEV.",
      module: modulo,
      destructive: true,
      input: { id: z.number().int().positive() },
    },
    {
      async preview(a) {
        const pedido = await carregarPedido(a.id)
        const conta = pedido.contas_pagar[0]
        if (pedido.financeiro_integracao_status !== IntegracaoFinanceiraStatus.INTEGRADO) {
          throw new McpToolError("Pedido não está integrado ao financeiro.")
        }
        const pago = Number(conta?.valor_pago ?? 0)
        if (pago > 0 && !ctx.isAdmin) throw new McpToolError("A conta já tem pagamento; só ADMIN/DEV pode estornar.")
        return {
          pedido: formatPedidoId(pedido.id),
          conta_a_pagar: conta ? `#${conta.id} (${brl(conta.valor_total)}, pago ${brl(pago)}) será cancelada` : "nenhuma",
          aviso: pago > 0 ? "Há pagamento registrado: o estorno devolve o valor ao saldo bancário." : undefined,
        }
      },
      async execute(a) {
        await estornarIntegracaoFinanceiraPedido(a.id, ctx.userId, { confirmedFinancialReversal: true, isAdminOrDev: ctx.isAdmin })
        return { pedido: formatPedidoId(a.id) }
      },
    }
  )
}
