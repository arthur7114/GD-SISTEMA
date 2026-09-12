import assert from "node:assert/strict"

import { buildObraPayablePlan } from "../src/actions/financeiro/payables/sync-obra-payables"

const base = { data_contrato: new Date("2026-09-01T12:00:00Z"), data_criacao: null }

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
    ["MAO_DE_OBRA:1500", "COMISSAO:300"],
)

// Obra sem comissão no orçamento: não gera a conta (21 obras estão assim).
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 1500 as never,
        budget_snapshot: { comissao_previsto: 0 as never },
    })),
    ["MAO_DE_OBRA:1500"],
)

// Comissão fora do padrão é respeitada, não forçada para 300.
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 2400 as never,
        budget_snapshot: { comissao_previsto: 600 as never },
    })),
    ["MAO_DE_OBRA:2400", "COMISSAO:600"],
)

// Obra antiga sem snapshot de orçamento: só mão de obra, sem quebrar.
assert.deepEqual(
    origens(buildObraPayablePlan({ ...base, valor_mao_de_obra: 1000 as never, budget_snapshot: null })),
    ["MAO_DE_OBRA:1000"],
)

// Sem mão de obra mas com comissão: gera só a comissão.
assert.deepEqual(
    origens(buildObraPayablePlan({
        ...base,
        valor_mao_de_obra: 0 as never,
        budget_snapshot: { comissao_previsto: 300 as never },
    })),
    ["COMISSAO:300"],
)

// Vencimento das duas contas é a data do contrato.
const plan = buildObraPayablePlan({
    ...base,
    valor_mao_de_obra: 1500 as never,
    budget_snapshot: { comissao_previsto: 300 as never },
})
assert.equal(plan.length, 2)
for (const item of plan) assert.equal(item.vencimento.getDate(), 1)

console.log("obra payables plan: ok")
