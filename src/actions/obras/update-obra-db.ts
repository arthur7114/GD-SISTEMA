"use server"

import { prisma } from "@/lib/prisma"
import { PagamentoStatus, PedidoCategoria, PedidoCompraStatus, ObraStatus, Prisma } from "@prisma/client"
import { parseDateOnlyInput } from "@/lib/date-only"
import { BudgetSnapshotService } from "@/services/budget-snapshot.service"
import { syncObraReceivables } from "@/actions/financeiro/receivables/sync-obra-receivables"
import { syncObraPayables } from "@/actions/financeiro/payables/sync-obra-payables"
import { notifyContaPagarCriadaById, notifyContaReceberCriadaById } from "@/lib/email/notifications"
import { dataConclusaoAoFinalizar, efeitosDaFinalizacao } from "@/app/obras/lib/finalizacao"

type Id = number | string

type PedidoItemInput = {
  id?: Id
  _delete?: boolean
  descricao?: string
  quantidade?: number | string
  tamanho?: number | string
  preco_unitario?: number | string
  total?: number | string
}

type ImagemInput = {
  id?: number | string
  url?: string
  ordem?: number
  legenda?: string
  _delete?: boolean
}

export type UpdateObraPayload = {
  obra?: {
    titulo?: string
    endereco_obra?: string
    maps_url?: string
    tipo_obra?: string
    largura?: number | string
    comprimento?: number | string
    largura_maior?: number | string | null
    largura_menor?: number | string | null
    comprimento_maior?: number | string | null
    comprimento_menor?: number | string | null
    is_l_shape?: boolean
    telha_escolhida?: string
    observacoes?: string | null
    status?: string
    data_criacao?: string | Date | null
    data_inicio_obra?: string | Date | null
    data_fim_obra?: string | Date | null
    data_contrato?: string | Date | null
    data_conclusao?: string | Date | null
  }
  financeiro?: {
    valor_obra?: number | string
    valor_mao_de_obra?: number | string
    pagamento_entrada?: number | string
    forma_pagamento_entrada?: string | null
    status_pagamento_entrada?: string | null
    pagamento_quitacao?: number | string
    forma_pagamento_quitacao?: string | null
    status_pagamento_quitacao?: string | null
  }
  imagens?: {
    replace?: boolean
    list?: ImagemInput[]
  }
  pedidoCompra?: {
    categoria?: PedidoCategoria
    itens?: PedidoItemInput[]
  }
}

type UpdateObraResult =
  | { ok: true; status: 200; data: { id: number } }
  | { ok: false; status: number; code: string; message: string }

const n = (v: unknown) => {
  if (v === undefined || v === null || v === "") return undefined
  const num = Number(String(v).replace(",", "."))
  return Number.isFinite(num) ? num : undefined
}

function normalizeStr(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
}

function mapPagamentoStatus(raw?: string | null): PagamentoStatus | undefined {
  if (!raw) return undefined
  if (Object.values(PagamentoStatus).includes(raw as PagamentoStatus)) return raw as PagamentoStatus

  const normalized = normalizeStr(raw)
  if (normalized === "efetuado") return PagamentoStatus.EFETUADO
  if (normalized === "pendente") return PagamentoStatus.PENDENTE
  return undefined
}

function parseOptionalDateOnly(value: string | Date | null | undefined) {
  return value ? parseDateOnlyInput(value) : null
}

export async function updateObraDB(obraId: Id, payload: UpdateObraPayload, userId: Id): Promise<UpdateObraResult> {
  const id = Number(obraId)
  if (!id || Number.isNaN(id)) {
    return { ok: false as const, status: 400, code: "OBRA_ID_INVALIDO", message: "ID da obra inválido." }
  }

  const obra = await prisma.obras.findUnique({
    where: { id },
    select: { id: true, status: true, data_conclusao: true },
  })

  if (!obra) {
    return { ok: false as const, status: 404, code: "OBRA_NAO_ENCONTRADA", message: "Obra não encontrada." }
  }

  // Ids das contas auto-geradas, para notificar após o commit (fora da transação).
  let createdReceivableIds: number[] = []
  let createdPayableIds: number[] = []

  try {
    const result = await prisma.$transaction(async (tx) => {
      /* ================= OBRA ================= */
      console.log("Payload recebido updateObraDB:", JSON.stringify(payload, null, 2))

      const obraData: Prisma.obrasUpdateInput = {
        updatedBy: { connect: { id: Number(userId) } },
      }

      let finalizandoAgora = false
      let shouldSyncBudgetSnapshot = false

      if (payload.obra) {
        obraData.titulo = payload.obra.titulo
        obraData.endereco_obra = payload.obra.endereco_obra
        obraData.maps_url = payload.obra.maps_url
        obraData.tipo_obra = payload.obra.tipo_obra
        obraData.largura = n(payload.obra.largura)
        obraData.comprimento = n(payload.obra.comprimento)
        obraData.largura_maior = n(payload.obra.largura_maior)
        obraData.largura_menor = n(payload.obra.largura_menor)
        obraData.comprimento_maior = n(payload.obra.comprimento_maior)
        obraData.comprimento_menor = n(payload.obra.comprimento_menor)
        if (payload.obra.is_l_shape !== undefined) {
          obraData.is_l_shape = payload.obra.is_l_shape
        }
        obraData.telha_escolhida = payload.obra.telha_escolhida
        if (payload.obra.telha_escolhida !== undefined) shouldSyncBudgetSnapshot = true
        obraData.observacoes = payload.obra.observacoes ?? undefined
        if (payload.obra.status) {
          const s = String(payload.obra.status).trim()
          const mapa: Record<string, ObraStatus> = {
            "Assinatura de contrato": "ASSINATURA_DE_CONTRATO",
            "Aguardando validação técnica": "AGUARDANDO_VALIDACAO_TECNICA",
            "Compras": "COMPRAS",
            "À iniciar": "A_INICIAR",
            "Execução": "EXECUCAO",
            "Aguardando pagamento": "AGUARDANDO_PAGAMENTO",
            "Pendência": "PENDENCIA",
            "Finalizado": "FINALIZADO",
          }
          const valid = mapa[s]
          if (valid) obraData.status = valid
        }
        if (payload.obra.data_criacao !== undefined) {
          const dCriacao = payload.obra.data_criacao
          obraData.data_criacao = parseOptionalDateOnly(dCriacao)
        }
        // Datas de prazo contratual
        if (payload.obra.data_inicio_obra !== undefined) {
          const dIni = payload.obra.data_inicio_obra;
          obraData.data_inicio_obra = parseOptionalDateOnly(dIni);
        }
        if (payload.obra.data_fim_obra !== undefined) {
          const dFim = payload.obra.data_fim_obra;
          obraData.data_fim_obra = parseOptionalDateOnly(dFim);
        }
        if (payload.obra.data_contrato !== undefined) {
          const dContrato = payload.obra.data_contrato;
          obraData.data_contrato = parseOptionalDateOnly(dContrato);
        }

        // Lógica de conclusão
        const oldStatus = obra.status
        const nextStatus = obraData.status ?? oldStatus
        const isFinalizingNow = nextStatus === ObraStatus.FINALIZADO && oldStatus !== ObraStatus.FINALIZADO

        // Data escolhida no diálogo; sem ela, a que ficou gravada (obra reaberta e
        // finalizada de novo não perde a data); sem nenhuma, hoje.
        if (isFinalizingNow) {
          const explicitConclusionDate = payload.obra.data_conclusao
          obraData.data_conclusao = dataConclusaoAoFinalizar(
            explicitConclusionDate ? parseDateOnlyInput(explicitConclusionDate) : null,
            obra.data_conclusao,
            new Date()
          )
          finalizandoAgora = true
        }
        // Fora da finalização, a data só muda quando vem no payload (edição das datas).
        else if (payload.obra.data_conclusao !== undefined) {
          const dConclusao = payload.obra.data_conclusao
          obraData.data_conclusao = parseOptionalDateOnly(dConclusao)
        }
      }

      if (payload.financeiro) {
        obraData.valor_obra = n(payload.financeiro.valor_obra)
        obraData.valor_mao_de_obra = n(payload.financeiro.valor_mao_de_obra)
        if (
          payload.financeiro.valor_obra !== undefined ||
          payload.financeiro.valor_mao_de_obra !== undefined ||
          payload.financeiro.pagamento_entrada !== undefined ||
          payload.financeiro.forma_pagamento_entrada !== undefined ||
          payload.financeiro.pagamento_quitacao !== undefined ||
          payload.financeiro.forma_pagamento_quitacao !== undefined
        ) {
          shouldSyncBudgetSnapshot = true
        }
        obraData.pagamento_entrada = n(payload.financeiro.pagamento_entrada)
        obraData.forma_pagamento_entrada = payload.financeiro.forma_pagamento_entrada
        obraData.pagamento_quitacao = n(payload.financeiro.pagamento_quitacao)
        obraData.forma_pagamento_quitacao = payload.financeiro.forma_pagamento_quitacao

        const entradaStatus = mapPagamentoStatus(payload.financeiro.status_pagamento_entrada)
        if (entradaStatus) obraData.status_pagamento_entrada = entradaStatus

        const quitacaoStatus = mapPagamentoStatus(payload.financeiro.status_pagamento_quitacao)
        if (quitacaoStatus) obraData.status_pagamento_quitacao = quitacaoStatus
      }

      console.log("ObraData final updateObraDB:", obraData)

      await tx.obras.update({
        where: { id },
        data: obraData,
      })

      if (shouldSyncBudgetSnapshot) {
        await BudgetSnapshotService.syncDerivedValues(id, Number(userId), tx)
      }

      if (payload.financeiro || payload.obra?.data_contrato || payload.obra?.data_criacao) {
        createdReceivableIds = await syncObraReceivables(tx, id, Number(userId))
        createdPayableIds = await syncObraPayables(tx, id, Number(userId))
      }

      /* ================= IMAGENS ================= */
      if (payload.imagens && payload.imagens.replace && Array.isArray(payload.imagens.list)) {
        // Delete all existing images for this obra
        await tx.obra_imagens.deleteMany({ where: { obra_id: id } })

        // Insert the new list (preserving order)
        const imgList = payload.imagens.list
          .filter((img) => String(img?.url ?? "").trim() !== "")
          .map((img, i) => ({
            obra_id: id,
            url: String(img.url ?? "").trim(),
            ordem: Number.isFinite(Number(img.ordem)) ? Number(img.ordem) : i + 1,
            legenda: img.legenda && String(img.legenda).trim() !== "" ? String(img.legenda).trim() : null,
          }))

        if (imgList.length > 0) {
          await tx.obra_imagens.createMany({ data: imgList })
        }
      }

      /* ================= PEDIDO COMPRA ================= */
      if (payload.pedidoCompra) {
        let pedido = await tx.pedido_compra.findFirst({
          where: { obra_id: id },
          select: { id: true },
        })

        if (!pedido) {
          if (!payload.pedidoCompra.categoria) {
            throw new Error("CATEGORIA_PEDIDO_OBRIGATORIA")
          }

          pedido = await tx.pedido_compra.create({
            data: {
              obra: { connect: { id } },
              categoria: payload.pedidoCompra.categoria,
            },
            select: { id: true },
          })
        }

        if (payload.pedidoCompra.itens) {
          await tx.pedido_itens.deleteMany({
            where: { pedido_compra_id: pedido.id },
          })

          const itensValidos = payload.pedidoCompra.itens.filter((i) => !i._delete)

          if (itensValidos.length) {
            await tx.pedido_itens.createMany({
              data: itensValidos.map((i) => ({
                pedido_compra_id: pedido!.id,
                descricao: i.descricao ?? "",
                quantidade: n(i.quantidade) ?? 0,
                tamanho: n(i.tamanho) ?? null,
                preco_unitario: n(i.preco_unitario) ?? 0,
                total: n(i.total) ?? 0,
              })),
            })
          }
        }
      }

      /* ================= FINALIZAÇÃO ================= */
      // Aplica sobre o estado já salvo acima, com a mesma regra que o diálogo
      // de finalizar mostra na tela (efeitosDaFinalizacao).
      if (finalizandoAgora) {
        const atual = await tx.obras.findUniqueOrThrow({
          where: { id },
          select: {
            pagamento_entrada: true,
            forma_pagamento_entrada: true,
            status_pagamento_entrada: true,
            pagamento_quitacao: true,
            forma_pagamento_quitacao: true,
            status_pagamento_quitacao: true,
            pedidos_compra: { select: { id: true, status: true } },
          },
        })

        const efeitos = efeitosDaFinalizacao({
          entrada: {
            valor: Number(atual.pagamento_entrada ?? 0),
            forma: atual.forma_pagamento_entrada,
            status: atual.status_pagamento_entrada,
          },
          quitacao: {
            valor: Number(atual.pagamento_quitacao ?? 0),
            forma: atual.forma_pagamento_quitacao,
            status: atual.status_pagamento_quitacao,
          },
          // O valor não entra na regra, só no aviso da tela.
          pedidos: atual.pedidos_compra.map((pedido) => ({ id: pedido.id, status: pedido.status, valor: 0 })),
        })

        if (efeitos.pagamentos.length > 0) {
          const pagamentos: Prisma.obrasUpdateInput = {}
          for (const pagamento of efeitos.pagamentos) {
            if (pagamento.parcela === "entrada") pagamentos.status_pagamento_entrada = PagamentoStatus.EFETUADO
            else pagamentos.status_pagamento_quitacao = PagamentoStatus.EFETUADO
          }
          await tx.obras.update({ where: { id }, data: pagamentos })
        }

        if (efeitos.pedidos.length > 0) {
          await tx.pedido_compra.updateMany({
            where: { obra_id: id, id: { in: efeitos.pedidos.map((pedido) => pedido.id) } },
            data: { status: PedidoCompraStatus.ENTREGUE },
          })
        }
      }

      await tx.auditLog.create({
        data: {
          user_id: Number(userId),
          action: "OBRA_UPDATE",
          entity: "obras",
          entity_id: id,
          detail: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
        },
      })

      return { id }
    })

    // Notifica as contas auto-geradas após o commit (fire-and-forget).
    for (const cId of createdReceivableIds) await notifyContaReceberCriadaById(cId)
    for (const cId of createdPayableIds) await notifyContaPagarCriadaById(cId)

    return { ok: true, status: 200, data: result }
  } catch (err: unknown) {
    const message = err instanceof Error && err.message ? err.message : "Erro ao salvar obra."
    const errorMessage = err instanceof Error ? err.message : String(err)
    const errorStack = err instanceof Error ? err.stack : ""

    console.error("[updateObraDB] Erro ao salvar obra:", errorMessage, errorStack)
    return {
      ok: false as const,
      status: 500,
      code: "UPDATE_FAILED",
      message,
    }
  }
}
