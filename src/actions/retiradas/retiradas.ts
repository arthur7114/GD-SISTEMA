"use server"

// Ações da retirada de lucro (docs/SPEC-retirada-de-lucro.md). Só Admin/Dev.
// O servidor nunca confia em valor calculado pelo cliente: recalcula tudo.

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { requireAdminOrDev } from "@/lib/rbac"
import { getDataCorte, inicioDoDia, lerDetalheFechamento, lerHistorico, lerPainel } from "@/lib/retiradas/dados"
import {
  ErroDeNegocio,
  desvincularRetirada,
  fecharObra,
  incluirObra,
  reabrirObra,
  retirar,
  vincularRetiradaPaga,
  type RetiradaCriada,
  type fecharSchema,
  type reabrirSchema,
  type retiradaSchema,
  type vincularSchema,
} from "@/lib/retiradas/operacoes"

type Falha = { ok: false; erro: string; codigo?: string }

async function exigirAdmin(): Promise<number> {
  const session = await requireAdminOrDev()
  const id = Number(session.user.id)
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("UNAUTHORIZED")
  return id
}

function falha(error: unknown): Falha {
  if (error instanceof z.ZodError) return { ok: false, erro: error.issues[0]?.message ?? "Dados inválidos." }
  if (error instanceof ErroDeNegocio) return { ok: false, erro: error.message, codigo: error.codigo }
  const msg = error instanceof Error ? error.message : String(error)
  if (msg === "UNAUTHORIZED" || msg === "FORBIDDEN") {
    return { ok: false, erro: "Só o Admin pode mexer em retiradas.", codigo: "SEM_PERMISSAO" }
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2028" || error.code === "P2034")) {
    return { ok: false, erro: "O banco demorou para responder. Tente de novo.", codigo: "TIMEOUT" }
  }
  console.error("[retiradas]", error)
  return { ok: false, erro: "Não deu certo agora. Tente de novo; se repetir, avise o suporte." }
}

function revalidar(obraId?: number) {
  revalidatePath("/retiradas")
  revalidatePath("/contas-pagar")
  if (obraId) revalidatePath(`/obras/${obraId}`)
}

export async function carregarPainel() {
  try {
    await exigirAdmin()
    const [painel, historico] = await Promise.all([lerPainel(), lerHistorico()])
    return { ok: true as const, dados: { painel, historico } }
  } catch (error) {
    return falha(error)
  }
}

export async function carregarFechamento(obraId: number) {
  try {
    await exigirAdmin()
    const id = z.number().int().positive().parse(obraId)
    const detalhe = await lerDetalheFechamento(id)
    if (!detalhe) return { ok: false as const, erro: "Obra não encontrada." }
    return { ok: true as const, dados: detalhe }
  } catch (error) {
    return falha(error)
  }
}

export async function fecharFinanceiro(input: z.input<typeof fecharSchema>) {
  try {
    const userId = await exigirAdmin()
    const dados = await fecharObra(userId, input)
    revalidar(input.obraId)
    return { ok: true as const, dados }
  } catch (error) {
    return falha(error)
  }
}

export async function reabrirFechamento(input: z.input<typeof reabrirSchema>) {
  try {
    const userId = await exigirAdmin()
    await reabrirObra(userId, input)
    revalidar(input.obraId)
    return { ok: true as const }
  } catch (error) {
    return falha(error)
  }
}

export async function criarRetirada(
  input: z.input<typeof retiradaSchema>
): Promise<{ ok: true; dados: RetiradaCriada } | Falha> {
  try {
    const userId = await exigirAdmin()
    const dados = await retirar(userId, input)
    revalidar()
    return { ok: true, dados }
  } catch (error) {
    return falha(error)
  }
}

/** Retirada que já foi paga em contas a pagar: só registra de quais obras ela saiu. */
export async function ligarRetiradaPaga(
  input: z.input<typeof vincularSchema>
): Promise<{ ok: true; dados: RetiradaCriada } | Falha> {
  try {
    const userId = await exigirAdmin()
    const dados = await vincularRetiradaPaga(userId, input)
    revalidar()
    return { ok: true, dados }
  } catch (error) {
    return falha(error)
  }
}

export async function desligarRetiradaPaga(retiradaId: number) {
  try {
    await exigirAdmin()
    await desvincularRetirada(retiradaId)
    revalidar()
    return { ok: true as const }
  } catch (error) {
    return falha(error)
  }
}

export async function buscarObrasAntigas(termo: string) {
  try {
    await exigirAdmin()
    const q = z.string().trim().max(100).parse(termo)
    const corte = inicioDoDia(await getDataCorte())
    const obras = await prisma.obras.findMany({
      where: {
        status: "FINALIZADO",
        retirada_incluida_em: null,
        OR: [{ data_conclusao: { lt: corte } }, { data_conclusao: null }],
        ...(q
          ? {
              AND: [
                {
                  OR: [
                    { titulo: { contains: q, mode: "insensitive" as const } },
                    { cliente: { nome: { contains: q, mode: "insensitive" as const } } },
                    ...(/^\d+$/.test(q) ? [{ id: Number(q) }] : []),
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: { data_conclusao: "desc" },
      take: 20,
      select: { id: true, titulo: true, data_conclusao: true, cliente: { select: { nome: true } } },
    })
    return {
      ok: true as const,
      dados: obras.map((o) => ({
        obraId: o.id,
        titulo: o.titulo || `Obra #${o.id}`,
        cliente: o.cliente?.nome ?? "",
        dataConclusao: o.data_conclusao ? o.data_conclusao.toISOString().slice(0, 10) : null,
      })),
    }
  } catch (error) {
    return falha(error)
  }
}

export async function incluirObraAntiga(obraId: number) {
  try {
    const userId = await exigirAdmin()
    await incluirObra(userId, obraId)
    revalidar(obraId)
    return { ok: true as const }
  } catch (error) {
    return falha(error)
  }
}
