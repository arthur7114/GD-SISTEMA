import test from "node:test"
import assert from "node:assert/strict"
import { prepararGastos } from "./gasto-meta.mjs"

const item = { date_start: "2026-01-01", ad_id: "10001", spend: "1.25", campaign_name: "GD | Exemplo" }
test("inclui só campanhas GD na conta compartilhada", () => {
  const [lote] = prepararGastos(
    { data: [item] },
    {
      data: [
        { ...item, ad_id: "10002" },
        { ...item, campaign_name: "Outro" },
      ],
    },
  )
  assert.deepEqual(
    lote.json.linhas.map((l) => l.ad_id),
    ["10001", "10002"],
  )
  assert.equal(lote.json.linhas[0].gasto, 1.25)
})
test("recusa resposta parcial, inválida ou duplicada", () => {
  for (const segunda of [
    { error: true },
    { data: [item] },
    { data: [], paging: { next: true } },
    { data: [{ ...item, ad_id: "10002", spend: null }] },
  ])
    assert.throws(() => prepararGastos({ data: [item] }, segunda))
})
test("respeita o tamanho máximo de cada lote", () => {
  const linhas = Array.from({ length: 501 }, (_, i) => ({ ...item, ad_id: String(10000 + i) }))
  assert.deepEqual(
    prepararGastos({ data: linhas.slice(0, 400) }, { data: linhas.slice(400) }).map(
      (l) => l.json.linhas.length,
    ),
    [500, 1],
  )
})
