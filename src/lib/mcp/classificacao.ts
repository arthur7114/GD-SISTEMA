import { getFixedFinancialGroup } from "@/lib/financial/fixed-category-taxonomy"

/**
 * Balde gerencial de um lançamento, pela mesma taxonomia fixa do relatório
 * de resultado operacional: o grupo é a categoria pai (ou a própria, se raiz).
 * Retirada e transferência ficam fora do resultado.
 */
export type Balde = "receita" | "custo_direto" | "despesa" | "retirada" | "transferencia"

export const BALDES: Balde[] = ["receita", "custo_direto", "despesa", "retirada", "transferencia"]

export function baldeDoLancamento(grupo: string | null | undefined, tipo: string, transferenciaId?: number | null): Balde {
  if (transferenciaId) return "transferencia"
  const config = getFixedFinancialGroup(grupo)
  if (config?.name === "Transferência") return "transferencia"
  if (config?.name === "Distribuição de Lucros") return "retirada"
  if (config?.reportBucket === "revenue") return "receita"
  if (config?.reportBucket === "cost") return "custo_direto"
  if (config?.reportBucket === "expense") return "despesa"
  return tipo === "RECEITA" ? "receita" : "despesa"
}

export function grupoDaCategoria(categoria: { nome: string; categoria_pai?: { nome: string } | null }) {
  return categoria.categoria_pai?.nome ?? categoria.nome
}

export const round2 = (v: number) => Math.round(v * 100) / 100
