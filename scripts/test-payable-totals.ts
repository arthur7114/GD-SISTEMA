import assert from "node:assert/strict"
import { payableSelection, payableTotals } from "../src/lib/financial/payable-totals"

const paid = Array.from({ length: 10 }, (_, id) => ({
    id, status: "PAGO" as const, valor_total: 100, valor_pago: 100,
}))
const rows = [...paid,
    { id: 10, status: "PARCIAL", valor_total: 101.23, valor_pago: 10.11 },
    { id: 11, status: "PENDENTE", valor_total: 15.22, valor_pago: 0 },
    { id: 12, status: "CANCELADO", valor_total: 500, valor_pago: 0 },
    { id: 13, status: "ATRASADO", valor_total: 0.1, valor_pago: 0 },
] as const

assert.deepEqual(payableTotals(paid), { total: 1000, open: 0 })
assert.deepEqual(payableTotals([...rows]), { total: 1116.55, open: 106.44 })
const all = payableSelection([...rows], rows.map(row => row.id))
assert.equal(all.selected.length, 13)
assert.equal(all.total, 1116.55)
assert.deepEqual(all.bulkIds, [])
const mixed = payableSelection([...rows], [0, 0, 1, 10, 12])
assert.equal(mixed.total, 301.23)
assert.equal(mixed.open, 91.12)
assert.deepEqual(mixed.bulkIds, [])
const partial = payableSelection([...rows], [10, 11, 99])
assert.deepEqual(partial.bulkIds, [10, 11])
assert.equal(partial.open, 106.34)
assert.deepEqual(payableSelection(paid, [1, 2]).bulkIds, [])
assert.deepEqual(payableTotals([]), { total: 0, open: 0 })
console.log("Soma de contas pagas, abertas e seleções mistas OK")
