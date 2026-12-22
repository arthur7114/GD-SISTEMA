// Escritas da retirada de lucro, sem sessão: as server actions checam o Admin
// e chamam daqui; os testes chamam direto com withAuditUser.

import { Prisma, StatusFinanceiro } from "@prisma/client"
import { z } from "zod"

import { getTodayDateOnlyDate, zDateOnly } from "@/lib/date-only"
import { prisma } from "@/lib/prisma"
import { calcularSaldoObra, calcularTeto, faltaDistribuir, formatarReais, reaisParaCentavos } from "@/lib/retiradas/calculo"
import {
  CATEGORIA_RETIRADA,
  GRUPO_RETIRADA,
  getDataCorte,
  inicioDoDia,
  lerCaixaEContasDoMes,
  lerNumerosObras,
} from "@/lib/retiradas/dados"

export class ErroDeNegocio extends Error {
  constructor(message: string, public codigo?: string) {
    super(message)
    this.name = "ErroDeNegocio"
  }
}

const TIMEOUT_TX = { timeout: 20000, maxWait: 10000 }

const valorReais = z
  .number({ message: "Valor inválido." })
  .refine((v) => reaisParaCentavos(v) !== null, "Valor inválido: use até 2 casas decimais e nada negativo.")

const decimal = (c: number) => new Prisma.Decimal(c).div(100)
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100)

// ─── Fechamento ─────────────────────────────────────────────────────────────

export const fecharSchema = z
  .object({
    obraId: z.number().int().positive(),
    reserva: valorReais.default(0),
    imposto: valorReais.default(0),
    motivo: z.string().trim().max(500).optional().nullable(),
  })
  .refine((v) => (v.reserva === 0 && v.imposto === 0) || Boolean(v.motivo), {
    message: "Diga o motivo da reserva ou do imposto.",
  })

export async function fecharObra(userId: number, input: z.input<typeof fecharSchema>): Promise<{ liberadoC: number }> {
  const dados = fecharSchema.parse(input)
  const reservaC = reaisParaCentavos(dados.reserva)!
  const impostoC = reaisParaCentavos(dados.imposto)!

  return prisma.$transaction(async (tx) => {
    // Trava a obra: dois cliques ou duas abas não fecham duas vezes.
    await tx.$queryRaw`SELECT id FROM obras WHERE id = ${dados.obraId} FOR UPDATE`
    const obra = await tx.obras.findUnique({
      where: { id: dados.obraId },
      select: { id: true, status: true, data_conclusao: true, retirada_incluida_em: true, fechamento: true },
    })
    if (!obra) throw new ErroDeNegocio("Obra não encontrada.")
    if (obra.status !== "FINALIZADO") throw new ErroDeNegocio("Só dá para fechar obra finalizada.", "NAO_FINALIZADA")
    if (obra.fechamento && !obra.fechamento.reaberto_em) throw new ErroDeNegocio("Obra já fechada.", "JA_FECHADA")

    const corte = inicioDoDia(await getDataCorte(tx))
    const dentroDoCorte = obra.data_conclusao != null && obra.data_conclusao >= corte
    if (!dentroDoCorte && !obra.retirada_incluida_em) {
      throw new ErroDeNegocio('Obra concluída antes da data de corte. Use "Incluir obra antiga" primeiro.', "ANTES_DO_CORTE")
    }

    const n = (await lerNumerosObras([obra.id], tx)).get(obra.id)!
    const saldo = calcularSaldoObra({ ...n, ajustesC: reservaC + impostoC })
    const base = {
      ajuste_reserva: decimal(reservaC),
      ajuste_imposto: decimal(impostoC),
      ajuste_motivo: dados.motivo || null,
      snapshot: { numeros: n, saldo, reservaC, impostoC, em: new Date().toISOString() },
      fechado_por: userId,
      fechado_em: new Date(),
      reaberto_em: null,
      reaberto_por: null,
      reaberto_motivo: null,
    }
    await tx.obra_fechamento.upsert({
      where: { obra_id: obra.id },
      create: { obra_id: obra.id, ...base },
      update: base,
    })
    return { liberadoC: saldo.disponivelC }
  }, TIMEOUT_TX)
}

export const reabrirSchema = z.object({
  obraId: z.number().int().positive(),
  motivo: z.string().trim().min(3, "Diga por que está reabrindo.").max(500),
})

export async function reabrirObra(userId: number, input: z.input<typeof reabrirSchema>) {
  const dados = reabrirSchema.parse(input)
  const r = await prisma.obra_fechamento.updateMany({
    where: { obra_id: dados.obraId, reaberto_em: null },
    data: { reaberto_em: new Date(), reaberto_por: userId, reaberto_motivo: dados.motivo },
  })
  if (r.count === 0) throw new ErroDeNegocio("Esta obra não está fechada.")
}

// ─── Retirada ───────────────────────────────────────────────────────────────

const itensSchema = z
  .array(
    z.object({
      obraId: z.number().int().positive(),
      valor: valorReais.refine((v) => v > 0, "Valor da obra precisa ser maior que zero."),
    })
  )
  .min(1, "Escolha pelo menos uma obra.")
  .max(200)
  .refine((itens) => new Set(itens.map((i) => i.obraId)).size === itens.length, "Obra repetida na retirada.")

export const retiradaSchema = z.object({
  itens: itensSchema,
  vencimento: zDateOnly,
  idempotencyKey: z.string().min(8).max(64),
  confirmarAcimaDoTeto: z.boolean().default(false),
})

export type RetiradaCriada = { retiradaId: number; contaPagarId: number; totalC: number }

async function retiradaPorChave(key: string): Promise<RetiradaCriada | null> {
  const r = await prisma.retirada.findUnique({ where: { idempotency_key: key } })
  return r ? { retiradaId: r.id, contaPagarId: r.conta_pagar_id, totalC: cents(r.valor_total) } : null
}

type ItemC = { obraId: number; valorC: number }

/**
 * Trava os fechamentos das obras, sempre na mesma ordem (evita deadlock).
 * Quem chegar depois espera e relê o saldo já com a retirada do primeiro.
 */
async function travarFechamentos(tx: Prisma.TransactionClient, obraIds: number[]): Promise<Set<number>> {
  const travados = await tx.$queryRaw<{ obra_id: number }[]>`
    SELECT obra_id FROM obra_fechamentos
    WHERE obra_id IN (${Prisma.join(obraIds)}) AND reaberto_em IS NULL
    ORDER BY obra_id
    FOR UPDATE
  `
  return new Set(travados.map((t) => Number(t.obra_id)))
}

/** Com os fechamentos já travados: toda obra fechada e nenhum valor acima do liberado agora. */
async function conferirLiberado(tx: Prisma.TransactionClient, itens: ItemC[], fechadas: Set<number>) {
  const obraIds = itens.map((i) => i.obraId)
  const obras = await tx.obras.findMany({
    where: { id: { in: obraIds } },
    select: {
      id: true,
      titulo: true,
      status: true,
      fechamento: { select: { ajuste_reserva: true, ajuste_imposto: true } },
    },
  })
  const porId = new Map(obras.map((o) => [o.id, o]))
  const numeros = await lerNumerosObras(obraIds, tx)

  const mudaram: string[] = []
  for (const item of itens) {
    const obra = porId.get(item.obraId)
    if (!obra) throw new ErroDeNegocio(`Obra #${item.obraId} não encontrada.`)
    const nome = obra.titulo || `Obra #${obra.id}`
    if (!fechadas.has(obra.id) || obra.status !== "FINALIZADO") {
      throw new ErroDeNegocio(`${nome} não está fechada. Feche o financeiro dela antes.`, "NAO_FECHADA")
    }
    const ajustesC = cents(obra.fechamento!.ajuste_reserva) + cents(obra.fechamento!.ajuste_imposto)
    const saldo = calcularSaldoObra({ ...numeros.get(obra.id)!, ajustesC })
    if (item.valorC > saldo.disponivelC) mudaram.push(`${nome}: liberado agora é ${formatarReais(saldo.disponivelC)}`)
  }
  if (mudaram.length > 0) {
    throw new ErroDeNegocio(`O liberado mudou. ${mudaram.join("; ")}. Revise os valores.`, "LIBERADO_MUDOU")
  }
  return porId
}

export async function retirar(userId: number, input: z.input<typeof retiradaSchema>): Promise<RetiradaCriada> {
  const dados = retiradaSchema.parse(input)

  // Clique duplo / reenvio: devolve a mesma retirada.
  const repetida = await retiradaPorChave(dados.idempotencyKey)
  if (repetida) return repetida

  if (dados.vencimento < getTodayDateOnlyDate()) throw new ErroDeNegocio("O vencimento não pode ser no passado.")

  const itens = dados.itens.map((i) => ({ obraId: i.obraId, valorC: reaisParaCentavos(i.valor)! }))
  const totalC = itens.reduce((s, i) => s + i.valorC, 0)
  const obraIds = itens.map((i) => i.obraId).sort((a, b) => a - b)

  const categoria = await prisma.categoria.findFirst({
    where: { nome: CATEGORIA_RETIRADA, ativo: true, categoria_pai: { nome: GRUPO_RETIRADA } },
    select: { id: true },
  })
  if (!categoria) {
    throw new ErroDeNegocio(
      `Categoria "${CATEGORIA_RETIRADA}" não encontrada ou inativa. Ative em Configurações › Categorias financeiras.`,
      "SEM_CATEGORIA"
    )
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const fechadas = await travarFechamentos(tx, obraIds)

      // Mesma chave em paralelo: quem esperou a trava vê a retirada da outra já gravada.
      const jaFeita = await tx.retirada.findUnique({ where: { idempotency_key: dados.idempotencyKey } })
      if (jaFeita) {
        return { retiradaId: jaFeita.id, contaPagarId: jaFeita.conta_pagar_id, totalC: cents(jaFeita.valor_total) }
      }

      const porId = await conferirLiberado(tx, itens, fechadas)

      const caixa = await lerCaixaEContasDoMes(tx)
      const { tetoC } = calcularTeto(caixa.caixaC, caixa.aPagarMesC, 0)
      if (totalC > tetoC && !dados.confirmarAcimaDoTeto) {
        throw new ErroDeNegocio(
          `Faltam ${formatarReais(totalC - Math.max(0, tetoC))} no caixa para pagar as contas do mês depois desta retirada.`,
          "ACIMA_DO_TETO"
        )
      }

      const nObras = itens.length
      const sufixo = `${nObras} obra${nObras > 1 ? "s" : ""}`
      const conta = await tx.contaPagar.create({
        data: {
          descricao: `Retirada de lucro — ${sufixo}`,
          valor_total: decimal(totalC),
          valor_pago: 0,
          data_emissao: getTodayDateOnlyDate(),
          data_vencimento: dados.vencimento,
          status: StatusFinanceiro.PENDENTE,
          categoria_id: categoria.id,
          parcela_atual: 1,
          total_parcelas: 1,
          auto_gerado: true,
          observacoes: itens
            .map((i) => `${porId.get(i.obraId)!.titulo || `Obra #${i.obraId}`}: ${formatarReais(i.valorC)}`)
            .join("\n"),
          created_by: userId,
        },
      })

      const retirada = await tx.retirada.create({
        data: {
          valor_total: decimal(totalC),
          conta_pagar_id: conta.id,
          idempotency_key: dados.idempotencyKey,
          criado_por: userId,
          itens: { create: itens.map((i) => ({ obra_id: i.obraId, valor: decimal(i.valorC) })) },
        },
      })

      await tx.contaPagar.update({
        where: { id: conta.id },
        data: { descricao: `Retirada de lucro #${retirada.id} — ${sufixo}`, numero_documento: `RET-${retirada.id}` },
      })

      return { retiradaId: retirada.id, contaPagarId: conta.id, totalC }
    }, TIMEOUT_TX)
  } catch (error) {
    // Corrida no idempotency_key: a outra chamada ganhou, devolve a dela.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const outra = await retiradaPorChave(dados.idempotencyKey)
      if (outra) return outra
    }
    throw error
  }
}

// ─── Retirada já paga ───────────────────────────────────────────────────────

export const vincularSchema = z.object({
  contaPagarId: z.number().int().positive(),
  itens: itensSchema,
  idempotencyKey: z.string().min(8).max(64),
})

/**
 * Liga às obras uma retirada que já foi paga direto em contas a pagar.
 * Só registra de onde o dinheiro saiu: não cria conta nem lançamento e não mexe no caixa.
 */
export async function vincularRetiradaPaga(userId: number, input: z.input<typeof vincularSchema>): Promise<RetiradaCriada> {
  const dados = vincularSchema.parse(input)

  const repetida = await retiradaPorChave(dados.idempotencyKey)
  if (repetida) return repetida

  const itens = dados.itens.map((i) => ({ obraId: i.obraId, valorC: reaisParaCentavos(i.valor)! }))
  const obraIds = itens.map((i) => i.obraId).sort((a, b) => a - b)

  try {
    return await prisma.$transaction(async (tx) => {
      // Mesma ordem da retirada nova: primeiro os fechamentos, depois a conta.
      const fechadas = await travarFechamentos(tx, obraIds)
      await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${dados.contaPagarId} FOR UPDATE`

      const conta = await tx.contaPagar.findUnique({
        where: { id: dados.contaPagarId },
        select: {
          id: true,
          status: true,
          valor_total: true,
          categoria: { select: { nome: true, categoria_pai: { select: { nome: true } } } },
          retirada: { select: { id: true, idempotency_key: true } },
        },
      })
      if (!conta) throw new ErroDeNegocio("Conta a pagar não encontrada.")
      const totalC = cents(conta.valor_total)
      if (conta.retirada) {
        // Clique duplo em paralelo: quem esperou a trava vê o vínculo do outro já gravado.
        if (conta.retirada.idempotency_key === dados.idempotencyKey) {
          return { retiradaId: conta.retirada.id, contaPagarId: conta.id, totalC }
        }
        throw new ErroDeNegocio("Esta retirada já está ligada às obras.", "JA_VINCULADA")
      }
      if (conta.categoria.nome !== CATEGORIA_RETIRADA || conta.categoria.categoria_pai?.nome !== GRUPO_RETIRADA) {
        throw new ErroDeNegocio(`Esta conta não é da categoria "${CATEGORIA_RETIRADA}".`, "OUTRA_CATEGORIA")
      }
      if (conta.status !== StatusFinanceiro.PAGO) {
        throw new ErroDeNegocio("Esta conta ainda não foi paga por inteiro. Dê baixa nela antes.", "NAO_PAGA")
      }

      const faltaC = faltaDistribuir(totalC, itens.map((i) => i.valorC))
      if (faltaC !== 0) {
        throw new ErroDeNegocio(
          faltaC > 0
            ? `Falta distribuir ${formatarReais(faltaC)} entre as obras.`
            : `A soma das obras passou ${formatarReais(-faltaC)} do valor pago.`,
          "SOMA_DIFERENTE"
        )
      }
      await conferirLiberado(tx, itens, fechadas)

      const retirada = await tx.retirada.create({
        data: {
          valor_total: decimal(totalC),
          conta_pagar_id: conta.id,
          idempotency_key: dados.idempotencyKey,
          criado_por: userId,
          itens: { create: itens.map((i) => ({ obra_id: i.obraId, valor: decimal(i.valorC) })) },
        },
      })
      return { retiradaId: retirada.id, contaPagarId: conta.id, totalC }
    }, TIMEOUT_TX)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const outra = await retiradaPorChave(dados.idempotencyKey)
      if (outra) return outra
      throw new ErroDeNegocio("Esta retirada já está ligada às obras.", "JA_VINCULADA")
    }
    throw error
  }
}

/** Desfaz a ligação com as obras. A conta paga e o caixa ficam como estão. */
export async function desvincularRetirada(retiradaId: number) {
  const id = z.number().int().positive().parse(retiradaId)
  // Retirada criada no painel nasce com a conta: essa se desfaz cancelando a conta.
  const r = await prisma.retirada.deleteMany({ where: { id, conta_pagar: { auto_gerado: false } } })
  if (r.count === 0) throw new ErroDeNegocio("Esta retirada foi criada no painel. Para desfazer, cancele a conta a pagar dela.")
}

// ─── Obra antiga ────────────────────────────────────────────────────────────

export async function incluirObra(userId: number, obraId: number) {
  const id = z.number().int().positive().parse(obraId)
  const r = await prisma.obras.updateMany({
    where: { id, status: "FINALIZADO", retirada_incluida_em: null },
    data: { retirada_incluida_em: new Date(), retirada_incluida_por: userId },
  })
  if (r.count === 0) throw new ErroDeNegocio("Obra não encontrada, não finalizada ou já incluída.")
}
