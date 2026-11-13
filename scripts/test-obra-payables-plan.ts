import assert from "node:assert/strict"

import { buildObraPayablePlan } from "../src/actions/financeiro/payables/sync-obra-payables"

const base = { data_contrato: new Date("2026-09-15T12:00:00Z"), data_criacao: null }

function origens(plan: Array<{ origem: string; valor: number }>) {
    return plan.map((p) => `${p.origem}:${p.valor}`)
}

// Obra normal: mão de obra + comissão de R$ 300 (o caso de 29 das 31 obras com comissão).
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["MAO_DE_OBRA:1500", "COMISSAO:300", "ARTHUR:100"],
)

// Obra sem comissão no orçamento: não gera a conta (21 obras estão assim).
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 0 as never },
    })),
    ["MAO_DE_OBRA:1500", "ARTHUR:100"],
)

// Comissão fora do padrão é respeitada, não forçada para 300.
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 2400 as never,
        budget_snapshot: { comissao_previsto: 600 as never },
    })),
    ["MAO_DE_OBRA:2400", "COMISSAO:600", "ARTHUR:100"],
)

// Obra antiga sem snapshot de orçamento: só mão de obra, sem quebrar.
assert.deepEqual(
    origens(buildObraPayablePlan({ ...base, valor_mao_de_obra: 1000 as never, budget_snapshot: null })),
    ["MAO_DE_OBRA:1000", "ARTHUR:100"],
)

// Sem mão de obra mas com comissão: gera só a comissão.
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 0 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["COMISSAO:300", "ARTHUR:100"],
)

// Obra entre 01/09 e 09/09/2026: tem Arthur, mas a comissão ainda era lançada à mão.
assert.deepEqual(
    origens(buildObraPayablePlan({
        data_contrato: new Date("2026-09-08T12:00:00Z"),
        data_criacao: null,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["MAO_DE_OBRA:1500", "ARTHUR:100"],
)

// A partir de 10/09/2026 a comissão é automática (a obra 113 foi a primeira).
assert.deepEqual(
    origens(buildObraPayablePlan({
        data_contrato: new Date("2026-09-10T12:00:00Z"),
        data_criacao: null,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["MAO_DE_OBRA:1500", "COMISSAO:300", "ARTHUR:100"],
)

// Comissão já lançada à mão para a obra: a automática não sai (evita pagar duas vezes).
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
        comissaoLancadaManualmente: true,
    })),
    ["MAO_DE_OBRA:1500", "ARTHUR:100"],
)

// Obra de antes de 01/09/2026 não gera Arthur nem comissão, nem quando editada.
assert.deepEqual(
    origens(buildObraPayablePlan({
        data_contrato: new Date("2026-08-31T12:00:00Z"),
        data_criacao: null,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["MAO_DE_OBRA:1500"],
)

// Mão de obra e comissão vencem na data do contrato; o repasse ao Arthur, 3 dias depois.
const plan = buildObraPayablePlan({
    ...base,
    valor_mao_de_obra: 1500 as never,
    budget_snapshot: { comissao_previsto: 300 as never },
})
assert.equal(plan.length, 3)
for (const item of plan) {
    assert.equal(item.vencimento.getDate(), item.origem === "ARTHUR" ? 18 : 15)
}

console.log("obra payables plan: ok")
