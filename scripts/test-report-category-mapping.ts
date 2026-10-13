import assert from "node:assert/strict"

import { getArthurValorPrevisto } from "../src/actions/financeiro/payables/sync-obra-payables"
import { CategoryMapping, REPORT_CATEGORIES } from "../src/services/financial/category-mapping"

// Andaime tem linha própria no Orçado vs Realizado, comparada com o andaime previsto.
assert.equal(CategoryMapping.getKey("Andaime"), "ANDAIMES")
assert.equal(REPORT_CATEGORIES.find((c) => c.key === "ANDAIMES")?.budgetField, "andaime_previsto")

// Os R$ 100 do Arthur caem em Folha de Pagamento, não em Outros (era o aviso de "não mapeadas").
assert.equal(CategoryMapping.getKey("Folha de Pagamento"), "FOLHA_PAGAMENTO")

// Outros fica só para o que de fato não tem linha, e sem previsto.
assert.equal(CategoryMapping.getKey("Combustível"), "OUTROS")
assert.equal(REPORT_CATEGORIES.find((c) => c.key === "OUTROS")?.budgetField, null)

// Previsto da Folha segue a mesma regra da conta a pagar do Arthur.
assert.equal(getArthurValorPrevisto({ data_contrato: null, data_criacao: new Date(2026, 8, 8, 12) }), 100)
assert.equal(getArthurValorPrevisto({ data_contrato: new Date(2026, 7, 31, 12), data_criacao: null }), 0)

console.log("report category mapping: ok")
