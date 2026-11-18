import { normalizarTipoFornecedor, TIPOS_FORNECEDOR } from "@/lib/fornecedores/tipos"
import { prisma } from "@/lib/prisma"

export type Fornecedor = {
  id: number
  nome: string
  tipo: string | null
}

const selectFornecedor = {
  id: true,
  nome: true,
  tipo: true,
} as const

export async function listarFornecedores(): Promise<Fornecedor[]> {
  return prisma.fornecedores.findMany({
    select: selectFornecedor,
    orderBy: { id: "asc" },
  })
}

export async function listarFornecedoresPorTipo(tipo: string): Promise<Fornecedor[]> {
  const t = String(tipo || "").trim()
  if (!t) return listarFornecedores()

  return prisma.fornecedores.findMany({
    select: selectFornecedor,
    where: { tipo: { equals: t, mode: "insensitive" } },
    orderBy: { nome: "asc" },
  })
}

/** Valida o tipo contra a lista; vazio vira null. Valor fora da lista é recusado. */
export function validarTipoFornecedor(tipo?: string | null): string | null {
  if (!tipo?.trim()) return null
  const t = normalizarTipoFornecedor(tipo)
  if (!t) {
    throw new Error(`Tipo de fornecedor inválido. Use um destes: ${TIPOS_FORNECEDOR.map((x) => x.label).join(", ")}.`)
  }
  return t
}

async function garantirNomeLivre(nome: string, ignorarId?: number) {
  const existente = await prisma.fornecedores.findFirst({
    where: { nome: { equals: nome, mode: "insensitive" }, ...(ignorarId ? { NOT: { id: ignorarId } } : {}) },
    select: { id: true, nome: true },
  })
  if (existente) throw new Error(`Já existe o fornecedor "${existente.nome}" (#${existente.id}).`)
}

export async function criarFornecedor(nome: string, tipo?: string | null): Promise<Fornecedor> {
  const nomeLimpo = nome.trim()
  if (!nomeLimpo) throw new Error("Nome é obrigatório")
  await garantirNomeLivre(nomeLimpo)
  return prisma.fornecedores.create({
    data: { nome: nomeLimpo, tipo: validarTipoFornecedor(tipo) },
    select: selectFornecedor,
  })
}

export async function atualizarFornecedor(id: number, nome: string, tipo?: string | null): Promise<Fornecedor> {
  const nomeLimpo = nome.trim()
  if (!nomeLimpo) throw new Error("Nome é obrigatório")
  await garantirNomeLivre(nomeLimpo, id)
  return prisma.fornecedores.update({
    where: { id },
    data: { nome: nomeLimpo, ...(tipo !== undefined ? { tipo: validarTipoFornecedor(tipo) } : {}) },
    select: selectFornecedor,
  })
}

export async function removerFornecedor(id: number): Promise<void> {
  await prisma.fornecedores.delete({ where: { id } })
}
