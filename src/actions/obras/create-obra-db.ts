// src/actions/obras/create-obra-db.ts


import { prisma } from "@/lib/prisma"
import { Prisma, ObraStatus, PagamentoStatus, PedidoCategoria, PedidoCompraStatus } from "@prisma/client"
import { formatObraTitle } from "@/utils/name-formatter"
import { getOrCreateActiveCostCenterForWork } from "@/actions/financeiro/cost-centers"
import { syncObraReceivables } from "@/actions/financeiro/receivables/sync-obra-receivables"
import { syncObraPayables } from "@/actions/financeiro/payables/sync-obra-payables"
import { notifyContaPagarCriadaById, notifyContaReceberCriadaById } from "@/lib/email/notifications"
import { syncFixedFinancialCategoryTaxonomy } from "@/actions/financeiro/categories/sync-fixed-taxonomy"
import { fecharNoFunil, OrigemInvalida } from "@/services/leads/lead-eventos-repo"

export type ObraCreateErrorCode =
  | "PAYLOAD_INVALIDO"
  | "ORCAMENTO_NAO_ENCONTRADO"
  | "ORCAMENTO_JA_LANCADO"
  | "OBRA_CREATE_FAILED"
  | "PEDIDO_CREATE_FAILED"
  | "IMAGENS_CREATE_FAILED"
  | "ORCAMENTO_UPDATE_FAILED"
  | "AUDIT_FAILED"
  | "CPF_INVALIDO"
  | "CLIENTE_CPF_JA_PREENCHIDO"
  | "CLIENTE_NAO_ENCONTRADO"

export class ObraCreateError extends Error {
  code: ObraCreateErrorCode
  step?: string
  details?: Record<string, unknown>
  constructor(code: ObraCreateErrorCode, message: string, step?: string, details?: Record<string, unknown>) {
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

function mapObraStatus(raw?: string | ObraStatus | null): ObraStatus | undefined {
  if (!raw) return undefined
  if (Object.values(ObraStatus).includes(raw as ObraStatus)) return raw as ObraStatus
  const n = normalizeStr(String(raw))
  if (n.startsWith("assinatura")) return ObraStatus.ASSINATURA_DE_CONTRATO
  if (n.startsWith("aguardando validacao")) return ObraStatus.AGUARDANDO_VALIDACAO_TECNICA
  if (n === "compras") return ObraStatus.COMPRAS
  if (n.startsWith("a iniciar")) return ObraStatus.A_INICIAR
  if (n.startsWith("execucao")) return ObraStatus.EXECUCAO
  if (n.startsWith("aguardando pagamento")) return ObraStatus.AGUARDANDO_PAGAMENTO
  if (n.startsWith("pendencia")) return ObraStatus.PENDENCIA
  if (n.startsWith("finalizado")) return ObraStatus.FINALIZADO
  return undefined
}
function mapPagamentoStatus(raw?: string | PagamentoStatus | null): PagamentoStatus | undefined {
  if (!raw) return undefined
  if (Object.values(PagamentoStatus).includes(raw as PagamentoStatus)) return raw as PagamentoStatus
  const n = normalizeStr(String(raw))
  if (n === "pendente") return PagamentoStatus.PENDENTE
  if (n === "efetuado") return PagamentoStatus.EFETUADO
  return undefined
}

export type ImagemInput = { url: string; ordem?: number | null; legenda?: string | null }
export type PedidoItemInput = {
  descricao: string
  quantidade: Decimalish
  tamanho?: Decimalish
  preco_unitario: Decimalish
  total: Decimalish
  componente?: string | null
}

export type PedidoCompraInput = {
  categoria: PedidoCategoria | string
  status?: PedidoCompraStatus | string | null
  valor_orcado?: Decimalish | null
  valor_realizado?: Decimalish | null
  frete?: Decimalish | null
  descricao?: string | null
  observacoes?: string | null
  fornecedor_id?: number | string | null
  data_entrega?: string | Date | null
  endereco_entrega?: string | null
  nome_receptor?: string | null
  telefone_receptor?: string | null
  link_maps?: string | null
  itens?: PedidoItemInput[]
}

export type CriarObraInput = {
  vendedorId?: number
  origemComercial?: string
  orcamentoId: number
  titulo?: string | null
  endereco_obra: string
  maps_url: string
  tipo_obra: string
  largura: Decimalish
  comprimento: Decimalish
  largura_maior?: Decimalish
  largura_menor?: Decimalish
  comprimento_maior?: Decimalish
  comprimento_menor?: Decimalish
  is_l_shape?: boolean
  telha_escolhida: string
  valor_obra: Decimalish
  valor_mao_de_obra: Decimalish
  observacoes?: string | null
  cor_stain?: string | null
  equipe_id?: number | null
  imagens?: ImagemInput[]
  actorUserId: number
  clienteCpf?: string | null
  forceUpdateClienteCpf?: boolean
  status?: ObraStatus | string | null

  pagamento_entrada?: Decimalish
  forma_pagamento_entrada?: string | null
  status_pagamento_entrada?: PagamentoStatus | string | null
  pagamento_quitacao?: Decimalish
  forma_pagamento_quitacao?: string | null
  status_pagamento_quitacao?: PagamentoStatus | string | null

  telhaItens?: PedidoItemInput[]
  madeiraItens?: PedidoItemInput[]
  materiaisItens?: PedidoItemInput[]
  andaimesItens?: PedidoItemInput[]

  fornecedor_telha_id?: number | null
  fornecedor_madeira_id?: number | null
  andaimes_fornecedor_id?: number | null

  pedidosCompra?: PedidoCompraInput[]

  data_prev_inicio?: string | Date | null
  data_prev_conclusao?: string | Date | null
}

export type CriarObraResult = {
  obraId: number
  orcamentoId: number
  centroCustoId: number
  pedidoCompraId: number | null
  pedidos: Partial<Record<PedidoCategoria, number>>
}

export async function criarObraComHeadPedidoCompra(input: CriarObraInput): Promise<CriarObraResult> {
  if (!Number.isFinite(Number(input?.orcamentoId))) {
    throw new ObraCreateError("PAYLOAD_INVALIDO", "orcamentoId inválido.", "validate")
  }

  // Ids das contas auto-geradas, para notificar após o commit (fora da transação).
  let createdReceivableIds: number[] = []
  let createdPayableIds: number[] = []

  await syncFixedFinancialCategoryTaxonomy()

  const result = await prisma.$transaction(
    async (tx) => {
      const orc = await tx.orcamento.findUnique({
        where: { id: input.orcamentoId },
        include: {
          obra: true,
          orcamento_material: true,
          cliente: { include: { cidades: true } },
        },
      })
      if (!orc) throw new ObraCreateError("ORCAMENTO_NAO_ENCONTRADO", "Orçamento não encontrado.")
      if (orc.lancado_obra || orc.obra) throw new ObraCreateError("ORCAMENTO_JA_LANCADO", "Já existe obra.")

      const obra = await tx.obras.create({
        data: {
          orcamento: { connect: { id: input.orcamentoId } },
          cliente: { connect: { id: orc.cliente_id } },
          ...(input.equipe_id ? { equipe: { connect: { id: input.equipe_id } } } : {}),
          titulo: input.titulo && input.titulo.trim() !== ""
            ? input.titulo.trim()
            : formatObraTitle(
                orc.cliente.nome || "Cliente",
                orc.cliente.bairro || "",
                orc.cliente.cidades?.nome || ""
              ),

          endereco_obra: input.endereco_obra,
          maps_url: input.maps_url,
          tipo_obra: input.tipo_obra,
          largura: d(input.largura),
          comprimento: d(input.comprimento),
          largura_maior: input.largura_maior != null ? d(input.largura_maior) : null,
          largura_menor: input.largura_menor != null ? d(input.largura_menor) : null,
          comprimento_maior: input.comprimento_maior != null ? d(input.comprimento_maior) : null,
          comprimento_menor: input.comprimento_menor != null ? d(input.comprimento_menor) : null,
          is_l_shape: !!input.is_l_shape,
          telha_escolhida: input.telha_escolhida,
          cor_stain: input.cor_stain ?? orc.cor_stain,
          valor_obra: d(input.valor_obra),
          valor_mao_de_obra: d(input.valor_mao_de_obra),
          ...(mapObraStatus(input.status) ? { status: mapObraStatus(input.status)! } : {}),
          observacoes: input.observacoes ?? null,
          ...(input.pagamento_entrada !== undefined ? { pagamento_entrada: d(input.pagamento_entrada) } : {}),
          ...(input.forma_pagamento_entrada !== undefined ? { forma_pagamento_entrada: input.forma_pagamento_entrada } : {}),
          ...(mapPagamentoStatus(input.status_pagamento_entrada)
            ? { status_pagamento_entrada: mapPagamentoStatus(input.status_pagamento_entrada)! }
            : {}),
          ...(input.pagamento_quitacao !== undefined ? { pagamento_quitacao: d(input.pagamento_quitacao) } : {}),
          ...(input.forma_pagamento_quitacao !== undefined ? { forma_pagamento_quitacao: input.forma_pagamento_quitacao } : {}),
          ...(mapPagamentoStatus(input.status_pagamento_quitacao)
            ? { status_pagamento_quitacao: mapPagamentoStatus(input.status_pagamento_quitacao)! }
            : {}),
          createdBy: { connect: { id: input.actorUserId } },
          updatedBy: { connect: { id: input.actorUserId } },
          data_inicio_obra: new Date(), // Auto-fill Início with today's date

        },
        select: { id: true, titulo: true },
      })

      const centroCusto = await getOrCreateActiveCostCenterForWork(tx, obra.id)

      // REMOVED: User requested NO automatic scheduling segments upon creation.
      // if (input.equipe_id && inicio && conclusao) {
      //   await tx.ordem_servico.create({
      //     data: {
      //       obra: { connect: { id: obra.id } },
      //       equipe: { connect: { id: input.equipe_id } },
      //       data_prev_inicio: inicio,
      //       data_prev_conclusao: conclusao,
      //     },
      //     select: { id: true },
      //   })
      // }

      // -----------------------------------------------------------------------
      // AUTOMATION LOGIC (User Request: 3 specific POs)
      // -----------------------------------------------------------------------

      const pedidos: Partial<Record<PedidoCategoria, number>> = {}
      let primeiroPedidoId: number | null = null

      // 1. ANDAIME (Fixed rule: 12 Andames + 3 Plataformas)
      const andaimeItems: PedidoItemInput[] = [
        { descricao: "Andames", quantidade: 12, preco_unitario: 8, total: 12 * 8 },
        { descricao: "Plataformas", quantidade: 3, preco_unitario: 8, total: 3 * 8 },
      ]

      // 2. MADEIRA (Exact copy from Budget)
      const madeiraItems: PedidoItemInput[] = []
      if (orc.orcamento_material) {
        orc.orcamento_material.forEach((m) => {
          const tipo = normalizeStr(m.tipo || "")
          const isMadeira =
            tipo.includes("madeira") || tipo.includes("vigamento") || tipo.includes("ripa") || tipo.includes("caibro")

          if (isMadeira) {
            const qtd = Number(m.quantidade) || 0
            const preco = Number(m.preco_unitario) || 0
            const size = Number(m.tamanho) || 0
            let total = Number(m.total) || 0

            if (size > 0) total = qtd * preco * size
            else if (!total) total = qtd * preco

            madeiraItems.push({
              descricao: m.descricao || "Item Madeira",
              quantidade: m.quantidade,
              preco_unitario: m.preco_unitario,
              tamanho: m.tamanho ?? undefined,
              total: total,
              componente: m.componente,
            })
          }
        })
      }

      // 3. TELHA (Item chosen in Obra Input -> Find qty in Budget)
      const telhaItems: PedidoItemInput[] = []
      const telhaEscolhidaNorm = normalizeStr(input.telha_escolhida || "")

      // Find the budget item that matches the chosen tile
      // Preferindo a linha marcada como "vai pra proposta" (proposta !== false) entre as candidatas,
      // já que pode haver mais de um fornecedor cadastrado para a mesma telha.
      let telhaBudgetItem: (typeof orc.orcamento_material)[number] | undefined = undefined
      if (telhaEscolhidaNorm) {
        const candidatas = orc.orcamento_material.filter((m) => {
          const d = normalizeStr(m.descricao || "")
          return d.includes(telhaEscolhidaNorm) || telhaEscolhidaNorm.includes(d)
        })
        telhaBudgetItem = candidatas.find((m) => m.proposta !== false) ?? candidatas[0]
      }

      // If strict match fails, try looking for any "telha" item if the input was generic
      if (!telhaBudgetItem && orc.orcamento_material) {
        telhaBudgetItem = orc.orcamento_material.find(m => {
          const t = normalizeStr(m.tipo || "")
          return t.includes("telha")
        })
      }

      if (telhaBudgetItem) {
        telhaItems.push({
          descricao: telhaBudgetItem.descricao || input.telha_escolhida,
          quantidade: telhaBudgetItem.quantidade,
          preco_unitario: telhaBudgetItem.preco_unitario,
          total: telhaBudgetItem.total,
        })
      } else {
        // Fallback if not found in budget: Create with qty 0 or 1? User said "busca a quantidade". 
        // If not found, we create it anyway with the name provided.
        telhaItems.push({
          descricao: input.telha_escolhida || "Telha",
          quantidade: 0,
          preco_unitario: 0,
          total: 0
        })
      }

      // Auto-Fill Data
      const finalObraTitle = input.titulo && input.titulo.trim() !== ""
        ? input.titulo.trim()
        : formatObraTitle(orc.cliente.nome || "Cliente", orc.cliente.bairro || "", orc.cliente.cidades?.nome || "");
      const formatTitle = (cat: string) => `${cat} - ${finalObraTitle}`

      // Resolve supplier IDs with fallback from orcamento
      const madeiraFornecedorId = input.fornecedor_madeira_id ?? orc.id_fornecedor ?? null

      // Fornecedor da telha em cascata: input manual (override explícito) vence;
      // senão, cai pro fornecedor marcado (ou primeiro) no orçamento; senão, null.
      const telhaFornecedorId = input.fornecedor_telha_id ?? telhaBudgetItem?.fornecedor_id ?? null

      const gruposAutomated: { categoria: PedidoCategoria; itens: PedidoItemInput[]; fornecedor?: number | null }[] = [
        { categoria: PedidoCategoria.TELHA, itens: telhaItems, fornecedor: telhaFornecedorId },
        { categoria: PedidoCategoria.MADEIRA, itens: madeiraItems, fornecedor: madeiraFornecedorId },
        { categoria: PedidoCategoria.ANDAIMES, itens: andaimeItems, fornecedor: input.andaimes_fornecedor_id },
      ]

      for (const g of gruposAutomated) {
        // Even if empty items (e.g. no madeira in budget), good to check if we should skip or create empty?
        // User said "vais gerar três pedidos". So we generate them.
        // Exception: If items empty for things that require items? 
        // Andaime is fixed. Telha is fixed. Madeira might be empty. 
        // We will create if items > 0.
        if (g.itens.length === 0) continue

        const somaTotal = g.itens.reduce((acc, it) => acc + Number(d(it.total)), 0)

        // Calculate total frete for this group
        // Note: For 'TELHA', we might have aggregated items, but 'frete' might be per truck or per item. 
        // In 'orcamento_material', 'frete' is a Decimal field. We sum it up.
        // We need to access the original items to get the frete, but 'g.itens' only has 'PedidoItemInput' which doesn't have frete.
        // However, we built 'g.itens' from source data. 
        // Let's improve the data collection above to include frete, or just recalculate here if possible. 
        // Actually, 'PedidoItemInput' doesn't have frete. 
        // We should calculate 'somaFrete' BEFORE this loop when we are building the items.

        // REFACTORING STRATEGY: 
        // 1. I will calculate `somaFrete` for each group (Telha, Madeira, Andaime) separately above.
        // 2. Then I will pass it here. 

        // Frete da telha NÃO entra aqui: `telhaBudgetItem.total` (usado em `telhaItems`)
        // já é `quantidade * preco_unitario + frete` (ver salvar-orcamento-db.ts /
        // edit-orcamento-db.ts). Se também somássemos o frete no header do pedido,
        // `calculatePedidoAmount` (itens.total + pedido.frete) contaria o frete em dobro.
        // Madeira e Andaimes não têm esse problema: seus `total` nunca incluem frete
        // (frete de madeira é sempre 0 no orçamento; andaimes é regra fixa sem frete).
        const somaFrete = 0

        const catLabel = g.categoria === PedidoCategoria.ANDAIMES ? "Andaimes" :
          g.categoria === PedidoCategoria.TELHA ? "Telha" : "Madeira"

        const tituloAuto = formatTitle(catLabel)

        const pedido = await tx.pedido_compra.create({
          data: {
            obra: { connect: { id: obra.id } },
            categoria: g.categoria,
            status: PedidoCompraStatus.RASCUNHO,
            ...(g.fornecedor ? { fornecedor: { connect: { id: g.fornecedor } } } : {}),
            valor_orcado: somaTotal > 0 ? new Prisma.Decimal(somaTotal) : null,
            frete: somaFrete > 0 ? new Prisma.Decimal(somaFrete) : null,
            descricao: tituloAuto, // Auto-filled Title
            nome_receptor: orc.cliente.nome,
            telefone_receptor: orc.cliente.telefone,
            link_maps: input.maps_url,
            endereco_entrega: input.endereco_obra, // Auto-filled Address
          },
          select: { id: true },
        })

        if (!primeiroPedidoId) primeiroPedidoId = pedido.id
        pedidos[g.categoria] = pedido.id

        for (const it of g.itens) {
          await tx.pedido_itens.create({
            data: {
              pedido_compra_id: pedido.id,
              descricao: it.descricao,
              quantidade: d(it.quantidade),
              tamanho: g.categoria === PedidoCategoria.MADEIRA && it.tamanho != null ? d(it.tamanho) : null,
              preco_unitario: d(it.preco_unitario),
              total: d(it.total),
              componente: it.componente,
            },
          })
        }

      }

      if (Array.isArray(input.imagens) && input.imagens.length > 0) {
        await tx.obra_imagens.createMany({
          data: input.imagens.map((img) => ({
            obra_id: obra.id,
            url: img.url,
            ordem: img.ordem ?? null,
            legenda: img.legenda ?? null,
          })),
        })
      }

      await tx.orcamento.update({
        where: { id: input.orcamentoId },
        data: { lancado_obra: true, lancado_obra_em: new Date(), updatedBy: { connect: { id: input.actorUserId } } },
      })

      try {
        await fecharNoFunil(tx, obra.id, input.orcamentoId, input.origemComercial, input.actorUserId, input.vendedorId)
      } catch (erro) {
        if (erro instanceof OrigemInvalida) throw new ObraCreateError("PAYLOAD_INVALIDO", erro.message, "validate")
        throw erro
      }
      createdReceivableIds = await syncObraReceivables(tx, obra.id, input.actorUserId)
      createdPayableIds = await syncObraPayables(tx, obra.id, input.actorUserId)

      return {
        obraId: obra.id,
        orcamentoId: input.orcamentoId,
        centroCustoId: centroCusto.id,
        pedidoCompraId: primeiroPedidoId,
        pedidos,
      }
    },
    { maxWait: 20000, timeout: 60000 }
  )

  // Notifica as contas auto-geradas após o commit (fire-and-forget).
  for (const id of createdReceivableIds) await notifyContaReceberCriadaById(id)
  for (const id of createdPayableIds) await notifyContaPagarCriadaById(id)

  return result
}
