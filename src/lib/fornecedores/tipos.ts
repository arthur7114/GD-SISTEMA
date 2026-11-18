/**
 * Tipo do fornecedor = o ramo dele (de que é a empresa).
 *
 * Não confundir com a categoria financeira, que é escolhida em cada conta a pagar e diz
 * onde o gasto entra no resultado. O tipo só muda comportamento em três casos:
 * madeira e andaime abrem o catálogo de preços do fornecedor; telha aparece na escolha
 * de fornecedor das telhas.
 */
export const TIPOS_FORNECEDOR = [
  { value: "madeira", label: "Madeira", catalogo: true },
  { value: "telha", label: "Telha", catalogo: false },
  { value: "andaime", label: "Andaime", catalogo: true },
  { value: "material", label: "Material de construção", catalogo: false },
  { value: "mao_de_obra", label: "Mão de obra", catalogo: false },
  { value: "comissao", label: "Comissão", catalogo: false },
  { value: "servico", label: "Serviço", catalogo: false },
  { value: "tecnologia", label: "Tecnologia", catalogo: false },
  { value: "marketing", label: "Marketing", catalogo: false },
  { value: "financeiro", label: "Financeiro", catalogo: false },
  { value: "outro", label: "Outro", catalogo: false },
] as const

export type TipoFornecedor = (typeof TIPOS_FORNECEDOR)[number]["value"]

export const TIPO_FORNECEDOR_VALUES = TIPOS_FORNECEDOR.map((t) => t.value) as [TipoFornecedor, ...TipoFornecedor[]]

/** Normaliza o que vem do banco ou do formulário ("FINANCEIRO", " Madeira ") para o valor da lista. */
export function normalizarTipoFornecedor(tipo?: string | null): TipoFornecedor | null {
  const t = tipo?.trim().toLowerCase()
  if (!t) return null
  if (t === "materiais") return "material"
  return TIPO_FORNECEDOR_VALUES.includes(t as TipoFornecedor) ? (t as TipoFornecedor) : null
}

export function rotuloTipoFornecedor(tipo?: string | null): string {
  const t = normalizarTipoFornecedor(tipo)
  return TIPOS_FORNECEDOR.find((x) => x.value === t)?.label ?? (tipo?.trim() || "Sem tipo")
}

/** Madeira e andaime têm catálogo de itens com preço dentro do fornecedor. */
export function tipoTemCatalogo(tipo?: string | null): boolean {
  const t = normalizarTipoFornecedor(tipo)
  return TIPOS_FORNECEDOR.some((x) => x.value === t && x.catalogo)
}
