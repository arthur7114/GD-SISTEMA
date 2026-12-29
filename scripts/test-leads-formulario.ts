import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import {
  anuncioDoPedido,
  conversaoPagina,
  codigoDoPedido,
  dadosDoPedido,
  formularioSchema,
  pedidoQualificado,
  veioDeAnuncio,
} from "../src/services/leads/formulario"
import { loteSchema } from "../src/services/leads/lead-eventos"
import { passoSchema, PASSOS_DA_PAGINA } from "../src/services/leads/pagina"

const pedido = {
  event_id: "gd-1798400000000-abc123",
  codigo: "L2AR",
  nome: " Ana  Souza ",
  whatsapp: "5585999998888",
  tipo: "Garagem",
  cidade: "Caucaia",
  prazo: "3meses",
  largura: 4,
  comprimento: 6.5,
  faixa_vista: [8000, 10400],
  versao: "visual",
}

const ok = formularioSchema.parse(pedido)
assert.equal(ok.nome, "Ana Souza")
assert.equal(ok.whatsapp, "5585999998888")
assert.equal(dadosDoPedido(ok).m2, 26)
assert.equal(dadosDoPedido(ok).qualificado, true)

// Os passos que a página manda são os que o GD conhece, e o pedido leva a visita.
assert.equal(formularioSchema.parse({ ...pedido, visita_id: "9fe2f026a23fa32ef34c31ae" }).visita_id, "9fe2f026a23fa32ef34c31ae")
const pagina = ["gd.js", "index.html", "obrigado.html"].map((f) => readFileSync(`lp/public/${f}`, "utf8")).join("\n")
const mandados = new Set([...pagina.matchAll(/registra\('([A-Z_]+)'/g)].map((m) => m[1]))
assert.deepEqual([...mandados].sort(), [...PASSOS_DA_PAGINA].sort())
assert.equal(passoSchema.safeParse({ visita_id: "9fe2f026a23fa32ef34c31ae", tipo: "VISITA" }).success, true)
assert.equal(passoSchema.safeParse({ visita_id: "9fe2f026a23fa32ef34c31ae", tipo: "OUTRO" }).success, false)

// Recusas.
for (const [campo, valor] of Object.entries({
  event_id: "x",
  codigo: "L0AR",
  nome: "123",
  whatsapp: "8533334444",
  tipo: "Piscina",
  cidade: "",
  prazo: "ontem",
  largura: 0,
  comprimento: 51,
  faixa_vista: [1],
})) {
  assert.equal(formularioSchema.safeParse({ ...pedido, [campo]: valor }).success, false, campo)
}
// Rastro comprido é cortado, não derruba o pedido.
assert.equal(formularioSchema.parse({ ...pedido, fbclid: "x".repeat(5000) }).fbclid?.length, 500)
// Campo que a página não manda não entra; qualificado vem daqui.
const extra = dadosDoPedido(formularioSchema.parse({ ...pedido, cidade: "Sobral", qualificado: true, admin: 1 }))
assert.equal(extra.qualificado, false)
assert.equal("admin" in extra, false)

assert.equal(pedidoQualificado({ cidade: "eusebio", prazo: "mes" }), true)
assert.equal(pedidoQualificado({ cidade: "Eusébio", prazo: "pesquisa" }), false)

// Macro sem trocar não é id de anúncio.
assert.equal(anuncioDoPedido({ ad_id: "{{ad.id}}" }), null)
assert.equal(anuncioDoPedido({ ad_id: "120210000000000001" }), "120210000000000001")
assert.equal(veioDeAnuncio({ ad_id: undefined, fbclid: undefined, utm_medium: undefined }), false)
assert.equal(veioDeAnuncio({ ad_id: undefined, fbclid: undefined, utm_medium: "pago" }), true)

assert.equal(codigoDoPedido("Oi! Sou Ana.\nPrazo: neste mês.\nPedido L2AR"), "L2AR")
assert.equal(codigoDoPedido("Pedido L2AR\r\n\n**Título**"), "L2AR")
assert.equal(codigoDoPedido("quero fazer um Pedido AGORA"), null)
assert.equal(codigoDoPedido(null), null)

// Só a rota do formulário grava esse evento.
assert.equal(loteSchema.safeParse({ lead_id: 1, tipo: "FORMULARIO_ENVIADO", origem: "lp" }).success, false)

console.log("leads-formulario: ok")

const hora = new Date("2026-12-28T21:00:00Z")
const fbp = "fb.1.1798495000000.123456"
const fbc = "fb.1.1798495000000.ABC-123"
assert.equal(conversaoPagina(pedido, hora), null)
assert.equal(conversaoPagina({ ...pedido, fbc: "invalido" }, hora), null)
const capi = conversaoPagina({ ...pedido, fbc, fbp }, hora)
assert.deepEqual(capi?.user_data, { fbp, fbc })
assert.equal(capi?.event_id, pedido.event_id)
assert.equal(capi?.event_name, "Lead")
assert.equal(JSON.stringify(capi).includes(pedido.whatsapp), false)
assert.equal(JSON.stringify(capi).includes("Ana"), false)
