import { Prisma, StatusFinanceiro, TipoCategoria } from "@prisma/client"
import { getTodayDateOnlyDate } from "@/lib/date-only"
import { ensureBudgetSnapshot, lockObra } from "@/services/budget-snapshot-baseline"

type Tx = Prisma.TransactionClient
type ObraPayableOrigin = "MAO_DE_OBRA" | "COMISSAO" | "ARTHUR"

function toNumber(value: Prisma.Decimal | number | string | null | undefined) {
    const numberValue = Number(value ?? 0)
    return Number.isFinite(numberValue) ? numberValue : 0
}

function startOfDate(value: Date) {
    const date = new Date(value)
    date.setHours(0, 0, 0, 0)
    return date
}

function addDays(value: Date, days: number) {
    const date = new Date(value)
    date.setDate(date.getDate() + days)
    return date
}

type PayablePlanItem = {
    origem: ObraPayableOrigin
    parcela: number
    totalParcelas: number
    valor: number
    vencimento: Date
}

/**
 * Resolve (ou cria) a categoria "Mão de Obra" filha de "Custos diretos" (DESPESA).
 * Espelha getReceivableCategoryId, mas para o lado de despesa.
 */
/** Nome do beneficiário da comissão; casa com o cadastro em `fornecedores`. */
const COMISSAO_FORNECEDOR = "Josué de Castro Barbosa Neto"

/**
 * A comissão automática vale para obras com data-base a partir de 10/09/2026
 * (a 113 foi a primeira). Antes disso a comissão era lançada à mão, fora da obra;
 * sem o corte, salvar uma obra antiga criaria uma comissão em duplicidade.
 */
const COMISSAO_INICIO = new Date(2026, 8, 10)

/** Marca a conta automática que o sync cancelou porque o item saiu do plano da obra. */
const CANCELAMENTO_AUTO_OBRA = "AUTO_OBRA"

/**
 * Toda obra a partir de 01/09/2026 paga R$ 100 ao Arthur, lançado em Folha de Pagamento.
 * Obras anteriores ficam de fora mesmo quando editadas.
 */
const ARTHUR_FORNECEDOR = "Arthur"
const ARTHUR_VALOR = 100
/** O repasse ao Arthur vence 3 dias depois da data-base da obra. */
const ARTHUR_PRAZO_DIAS = 3
const ARTHUR_INICIO = new Date(2026, 8, 1)

/** Quanto a obra paga ao Arthur, pela data-base (contrato, ou criação). */
export function getArthurValorPrevisto(obra: { data_contrato: Date | null; data_criacao: Date | null } | Date) {
    const baseDate = obra instanceof Date
        ? startOfDate(obra)
        : startOfDate(obra.data_contrato ?? obra.data_criacao ?? new Date())
    return baseDate >= ARTHUR_INICIO ? ARTHUR_VALOR : 0
}

/** Resolve (ou cria) a categoria "Comissão" filha de "Custos diretos" (DESPESA). */
export async function getComissaoCategoryId(tx: Tx) {
    const parent = await getCustosDiretosParentId(tx)

    const existente = await tx.categoria.findFirst({
        where: { nome: "Comissão", categoria_pai_id: parent },
        select: { id: true },
    })
    if (existente) return existente.id

    return (await tx.categoria.create({
        data: { nome: "Comissão", tipo: TipoCategoria.DESPESA, categoria_pai_id: parent, ativo: true },
        select: { id: true },
    })).id
}

/** Fornecedor que recebe a comissão. Null quando ainda não cadastrado. */
export async function getComissaoFornecedorId(tx: Tx) {
    const fornecedor = await tx.fornecedores.findUnique({
        where: { nome: COMISSAO_FORNECEDOR },
        select: { id: true },
    })
    return fornecedor?.id ?? null
}

/** Resolve (ou cria) a categoria "Folha de Pagamento" filha de "Despesas operacionais" (DESPESA). */
export async function getFolhaPagamentoCategoryId(tx: Tx) {
    const parent = await tx.categoria.findFirst({
        where: { nome: "Despesas operacionais", categoria_pai_id: null },
        select: { id: true },
    }) ?? await tx.categoria.create({
        data: { nome: "Despesas operacionais", tipo: TipoCategoria.DESPESA, ativo: true },
        select: { id: true },
    })

    const existente = await tx.categoria.findFirst({
        where: { nome: "Folha de Pagamento", categoria_pai_id: parent.id },
        select: { id: true },
    })
    if (existente) return existente.id

    return (await tx.categoria.create({
        data: { nome: "Folha de Pagamento", tipo: TipoCategoria.DESPESA, categoria_pai_id: parent.id, ativo: true },
        select: { id: true },
    })).id
}

/** Fornecedor "Arthur". Null quando ainda não cadastrado. */
export async function getArthurFornecedorId(tx: Tx) {
    const fornecedor = await tx.fornecedores.findUnique({
        where: { nome: ARTHUR_FORNECEDOR },
        select: { id: true },
    })
    return fornecedor?.id ?? null
}

async function getCustosDiretosParentId(tx: Tx) {
    const existente = await tx.categoria.findFirst({
        where: { nome: "Custos diretos", categoria_pai_id: null },
        select: { id: true },
    })

    if (existente) {
        return (await tx.categoria.update({
            where: { id: existente.id },
            data: { tipo: TipoCategoria.DESPESA, ativo: true },
            select: { id: true },
        })).id
    }

    return (await tx.categoria.create({
        data: { nome: "Custos diretos", tipo: TipoCategoria.DESPESA, ativo: true },
        select: { id: true },
    })).id
}

export async function getMaoDeObraCategoryId(tx: Tx) {
    let parent = await tx.categoria.findFirst({
        where: { nome: "Custos diretos", categoria_pai_id: null },
        select: { id: true },
    })

    if (parent) {
        parent = await tx.categoria.update({
            where: { id: parent.id },
            data: { tipo: TipoCategoria.DESPESA, ativo: true },
            select: { id: true },
        })
    } else {
        parent = await tx.categoria.create({
            data: { nome: "Custos diretos", tipo: TipoCategoria.DESPESA, ativo: true },
            select: { id: true },
        })
    }

    const existingChild = await tx.categoria.findFirst({
        where: { nome: "Mão de Obra", categoria_pai_id: parent.id },
        select: { id: true },
    })
    if (existingChild) return existingChild.id

    return (await tx.categoria.create({
        data: {
            nome: "Mão de Obra",
            tipo: TipoCategoria.DESPESA,
            categoria_pai_id: parent.id,
            ativo: true,
        },
        select: { id: true },
    })).id
}

export function buildObraPayablePlan(obra: {
    valor_mao_de_obra: Prisma.Decimal | null
    data_contrato: Date | null
    data_criacao: Date | null
    budget_snapshot: { comissao_previsto: Prisma.Decimal } | null
    /** Já existe comissão lançada à mão para a obra (direto nela ou no centro de custo). */
    comissaoLancadaManualmente?: boolean
}) {
    const baseDate = startOfDate(obra.data_contrato ?? obra.data_criacao ?? new Date())
    const plan: PayablePlanItem[] = []

    const maoDeObra = toNumber(obra.valor_mao_de_obra)
    if (maoDeObra > 0) {
        plan.push({
            origem: "MAO_DE_OBRA",
            parcela: 1,
            totalParcelas: 1,
            valor: maoDeObra,
            vencimento: baseDate,
        })
    }

    // A comissão vem do orçamento, não de um valor fixo: a maioria das obras usa
    // R$ 300, mas há obras sem comissão e outras com valor diferente.
    const comissao = toNumber(obra.budget_snapshot?.comissao_previsto)
    if (comissao > 0 && baseDate >= COMISSAO_INICIO && !obra.comissaoLancadaManualmente) {
        plan.push({
            origem: "COMISSAO",
            parcela: 1,
            totalParcelas: 1,
            valor: comissao,
            vencimento: baseDate,
        })
    }

    const arthur = getArthurValorPrevisto(baseDate)
    if (arthur > 0) {
        plan.push({
            origem: "ARTHUR",
            parcela: 1,
            totalParcelas: 1,
            valor: arthur,
            vencimento: addDays(baseDate, ARTHUR_PRAZO_DIAS),
        })
    }

    return plan
}

function planKey(item: Pick<PayablePlanItem, "origem" | "parcela" | "totalParcelas">) {
    return `${item.origem}:${item.parcela}:${item.totalParcelas}`
}

/**
 * Comissão que alguém lançou à mão para a obra: conta não automática, não
 * cancelada, do fornecedor ou da categoria de comissão, ligada à obra ou a
 * qualquer centro de custo dela.
 */
async function hasManualComissao(tx: Tx, obraId: number, categoriaId: number, fornecedorId: number | null) {
    const count = await tx.contaPagar.count({
        where: {
            auto_gerado: false,
            status: { not: StatusFinanceiro.CANCELADO },
            OR: [{ obra_id: obraId }, { centro_custo: { obra_id: obraId } }],
            AND: [{ OR: [{ categoria_id: categoriaId }, ...(fornecedorId ? [{ fornecedor_id: fornecedorId }] : [])] }],
        },
    })
    return count > 0
}

/**
 * Gera/atualiza as contas a pagar automáticas da obra (mão de obra, comissão, Arthur).
 *
 * Trava a obra e garante o previsto antes de ler: a comissão sai do previsto, e
 * sem ele a obra recém-criada ficava sem comissão.
 */
export async function syncObraPayables(tx: Tx, obraId: number, userId?: number) {
    await lockObra(tx, obraId)
    await ensureBudgetSnapshot(tx, obraId)

    const obra = await tx.obras.findUnique({
        where: { id: obraId },
        select: {
            id: true,
            titulo: true,
            valor_mao_de_obra: true,
            data_contrato: true,
            data_criacao: true,
            budget_snapshot: { select: { comissao_previsto: true } },
            equipe: { select: { nome: true, fornecedor_id: true } },
            centro_custo: {
                where: { ativo: true },
                orderBy: { id: "asc" },
                select: { id: true },
            },
        },
    })

    if (!obra) throw new Error("Obra nao encontrada")

    const centroCustoId = obra.centro_custo[0]?.id ?? null
    const fornecedorId = obra.equipe?.fornecedor_id ?? null
    const equipeNome = obra.equipe?.nome ?? null
    const categoriaId = await getMaoDeObraCategoryId(tx)
    const comissaoCategoriaId = await getComissaoCategoryId(tx)
    const comissaoFornecedorId = await getComissaoFornecedorId(tx)
    const folhaCategoriaId = await getFolhaPagamentoCategoryId(tx)
    const arthurFornecedorId = await getArthurFornecedorId(tx)
    const comissaoLancadaManualmente = await hasManualComissao(tx, obraId, comissaoCategoriaId, comissaoFornecedorId)
    const plan = buildObraPayablePlan({ ...obra, comissaoLancadaManualmente })
    const plannedKeys = new Set(plan.map(planKey))
    const editableStatuses: StatusFinanceiro[] = [StatusFinanceiro.PENDENTE, StatusFinanceiro.ATRASADO]
    const createdIds: number[] = []

    const existing = await tx.contaPagar.findMany({
        where: {
            obra_id: obraId,
            auto_gerado: true,
        },
        select: {
            id: true,
            origem_obra_tipo: true,
            parcela_atual: true,
            total_parcelas: true,
            status: true,
            valor_pago: true,
            cancelamento_tipo: true,
        },
    })

    for (const item of plan) {
        const current = existing.find((row) =>
            row.origem_obra_tipo === item.origem &&
            row.parcela_atual === item.parcela &&
            row.total_parcelas === item.totalParcelas
        )

        const tituloObra = obra.titulo || `Obra #${obra.id}`
        const isComissao = item.origem === "COMISSAO"
        const isArthur = item.origem === "ARTHUR"
        const descricao = isArthur
            ? `Arthur - ${tituloObra}`
            : isComissao
                ? `Comissão - ${tituloObra}`
                : equipeNome
                    ? `Mão de obra - ${tituloObra} (equipe ${equipeNome})`
                    : `Mão de obra - ${tituloObra}`
        const itemFornecedorId = isArthur ? arthurFornecedorId : isComissao ? comissaoFornecedorId : fornecedorId
        const itemCategoriaId = isArthur ? folhaCategoriaId : isComissao ? comissaoCategoriaId : categoriaId

        if (current) {
            // Conta que o próprio sync cancelou (o item saiu do plano) volta quando o item volta.
            // Cancelamento feito por gente tem outro tipo e continua cancelado.
            const reativar = current.status === StatusFinanceiro.CANCELADO &&
                current.cancelamento_tipo === CANCELAMENTO_AUTO_OBRA &&
                toNumber(current.valor_pago) === 0
            if (!reativar && (!editableStatuses.includes(current.status) || toNumber(current.valor_pago) > 0)) continue

            await tx.contaPagar.update({
                where: { id: current.id },
                data: {
                    ...(reativar
                        ? { status: StatusFinanceiro.PENDENTE, cancelamento_tipo: null, cancelado_em: null, cancelado_por: null }
                        : {}),
                    descricao,
                    valor_total: item.valor,
                    data_vencimento: item.vencimento,
                    fornecedor_id: itemFornecedorId,
                    categoria_id: itemCategoriaId,
                    centro_custo_id: centroCustoId,
                    updated_by: userId,
                },
            })
            continue
        }

        const created = await tx.contaPagar.create({
            data: {
                descricao,
                valor_total: item.valor,
                valor_pago: 0,
                data_emissao: getTodayDateOnlyDate(),
                data_vencimento: item.vencimento,
                status: StatusFinanceiro.PENDENTE,
                fornecedor_id: itemFornecedorId,
                obra_id: obra.id,
                origem_obra_tipo: item.origem,
                auto_gerado: true,
                categoria_id: itemCategoriaId,
                centro_custo_id: centroCustoId,
                parcela_atual: item.parcela,
                total_parcelas: item.totalParcelas,
                created_by: userId,
                updated_by: userId,
            },
            select: { id: true },
        })
        createdIds.push(created.id)
    }

    const staleIds = existing
        .filter((row) => !plannedKeys.has(planKey({
            origem: row.origem_obra_tipo as ObraPayableOrigin,
            parcela: row.parcela_atual,
            totalParcelas: row.total_parcelas,
        })))
        .filter((row) => editableStatuses.includes(row.status) && toNumber(row.valor_pago) === 0)
        .map((row) => row.id)

    if (staleIds.length > 0) {
        await tx.contaPagar.updateMany({
            where: { id: { in: staleIds } },
            data: {
                status: StatusFinanceiro.CANCELADO,
                cancelamento_tipo: CANCELAMENTO_AUTO_OBRA,
                cancelado_em: new Date(),
                cancelado_por: userId ?? null,
                updated_by: userId,
            },
        })
    }

    // Ids das contas a pagar recém-criadas (para notificar após o commit).
    return createdIds
}
