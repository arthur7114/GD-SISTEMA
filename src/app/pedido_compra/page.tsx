import PedidoCompraPageClient from "./_components/PedidoCompraPageClient"

import { listarFornecedores } from "@/actions/fornecedores-db/fornecedores-db"
import {
  listarPedidosCompra,
  type PedidoCompraListItem as PedidoCompraListRow,
} from "@/actions/pedido_compra/listar-pedido-compra-db"
import { collectAllPages, PEDIDO_LIST_PAGE_SIZE } from "@/lib/pedido-compra-client"
import type { FornecedorOption, PedidoCompraListItem } from "@/types/pedido-compra"

export const dynamic = "force-dynamic"
export const revalidate = 0

// Lê direto do banco, como as outras páginas do módulo: sem ida e volta HTTP
// para a própria API. Título, cidade e situação da obra já vêm no JOIN da
// lista, então não existe mais a busca de uma obra por vez.

function decimalToString(value: { toString(): string } | number | null) {
  return value == null ? null : String(value)
}

/** Decimal e Date não atravessam para o componente de cliente: vão como a API manda. */
function toClientItem(row: PedidoCompraListRow): PedidoCompraListItem {
  return {
    ...row,
    valor_orcado: decimalToString(row.valor_orcado),
    valor_pedido: decimalToString(row.valor_pedido),
    valor_realizado: decimalToString(row.valor_realizado),
    financeiro_conta_pagar_valor_total: decimalToString(row.financeiro_conta_pagar_valor_total),
    financeiro_conta_pagar_valor_pago: decimalToString(row.financeiro_conta_pagar_valor_pago),
    created_at: row.created_at.toISOString(),
  }
}

async function carregarPedidos() {
  try {
    const lista = await collectAllPages((page) => listarPedidosCompra({ page, pageSize: PEDIDO_LIST_PAGE_SIZE }))
    return { items: lista.items.map(toClientItem), total: lista.total }
  } catch (error) {
    // Falha aqui não derruba a tela: ela abre e busca de novo no navegador.
    console.error("[pedido_compra] falha ao carregar a lista no servidor", error)
    return null
  }
}

async function carregarFornecedores(): Promise<FornecedorOption[]> {
  try {
    const fornecedores = await listarFornecedores()
    return fornecedores.map((fornecedor) => ({ id: fornecedor.id, nome: fornecedor.nome ?? "" }))
  } catch (error) {
    // Sem fornecedores, o filtro busca a lista pela API depois de abrir.
    console.error("[pedido_compra] falha ao carregar fornecedores no servidor", error)
    return []
  }
}

export default async function Page() {
  const [lista, fornecedores] = await Promise.all([carregarPedidos(), carregarFornecedores()])

  return (
    <PedidoCompraPageClient
      initialPedidos={lista?.items ?? null}
      initialTotal={lista?.total ?? 0}
      initialFornecedores={fornecedores}
    />
  )
}
