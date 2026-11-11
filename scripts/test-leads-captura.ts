import assert from "node:assert/strict"

import {
  chaveCidade,
  extrairAnuncio,
  nomeUtil,
  normalizarTelefone,
  origemInicial,
  tokenValido,
} from "../src/services/leads/leads-captura"

// Telefone: DDD + número ganha 55; já com 55 fica; JID do WhatsApp perde o sufixo.
assert.equal(normalizarTelefone("(85) 98600-7654"), "5585986007654")
assert.equal(normalizarTelefone("8532221111"), "558532221111")
assert.equal(normalizarTelefone("+55 85 98600-7654"), "5585986007654")
assert.equal(normalizarTelefone("558586007654@s.whatsapp.net"), "558586007654")
assert.equal(normalizarTelefone("986007654"), null)
assert.equal(normalizarTelefone(""), null)
assert.equal(normalizarTelefone(null), null)
assert.equal(normalizarTelefone("4915112345678"), null)

// Anúncio no formato que a Evolution manda (conversa 1013).
const comAnuncio =
  "Olá! Posso ter mais informações sobre isso?\n\n\n**Coberta em madeira sob medida**\n" +
  "Uma coberta em madeira deixa a área externa com mais sombra para receber, d...\n" +
  "https://www.instagram.com/p/DflLnYoAal3/"
assert.deepEqual(extrairAnuncio(comAnuncio), {
  titulo: "Coberta em madeira sob medida",
  corpo: "Uma coberta em madeira deixa a área externa com mais sombra para receber, d...",
  postUrl: "https://www.instagram.com/p/DflLnYoAal3/",
})
assert.equal(extrairAnuncio("Bom dia")?.titulo, undefined)
assert.equal(extrairAnuncio("Quero orçamento **urgente** por favor"), null)
assert.equal(extrairAnuncio(null), null)
// Sem corpo entre o título e o link.
assert.equal(extrairAnuncio("Oi\n\n\n**Pergolado**\nhttps://fb.me/abc")?.postUrl, "https://fb.me/abc")

// Nome de contato: emoji ou só número não serve.
assert.equal(nomeUtil("😁"), null)
assert.equal(nomeUtil("+55 85 9999"), null)
assert.equal(nomeUtil("  Maria   José "), "Maria José")

// Cidade sem acento e caixa.
assert.equal(chaveCidade("  Maracanaú "), "maracanau")
assert.equal(chaveCidade("EUSÉBIO"), chaveCidade("Eusebio"))

// Origem inicial.
assert.equal(origemInicial({ temAnuncio: true, jaECliente: true }), "ANUNCIO")
assert.equal(origemInicial({ temAnuncio: false, jaECliente: true }), "CLIENTE_ANTIGO")
assert.equal(origemInicial({ temAnuncio: false, jaECliente: false }), "NAO_INFORMADA")

// Token.
assert.equal(tokenValido("Bearer abc123", "abc123"), true)
assert.equal(tokenValido("bearer abc123", "abc123"), true)
assert.equal(tokenValido("Bearer abc124", "abc123"), false)
assert.equal(tokenValido("abc123", "abc123"), false)
assert.equal(tokenValido("Bearer abc123", ""), false)
assert.equal(tokenValido("Bearer ", undefined), false)

console.log("leads-captura: ok")
