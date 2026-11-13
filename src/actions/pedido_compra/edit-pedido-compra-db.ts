import { prisma } from "@/lib/prisma"
import { parseDateOnlyInput } from "@/lib/date-only"
import { IntegracaoFinanceiraStatus, Prisma, PedidoCategoria, PedidoCompraStatus, StatusFinanceiro } from "@prisma/client"
import { calculatePedidoAmount } from "@/actions/pedido_compra/manage-finance-integration"
import { PEDIDO_EDIT_LOCK_MESSAGE, isPedidoEditLocked } from "@/actions/pedido_compra/edit-lock"

export type PedidoCompraEditErrorCode =
  | "PAYLOAD_INVALIDO"
  | "PEDIDO_NAO_ENCONTRADO"
  | "PEDIDO_INTEGRADO_FINANCEIRO"
  | "OBRA_NAO_ENCONTRADA"
  | "FORNECEDOR_NAO_ENCONTRADO"
  | "PEDIDO_UPDATE_FAILED"
  | "ITENS_REPLACE_FAILED"
  | "AUDIT_FAILED"

export class PedidoCompraEditError extends Error {
  code: PedidoCompraEditErrorCode
  step?: string
  details?: Record<string, unknown>
  constructor(
    code: PedidoCompraEditErrorCode,
    message: string,
    step?: string,
    details?: Record<string, unknown>
  ) {
    super(message)
    this.code = code
    this.step = step
    this.details = details
  }
}

type Decimalish = number | string | Prisma.Decimal
const d = (v: Decimalish): Prisma.Decimal => {
  if (v instanceof Prisma.Decimal) return v
  const s = typeof v === "string" ? v.replace(",", ".") : String(v)
  return new Prisma.Decimal(s || "0")
}

function normalizeStr(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
}

function mapCategoria(raw?: string | PedidoCategoria | null): PedidoCategoria | undefined {
  if (!raw) return undefined
  if (Object.values(PedidoCategoria).includes(raw as PedidoCategoria)) return raw as PedidoCategoria
  const n = normalizeStr(String(raw))
  if (n === "telha") return PedidoCategoria.TELHA
  if (n === "madeira") return PedidoCategoria.MADEIRA
  if (n === "materiais" || n === "material") return PedidoCategoria.MATERIAIS
  if (n === "andaimes" || n === "andaime") return PedidoCategoria.ANDAIMES
  return undefined
}

function mapStatus(raw?: string | PedidoCompraStatus | null): PedidoCompraStatus | undefined {
  if (!raw) return undefined
  if (Object.values(PedidoCompraStatus).includes(raw as PedidoCompraStatus)) return raw as PedidoCompraStatus
  const n = normalizeStr(String(raw))
  if (n === "rascunho") return PedidoCompraStatus.RASCUNHO
  if (n === "pendente") return PedidoCompraStatus.PENDENTE
  if (n === "aprovado") return PedidoCompraStatus.APROVADO
  if (n === "em compra" || n === "em_compra" || n === "emcompra") return PedidoCompraStatus.EM_COMPRA
  if (n === "aguardando pagamento" || n === "aguardando_pagamento") return PedidoCompraStatus.AGUARDANDO_PAGAMENTO
  if (n === "aguardando entrega" || n === "aguardando_entrega") return PedidoCompraStatus.AGUARDANDO_ENTREGA
  if (n === "entregue") return PedidoCompraStatus.ENTREGUE
  if (n === "cancelado") return PedidoCompraStatus.CANCELADO
  return undefined
}

export type PedidoItemInput = {
  descricao: string
  quantidade: Decimalish
  tamanho?: Decimalish | null
  preco_unitario: Decimalish
  total: Decimalish
  componente?: string | null
}

export type EditarPedidoCompraInput = {
  pedidoCompraId: number

  obra_id: number
  categoria: PedidoCategoria | string
  status?: PedidoCompraStatus | string | null

  valor_orcado?: Decimalish | null
  valor_realizado?: Decimalish | null
  /** Valor negociado com o fornecedor; quando presente substitui itens + frete. */
  valor_fechado?: Decimalish | null
  frete?: Decimalish | null

  descricao?: string | null
  observacoes?: string | null

  nao_previsto?: boolean
  motivo_extra?: string | null

  fornecedor_id?: number | null

  data_entrega?: string | Date | null
  endereco_entrega?: string | null
  nome_receptor?: string | null
  telefone_receptor?: string | null
  link_maps?: string | null

  itens: PedidoItemInput[]

  actorUserId: number
}

export type EditarPedidoCompraResult = {
  pedidoCompraId: number
  itensIds: number[]
}

export async function editarPedidoCompraComItens(
  input: EditarPedidoCompraInput
): Promise<EditarPedidoCompraResult> {
  if (!Number.isFinite(Number(input?.pedidoCompraId))) {
    throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "pedidoCompraId inválido.", "validate", {
      field: "pedidoCompraId",
    })
  }

  if (!Number.isFinite(Number(input?.obra_id))) {
    throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "obra_id inválido.", "validate", { field: "obra_id" })
  }

  const categoria = mapCategoria(input?.categoria as any)
  if (!categoria) {
    throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "categoria inválida.", "validate", { field: "categoria" })
  }

  if (input?.valor_fechado != null && !(Number(input.valor_fechado) > 0)) {
    throw new PedidoCompraEditError(
      "PAYLOAD_INVALIDO",
      "Valor fechado deve ser maior que zero. Deixe vazio para usar a soma dos itens.",
      "validate",
      { field: "valor_fechado" }
    )
  }

  const itens = Array.isArray(input?.itens) ? input.itens : []
  if (!itens.length) {
    throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "itens é obrigatório (mínimo 1).", "validate", { field: "itens" })
  }

  for (let i = 0; i < itens.length; i++) {
    const it = itens[i] as any
    if (!String(it?.descricao ?? "").trim()) {
      throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "Item sem descricao.", "validate", {
        index: i,
        field: "itens.descricao",
      })
    }
    const reqNum = ["quantidade", "preco_unitario", "total"] as const
    for (const k of reqNum) {
      if (!Number.isFinite(Number(it?.[k]))) {
        throw new PedidoCompraEditError("PAYLOAD_INVALIDO", `Item com número inválido: ${k}.`, "validate", {
          index: i,
          field: `itens.${k}`,
        })
      }
    }
    if (it?.tamanho != null && it?.tamanho !== "" && !Number.isFinite(Number(it?.tamanho))) {
      throw new PedidoCompraEditError("PAYLOAD_INVALIDO", "Item com tamanho inválido.", "validate", {
        index: i,
        field: "itens.tamanho",
      })
    }
  }

  const statusMapped = mapStatus(input.status ?? null) ?? PedidoCompraStatus.RASCUNHO

  return await prisma.$transaction(
    async (tx) => {
      // Serializa com a integração financeira: sem a trava, salvar o valor fechado
      // em paralelo à troca de status lia o pedido ainda "não integrado" e a conta
      // recém-criada ficava com o valor antigo.
      await tx.$queryRaw`SELECT id FROM pedido_compra WHERE id = ${Number(input.pedidoCompraId)} FOR UPDATE`

      const existing = await tx.pedido_compra.findUnique({
        where: { id: Number(input.pedidoCompraId) },
        select: { id: true, financeiro_integracao_status: true },
      })
      if (!existing) {
        throw new PedidoCompraEditError("PEDIDO_NAO_ENCONTRADO", "Pedido de compra não encontrado.", "load-pedido", {
          pedidoCompraId: input.pedidoCompraId,
        })
      }

      let contaParaSincronizar: { id: number } | null = null
      if (existing.financeiro_integracao_status === IntegracaoFinanceiraStatus.INTEGRADO) {
        const contaAtiva = await tx.contaPagar.findFirst({
          where: { pedido_compra_id: existing.id, status: { not: StatusFinanceiro.CANCELADO } },
          orderBy: [{ created_at: "desc" }, { id: "desc" }],
          select: { id: true, valor_pago: true },
        })

        if (isPedidoEditLocked({
          integracaoStatus: existing.financeiro_integracao_status,
          contaAtivaValorPago: Number(contaAtiva?.valor_pago ?? 0),
        })) {
          throw new PedidoCompraEditError(
            "PEDIDO_INTEGRADO_FINANCEIRO",
            PEDIDO_EDIT_LOCK_MESSAGE,
            "validate-financial-lock",
            { pedidoCompraId: existing.id, contaPagarId: contaAtiva?.id ?? null }
          )
        }

        contaParaSincronizar = contaAtiva
      }

      const obra = await tx.obras.findUnique({
        where: { id: Number(input.obra_id) },
        select: { id: true },
      })
      if (!obra) {
        throw new PedidoCompraEditError("OBRA_NAO_ENCONTRADA", "Obra não encontrada.", "load-obra", { obra_id: input.obra_id })
      }

      if (input.fornecedor_id != null) {
        const forn = await tx.fornecedores.findUnique({
          where: { id: Number(input.fornecedor_id) },
          select: { id: true },
        })
        if (!forn) {
          throw new PedidoCompraEditError("FORNECEDOR_NAO_ENCONTRADO", "Fornecedor não encontrado.", "load-fornecedor", {
            fornecedor_id: input.fornecedor_id,
          })
        }
      }

      try {
        await tx.pedido_compra.update({
          where: { id: Number(input.pedidoCompraId) },
          data: {
            obra: { connect: { id: obra.id } },
            categoria,
            status: statusMapped,

            valor_orcado: input.valor_orcado != null ? d(input.valor_orcado) : null,
            // Derivado do ledger (ADR-001): a edição do pedido nunca escreve aqui.
            // Antes, salvar com o campo vazio zerava o valor calculado.
            ...(input.valor_realizado != null ? { valor_realizado: d(input.valor_realizado) } : {}),
            // Diferente de valor_realizado: aqui o campo vazio é uma escolha
            // ("volta a valer o somatório dos itens"), então null é gravado.
            valor_fechado: input.valor_fechado != null ? d(input.valor_fechado) : null,
            frete: input.frete != null ? d(input.frete) : null,

            descricao: (input.descricao ?? "") || null,
            observacoes: (input.observacoes ?? "") || null,

            nao_previsto: input.nao_previsto ?? false,
            motivo_extra: (input.motivo_extra ?? "") || null,

            ...(input.fornecedor_id != null ? { fornecedor: { connect: { id: Number(input.fornecedor_id) } } } : { fornecedor: { disconnect: true } }),

            data_entrega: parseDateOnlyInput(input.data_entrega ?? null),
            endereco_entrega: (input.endereco_entrega ?? "") || null,
            nome_receptor: (input.nome_receptor ?? "") || null,
            telefone_receptor: (input.telefone_receptor ?? "") || null,
            link_maps: (input.link_maps ?? "") || null,
          },
          select: { id: true },
        })
      } catch (err: any) {
        throw new PedidoCompraEditError("PEDIDO_UPDATE_FAILED", "Erro ao atualizar pedido_compra.", "update-pedido", {
          err: String(err?.message ?? ""),
        })
      }

      let itensIds: number[] = []
      try {
        await tx.pedido_itens.deleteMany({ where: { pedido_compra_id: Number(input.pedidoCompraId) } })

        const rows = await Promise.all(
          itens.map((it) =>
            tx.pedido_itens.create({
              data: {
                pedido_compra: { connect: { id: Number(input.pedidoCompraId) } },
                descricao: String(it.descricao).trim(),
                quantidade: d(it.quantidade),
                tamanho: it.tamanho != null && it.tamanho !== "" ? d(it.tamanho as any) : null,
                preco_unitario: d(it.preco_unitario),
                total: d(it.total),
                componente: it.componente ?? null,
              },
              select: { id: true },
            })
          )
        )
        itensIds = rows.map((r) => r.id)
      } catch (err: any) {
        throw new PedidoCompraEditError("ITENS_REPLACE_FAILED", "Erro ao substituir itens do pedido.", "replace-itens", {
          err: String(err?.message ?? ""),
        })
      }

      if (contaParaSincronizar) {
        const pedidoAtualizado = await tx.pedido_compra.findUniqueOrThrow({
          where: { id: existing.id },
          select: {
            frete: true,
            valor_fechado: true,
            data_entrega: true,
            fornecedor_id: true,
            itens: { select: { total: true } },
          },
        })
        const novoValor = calculatePedidoAmount(pedidoAtualizado)

        await tx.contaPagar.update({
          where: { id: contaParaSincronizar.id },
          data: {
            valor_total: novoValor,
            ...(pedidoAtualizado.data_entrega ? { data_vencimento: pedidoAtualizado.data_entrega } : {}),
            fornecedor_id: pedidoAtualizado.fornecedor_id,
          },
        })
      }

      try {
        await tx.auditLog.create({
          data: {
            user_id: input.actorUserId ?? null,
            action: "PEDIDO_COMPRA_UPDATE",
            entity: "pedido_compra",
            entity_id: Number(input.pedidoCompraId),
            detail: {
              obra_id: input.obra_id,
              categoria,
              status: statusMapped,
              fornecedor_id: input.fornecedor_id ?? null,
              itens_count: itensIds.length,
            },
          },
        })
      } catch { }

      return { pedidoCompraId: Number(input.pedidoCompraId), itensIds }
    },
    { timeout: 120_000, maxWait: 20_000 }
  )
}
