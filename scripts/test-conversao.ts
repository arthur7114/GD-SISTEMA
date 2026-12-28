import assert from "node:assert/strict"
import { metricas, periodo, roas } from "../src/app/comercial/conversao/metricas"
import { percurso } from "../src/services/leads/funil"

const hoje = new Date("2026-12-28T17:00:00Z")
assert.equal(periodo(undefined, undefined, hoje)?.dias, 57)
assert.equal(periodo("2026-11-31", "2026-12-27", hoje), null)
assert.equal(periodo("2026-12-27", "2026-12-26", hoje), null)
assert.equal(periodo("2026-12-27", "2026-12-29", hoje), null)
const es = ["ORCAMENTO_CRIADO", "PROPOSTA_ENVIADA", "ORCAMENTO_CRIADO", "OBRA_FECHADA", "OBRA_CANCELADA"].map(
  (tipo, i) => ({ tipo, ocorrido_em: new Date(i) }),
)
const l = {
  ad: "a",
  vendedor: "A",
  orcamentos: 2,
  obras: 0,
  receita: 0,
  proposta: true,
  ...percurso("ORCAMENTO", es, false),
}
const m = metricas(
  [l, { ...l, ad: null, receita: 12345, obras: 2, ...percurso("GANHO", es, true) }],
  [
    { dia: "1", ad: "a", nome: "A", centavos: 101 },
    { dia: "1", ad: "b", nome: "B", centavos: 99 },
  ],
)
assert.equal(m.etapa("PROPOSTA_ENVIADA").leads, 2)
assert.equal(m.etapa("FECHADO").agora, 1)
assert.equal(m.total.ganhos, 1)
assert.equal(m.total.obras, 2)
assert.equal(m.vendedores[0].orcados, 2)
assert.equal(m.pago.orcamentos, 2)
assert.equal(m.pago.obras, 0)
assert.equal(m.anuncios[1].leads, 0)
assert.equal(m.gasto, 200)
assert.equal(m.dias, 1)
console.log("Conversão OK")

assert.equal(m.total.receita, 12345)
assert.equal(m.pago.receita, 0)
assert.equal(roas(12345, 1000), "12,35×")
assert.equal(roas(0, 100), "0,00×")
assert.equal(roas(100, 0), "—")
assert.equal(roas(100, null), "—")
