/**
 * Cálculo do previsto (snapshot de orçamento) da obra e a garantia de que ele existe.
 *
 * Fica separado de `budget-snapshot.service.ts` porque as contas a pagar da obra
 * dependem dele, e o serviço depende das contas a pagar.
 */
import { prisma } from "@/lib/prisma"
import { Prisma, StatusFinanceiro } from "@prisma/client"
import { taxaCartaoPrevista } from "@/lib/financial/taxa-cartao"
import { ACRESCIMO_ORIGEM_PREFIXO } from "@/app/obras/lib/acrescimos"

export type Decimalish = Prisma.Decimal | number | string | null | undefined
export type BudgetSnapshotClient = Pick<typeof prisma, "auditLog" | "obra_budget_snapshot" | "obras" | "contaReceber">

export const BUDGET_FIELDS = [
    "receita_orcada",
    "mao_de_obra_orcada",
    "madeira_previsto",
    "telha_previsto",
    "andaime_previsto",
    "materiais_previsto",
    "comissao_previsto",
    "frete_previsto",
    "empresa_ps_previsto",
    "empresa_gd_previsto",
    "taxa_cartao_previsto",
] as const

export type BudgetField = (typeof BUDGET_FIELDS)[number]

/**
 * Receita e mão de obra espelham a própria obra (editar no previsto grava na obra),
 * então nunca ficam presas como manuais.
 */
export const OBRA_MIRROR_FIELDS: readonly BudgetField[] = ["receita_orcada", "mao_de_obra_orcada"]

/**
 * Taxa de cartão prevista de um pagamento: o percentual da maquininha para o
 * número de parcelas sobre o valor passado no cartão. Antes saía do fator de
 * acréscimo do orçamento, que só existe para 10x e 18x: em 5x, 12x, 21x etc.
 * a taxa prevista ficava zero e o lucro previsto da obra saía inflado.
 */
export function cardFeeForPayment(valor: Decimalish, forma: string | null | undefined) {
    return taxaCartaoPrevista(Number(asDecimal(valor).toString()), forma)
}

export function asDecimal(value: Decimalish) {
    if (value instanceof Prisma.Decimal) return value
    if (value == null || value === "") return new Prisma.Decimal(0)
    return new Prisma.Decimal(String(value).replace(",", "."))
}

function positiveOrFallback(value: Decimalish, fallback: Decimalish) {
    const decimal = asDecimal(value)
    return decimal.gt(0) ? decimal : asDecimal(fallback)
}

function normalizeStr(value: string | null | undefined) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .trim()
}

function calculateMaterialAmount(material: {
    quantidade?: Decimalish
    preco_unitario?: Decimalish
    tamanho?: Decimalish
    frete?: Decimalish
    total?: Decimalish
}) {
    const total = asDecimal(material.total)
    if (!total.isZero()) return total

    const quantidade = asDecimal(material.quantidade)
    const preco = asDecimal(material.preco_unitario)
    const tamanho = asDecimal(material.tamanho)
    const base = tamanho.gt(0) ? quantidade.mul(preco).mul(tamanho) : quantidade.mul(preco)

    return base.plus(asDecimal(material.frete))
}

function isMadeiraMaterial(material: { tipo: string | null; descricao: string | null; componente: string | null }) {
    const text = normalizeStr(`${material.tipo ?? ""} ${material.descricao ?? ""} ${material.componente ?? ""}`)
    return text.includes("madeira") || text.includes("vigamento") || text.includes("ripa") || text.includes("caibro")
}

function isTelhaMaterial(material: { tipo: string | null; descricao: string | null }) {
    const text = normalizeStr(`${material.tipo ?? ""} ${material.descricao ?? ""}`)
    return text.includes("telha")
}

function isAndaimeMaterial(material: { tipo: string | null; descricao: string | null }) {
    const text = normalizeStr(`${material.tipo ?? ""} ${material.descricao ?? ""}`)
    return text.includes("andaime") || text.includes("plataforma")
}

function matchesSelectedTelha(material: { descricao: string | null }, selectedTelha: string) {
    const materialName = normalizeStr(material.descricao)
    const selected = normalizeStr(selectedTelha)
    if (!selected) return false
    return materialName.includes(selected) || selected.includes(materialName)
}

/**
 * Previsto calculado a partir do estado atual da obra e do orçamento vinculado:
 * - Obra: valor_obra (receita), valor_mao_de_obra, telha_escolhida, pagamentos
 * - Orçamento: madeira, telha selecionada, andaime, materiais, comissão, frete, empresas
 */
export async function calculateBaselineData(obraId: number, client: BudgetSnapshotClient = prisma) {
    const obra = await client.obras.findUniqueOrThrow({
        where: { id: obraId },
        select: {
            valor_obra: true,
            valor_mao_de_obra: true,
            telha_escolhida: true,
            pagamento_entrada: true,
            forma_pagamento_entrada: true,
            pagamento_quitacao: true,
            forma_pagamento_quitacao: true,
            orcamento: {
                select: {
                    totais_madeiras_preco: true,
                    totais_materiais_preco: true,
                    totais_comissao_preco: true,
                    totais_empresa_ps_preco: true,
                    totais_empresa_gd_preco: true,
                    totais_frete_preco: true,
                    orcamento_material: {
                        select: {
                            tipo: true,
                            descricao: true,
                            componente: true,
                            quantidade: true,
                            preco_unitario: true,
                            tamanho: true,
                            frete: true,
                            total: true,
                        },
                    },
                },
            },
        },
    })

    const materials = obra.orcamento?.orcamento_material ?? []
    const selectedTelha = obra.telha_escolhida ?? ""
    const sumMaterials = (predicate: (material: (typeof materials)[number]) => boolean) =>
        materials
            .filter(predicate)
            .reduce((acc, material) => acc + Number(calculateMaterialAmount(material).toString()), 0)

    const madeiraPrevista = obra.orcamento?.totais_madeiras_preco ?? sumMaterials(isMadeiraMaterial)
    const telhas = materials.filter(isTelhaMaterial)
    const telhaSelecionada = selectedTelha
        ? telhas.filter((material) => matchesSelectedTelha(material, selectedTelha))
        : []
    const telhaPrevista = sumMaterials((material) =>
        telhaSelecionada.length > 0
            ? isTelhaMaterial(material) && matchesSelectedTelha(material, selectedTelha)
            : false
    )
    // Acréscimos pagos no cartão também têm taxa; o valor deles já está no valor da obra.
    const acrescimos = await client.contaReceber.findMany({
        where: {
            obra_id: obraId,
            origem_obra_tipo: { startsWith: `${ACRESCIMO_ORIGEM_PREFIXO}-` },
            status: { not: StatusFinanceiro.CANCELADO },
        },
        select: { valor_total: true, forma_pagamento_origem: true },
    })
    const taxaCartaoPrevista =
        cardFeeForPayment(obra.pagamento_entrada, obra.forma_pagamento_entrada) +
        cardFeeForPayment(obra.pagamento_quitacao, obra.forma_pagamento_quitacao) +
        acrescimos.reduce((soma, conta) => soma + cardFeeForPayment(conta.valor_total, conta.forma_pagamento_origem), 0)

    const andaimePrevisto = sumMaterials(isAndaimeMaterial)
    const materiaisPrevisto = obra.orcamento?.totais_materiais_preco ?? sumMaterials(
        (material) => !isMadeiraMaterial(material) && !isTelhaMaterial(material) && !isAndaimeMaterial(material)
    )

    return {
        receita_orcada: asDecimal(obra.valor_obra),
        mao_de_obra_orcada: asDecimal(obra.valor_mao_de_obra),
        madeira_previsto: asDecimal(madeiraPrevista),
        telha_previsto: asDecimal(telhaPrevista),
        andaime_previsto: asDecimal(andaimePrevisto),
        materiais_previsto: asDecimal(materiaisPrevisto),
        comissao_previsto: asDecimal(obra.orcamento?.totais_comissao_preco),
        frete_previsto: asDecimal(obra.orcamento?.totais_frete_preco),
        empresa_ps_previsto: positiveOrFallback(obra.orcamento?.totais_empresa_ps_preco, obra.valor_mao_de_obra),
        empresa_gd_previsto: asDecimal(obra.orcamento?.totais_empresa_gd_preco),
        taxa_cartao_previsto: asDecimal(taxaCartaoPrevista),
    } satisfies Record<BudgetField, Prisma.Decimal>
}

/**
 * Garante que a obra tem previsto e devolve o que está gravado.
 *
 * Seguro com chamadas simultâneas: o INSERT usa ON CONFLICT DO NOTHING, então
 * quem perde a corrida só lê a linha que o outro gravou, em vez de estourar a
 * unique de `obra_id`.
 */
export async function ensureBudgetSnapshot(client: BudgetSnapshotClient, obraId: number) {
    const existing = await client.obra_budget_snapshot.findUnique({ where: { obra_id: obraId } })
    if (existing) return existing

    const data = await calculateBaselineData(obraId, client)
    await client.obra_budget_snapshot.createMany({
        data: [{ obra_id: obraId, ...data }],
        skipDuplicates: true,
    })
    return client.obra_budget_snapshot.findUniqueOrThrow({ where: { obra_id: obraId } })
}

/**
 * Trava a linha da obra até o fim da transação. Toda escrita no previsto ou nas
 * contas automáticas da obra passa por aqui, então duas gravações da mesma obra
 * nunca se cruzam.
 */
export async function lockObra(tx: Prisma.TransactionClient, obraId: number) {
    const rows = await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM obras WHERE id = ${obraId} FOR UPDATE`
    if (rows.length === 0) throw new Error("Obra nao encontrada")
}
