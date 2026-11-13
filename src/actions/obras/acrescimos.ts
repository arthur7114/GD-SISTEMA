import { Prisma, StatusFinanceiro } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { fromDateOnlyDb, getTodayDateOnlyDate, parseDateOnlyInput } from "@/lib/date-only"
import { notifyContaReceberCriadaById } from "@/lib/email/notifications"
import { getReceivableCategoryId } from "@/actions/financeiro/receivables/sync-obra-receivables"
import { cardFeeForPayment } from "@/services/budget-snapshot.service"
import {
  ACRESCIMO_ORIGEM_PREFIXO,
  descricaoContaAcrescimo,
  isOrigemAcrescimo,
  podeDesfazerAcrescimo,
  proximaOrigemAcrescimo,
  type AcrescimoVM,
} from "@/app/obras/lib/acrescimos"

type Tx = Prisma.TransactionClient

export type NovoAcrescimoInput = {
  descricao?: string
  valor?: number | string
  forma?: string | null
  vencimento?: string | null
}

export type AcrescimoResult =
  | { ok: true; data: { contaId: number; valorObra: number } }
  | { ok: false; status: number; code: string; message: string }

class AcrescimoError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message)
  }
}

const FORMA_VALIDA = /^(pix|\d{1,2}x)$/i
const ORIGEM_ACRESCIMO = { startsWith: `${ACRESCIMO_ORIGEM_PREFIXO}-` }

function arredondar(valor: number) {
  return Math.round(valor * 100) / 100
}

function falha(err: unknown, contexto: string): AcrescimoResult {
  if (err instanceof AcrescimoError) {
    return { ok: false, status: err.status, code: err.code, message: err.message }
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    return { ok: false, status: 409, code: "CONFLITO", message: "Outro acréscimo foi lançado ao mesmo tempo. Tente de novo." }
  }
  console.error(`[acrescimos] ${contexto}`, err)
  return { ok: false, status: 500, code: "ERRO_ACRESCIMO", message: "Não foi possível salvar o acréscimo." }
}

function observacaoAcrescimo(forma: string) {
  return /^\d{1,2}x$/i.test(forma) && forma.toLowerCase() !== "1x"
    ? `Acréscimo pago em ${forma.toLowerCase()}.`
    : null
}

/** Mantém o previsto da obra em dia sem recalcular os valores que alguém ajustou à mão. */
async function ajustarSnapshot(tx: Tx, obraId: number, valor: number, forma: string | null, sinal: 1 | -1) {
  const snapshot = await tx.obra_budget_snapshot.findUnique({ where: { obra_id: obraId }, select: { id: true } })
  // Sem snapshot, ele nasce do valor da obra, que já inclui o acréscimo.
  if (!snapshot) return

  const taxa = cardFeeForPayment(valor, forma)
  await tx.obra_budget_snapshot.update({
    where: { obra_id: obraId },
    data: {
      receita_orcada: { increment: sinal * valor },
      ...(taxa > 0 ? { taxa_cartao_previsto: { increment: sinal * taxa } } : {}),
    },
  })
}

function descricaoCurta(descricao: string, tituloObra: string) {
  const prefixo = "Acréscimo - "
  const sufixo = ` - ${tituloObra}`
  let texto = descricao
  if (texto.startsWith(prefixo)) texto = texto.slice(prefixo.length)
  if (texto.endsWith(sufixo)) texto = texto.slice(0, -sufixo.length)
  return texto.trim() || descricao
}

export async function listarAcrescimosObra(obraId: number): Promise<AcrescimoVM[]> {
  const obra = await prisma.obras.findUnique({ where: { id: obraId }, select: { id: true, titulo: true } })
  if (!obra) return []
  const titulo = obra.titulo || `Obra #${obra.id}`

  const contas = await prisma.contaReceber.findMany({
    where: { obra_id: obraId, origem_obra_tipo: ORIGEM_ACRESCIMO, status: { not: StatusFinanceiro.CANCELADO } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      descricao: true,
      valor_total: true,
      valor_recebido: true,
      status: true,
      forma_pagamento_origem: true,
      data_vencimento: true,
    },
  })

  return contas.map((conta) => ({
    contaId: conta.id,
    descricao: descricaoCurta(conta.descricao, titulo),
    valor: Number(conta.valor_total),
    forma: conta.forma_pagamento_origem,
    status: conta.status,
    valorRecebido: Number(conta.valor_recebido),
    vencimento: fromDateOnlyDb(conta.data_vencimento),
  }))
}

export async function criarAcrescimoObra(obraId: number, input: NovoAcrescimoInput, userId: number): Promise<AcrescimoResult> {
  const descricao = String(input.descricao ?? "").trim()
  const valor = arredondar(Number(input.valor))
  const forma = String(input.forma ?? "").trim() || "Pix"
  const vencimento = input.vencimento ? parseDateOnlyInput(input.vencimento) : getTodayDateOnlyDate()

  if (!descricao) {
    return { ok: false, status: 400, code: "DESCRICAO_OBRIGATORIA", message: "Diga o que foi acrescentado, por exemplo: madeira extra." }
  }
  if (!(valor > 0)) {
    return { ok: false, status: 400, code: "VALOR_INVALIDO", message: "O valor do acréscimo precisa ser maior que zero." }
  }
  if (!FORMA_VALIDA.test(forma)) {
    return { ok: false, status: 400, code: "FORMA_INVALIDA", message: "Forma de pagamento inválida." }
  }
  if (!vencimento) {
    return { ok: false, status: 400, code: "VENCIMENTO_INVALIDO", message: "Data de vencimento inválida." }
  }

  try {
    const data = await prisma.$transaction(async (tx) => {
      const obra = await tx.obras.findUnique({
        where: { id: obraId },
        select: {
          id: true,
          titulo: true,
          cliente_id: true,
          orcamento_id: true,
          valor_obra: true,
          centro_custo: { where: { ativo: true }, orderBy: { id: "asc" }, select: { id: true } },
        },
      })
      if (!obra) throw new AcrescimoError(404, "OBRA_NAO_ENCONTRADA", "Obra não encontrada.")

      // Canceladas entram na conta: continuam ocupando a origem no índice único.
      const existentes = await tx.contaReceber.findMany({
        where: { obra_id: obraId, origem_obra_tipo: ORIGEM_ACRESCIMO },
        select: { origem_obra_tipo: true },
      })
      const origem = proximaOrigemAcrescimo(existentes.map((conta) => conta.origem_obra_tipo))

      // auto_gerado fica falso: a sincronização da obra cancela as contas
      // automáticas que não estão no plano de entrada e quitação.
      const conta = await tx.contaReceber.create({
        data: {
          descricao: descricaoContaAcrescimo(descricao, obra.titulo || `Obra #${obra.id}`),
          valor_total: valor,
          valor_recebido: 0,
          data_emissao: getTodayDateOnlyDate(),
          data_vencimento: vencimento,
          status: StatusFinanceiro.PENDENTE,
          cliente_id: obra.cliente_id,
          orcamento_id: obra.orcamento_id,
          obra_id: obra.id,
          origem_obra_tipo: origem,
          auto_gerado: false,
          forma_pagamento_origem: forma,
          observacoes: observacaoAcrescimo(forma),
          categoria_id: await getReceivableCategoryId(tx),
          centro_custo_id: obra.centro_custo[0]?.id ?? null,
          parcela_atual: 1,
          total_parcelas: 1,
          created_by: userId,
          updated_by: userId,
        },
        select: { id: true },
      })

      const atualizada = await tx.obras.update({
        where: { id: obraId },
        data: { valor_obra: { increment: valor }, updatedBy: { connect: { id: userId } } },
        select: { valor_obra: true },
      })

      await ajustarSnapshot(tx, obraId, valor, forma, 1)

      await tx.auditLog.create({
        data: {
          user_id: userId,
          action: "OBRA_ACRESCIMO_CRIADO",
          entity: "obras",
          entity_id: obraId,
          detail: {
            conta_receber_id: conta.id,
            origem,
            descricao,
            valor,
            forma,
            vencimento: fromDateOnlyDb(vencimento),
            valor_obra_antes: Number(obra.valor_obra),
            valor_obra_depois: Number(atualizada.valor_obra),
          },
        },
      })

      return { contaId: conta.id, valorObra: Number(atualizada.valor_obra) }
    })

    await notifyContaReceberCriadaById(data.contaId)
    return { ok: true, data }
  } catch (err) {
    return falha(err, "criar")
  }
}

/**
 * Tira do valor da obra um acréscimo que deixou de existir. Serve tanto para o
 * "Desfazer" da obra quanto para a exclusão da conta pelo Financeiro.
 */
export async function removerAcrescimoDoValorDaObra(
  tx: Tx,
  conta: { obra_id: number | null; origem_obra_tipo: string | null; status: StatusFinanceiro; valor_total: Prisma.Decimal | number; forma_pagamento_origem: string | null },
  userId: number | null,
) {
  if (!conta.obra_id || !isOrigemAcrescimo(conta.origem_obra_tipo)) return null
  // Acréscimo já desfeito saiu do valor da obra quando foi cancelado.
  if (conta.status === StatusFinanceiro.CANCELADO) return null

  const valor = Number(conta.valor_total)
  const atualizada = await tx.obras.update({
    where: { id: conta.obra_id },
    data: {
      valor_obra: { decrement: valor },
      ...(userId ? { updatedBy: { connect: { id: userId } } } : {}),
    },
    select: { valor_obra: true },
  })
  await ajustarSnapshot(tx, conta.obra_id, valor, conta.forma_pagamento_origem, -1)
  return Number(atualizada.valor_obra)
}

export async function desfazerAcrescimoObra(obraId: number, contaId: number, userId: number): Promise<AcrescimoResult> {
  try {
    const data = await prisma.$transaction(async (tx) => {
      const conta = await tx.contaReceber.findUnique({
        where: { id: contaId },
        select: {
          id: true,
          obra_id: true,
          origem_obra_tipo: true,
          descricao: true,
          status: true,
          valor_total: true,
          valor_recebido: true,
          forma_pagamento_origem: true,
          _count: { select: { lancamentos: true } },
        },
      })

      if (!conta || conta.obra_id !== obraId || !isOrigemAcrescimo(conta.origem_obra_tipo)) {
        throw new AcrescimoError(404, "ACRESCIMO_NAO_ENCONTRADO", "Acréscimo não encontrado nesta obra.")
      }
      if (conta.status === StatusFinanceiro.CANCELADO) {
        throw new AcrescimoError(409, "ACRESCIMO_JA_DESFEITO", "Esse acréscimo já foi desfeito.")
      }
      if (!podeDesfazerAcrescimo({ status: conta.status, valorRecebido: Number(conta.valor_recebido) }) || conta._count.lancamentos > 0) {
        throw new AcrescimoError(
          409,
          "ACRESCIMO_COM_RECEBIMENTO",
          "Esse acréscimo já tem recebimento lançado. Estorne o recebimento no Financeiro antes de desfazer.",
        )
      }

      const valorObra = await removerAcrescimoDoValorDaObra(tx, conta, userId)
      await tx.contaReceber.update({
        where: { id: contaId },
        data: { status: StatusFinanceiro.CANCELADO, updated_by: userId },
      })

      await tx.auditLog.create({
        data: {
          user_id: userId,
          action: "OBRA_ACRESCIMO_DESFEITO",
          entity: "obras",
          entity_id: obraId,
          detail: {
            conta_receber_id: contaId,
            origem: conta.origem_obra_tipo,
            descricao: conta.descricao,
            valor: Number(conta.valor_total),
            valor_obra_depois: valorObra,
          },
        },
      })

      return { contaId, valorObra: valorObra ?? 0 }
    })

    return { ok: true, data }
  } catch (err) {
    return falha(err, "desfazer")
  }
}
