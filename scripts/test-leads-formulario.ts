import assert from "node:assert/strict"

import {
  anuncioDoPedido,
  codigoDoPedido,
  dadosDoPedido,
  formularioSchema,
  pedidoQualificado,
  veioDeAnuncio,
} from "../src/services/leads/formulario"
import { loteSchema } from "../src/services/leads/lead-eventos"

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
