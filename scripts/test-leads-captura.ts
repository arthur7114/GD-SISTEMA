import assert from "node:assert/strict"

import {
  chaveCidade,
  chaveTelefone,
  dadosDaConversaParaLead,
  dadosDoAnuncioParaLead,
  extrairAnuncio,
  nomeUtil,
  normalizarTelefone,
  origemInicial,
  tokenValido,
  variantesTelefone,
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

// Celular com e sem o 9º dígito: a Evolution manda sem, o Chatwoot com.
assert.deepEqual(variantesTelefone("558591046892"), ["558591046892", "5585991046892"])
assert.deepEqual(variantesTelefone("5585991046892"), ["5585991046892", "558591046892"])
// Fixo (começa com 2 a 5) não ganha 9.
assert.deepEqual(variantesTelefone("558532221111"), ["558532221111"])
assert.deepEqual(variantesTelefone("abc"), [])

// Anúncio que a Evolution entrega (id do anúncio, ctwa_clid) aplicado no lead.
const anuncioEvolution = {
  meta_ad_id: "52570946535109",
  ctwa_clid: "Afg_abc",
  titulo: "Coberta em madeira sob medida",
  post_url: "https://fb.me/7cdtA4FPr",
}
assert.deepEqual(
  dadosDoAnuncioParaLead(
    { meta_ad_id: null, anuncio_titulo: null, anuncio_post_url: null, origem: "NAO_INFORMADA" },
    anuncioEvolution,
  ),
  {
    meta_ad_id: "52570946535109",
    ctwa_clid: "Afg_abc",
    anuncio_titulo: "Coberta em madeira sob medida",
    anuncio_post_url: "https://fb.me/7cdtA4FPr",
    origem: "ANUNCIO",
  },
)
// Título e link já lidos da mensagem ficam; origem informada pela IA fica.
assert.deepEqual(
  dadosDoAnuncioParaLead(
    {
      meta_ad_id: null,
      anuncio_titulo: "Coberta em madeira sob medida",
      anuncio_post_url: "https://www.instagram.com/p/DflLW8eACQm/",
      origem: "INDICACAO",
    },
    anuncioEvolution,
  ),
  { meta_ad_id: "52570946535109", ctwa_clid: "Afg_abc" },
)
// Lead que já tem anúncio não é sobrescrito (o primeiro anúncio vale).
assert.equal(
  dadosDoAnuncioParaLead(
    { meta_ad_id: "111", anuncio_titulo: null, anuncio_post_url: null, origem: "ANUNCIO" },
    anuncioEvolution,
  ),
  null,
)

// Chave do telefone: celular sempre com o 9, venha de onde vier.
assert.equal(chaveTelefone("558591046892"), "5585991046892")
assert.equal(chaveTelefone("5585991046892"), "5585991046892")
assert.equal(chaveTelefone("558591046892@s.whatsapp.net"), "5585991046892")
assert.equal(chaveTelefone("558532221111"), "558532221111")
assert.equal(chaveTelefone("abc"), null)

// Conversa do Chatwoot chegando no lead que a Evolution criou.
const leadDaEvolution = {
  nome: null,
  cliente_id: null,
  meta_ad_id: "52570946535109",
  anuncio_titulo: "Coberta em madeira sob medida",
  anuncio_post_url: "https://fb.me/7cdtA4FPr",
  origem: "ANUNCIO",
}
assert.deepEqual(
  dadosDaConversaParaLead(leadDaEvolution, {
    conversation_id: 1020,
    contact_id: 880,
    nome: "Maria",
    anuncio: extrairAnuncio(comAnuncio),
    cliente_id: 12,
  }),
  { chatwoot_conversation_id: 1020, chatwoot_contact_id: 880, nome: "Maria", cliente_id: 12 },
)
// Lead sem anúncio no texto e sem nome útil: só liga a conversa.
assert.deepEqual(
  dadosDaConversaParaLead(
    { ...leadDaEvolution, anuncio_titulo: null, anuncio_post_url: null, origem: "NAO_INFORMADA" },
    { conversation_id: 1021, nome: "😁" },
  ),
  { chatwoot_conversation_id: 1021 },
)
// Anúncio lido do texto completa o que faltava e vira origem ANUNCIO.
assert.deepEqual(
  dadosDaConversaParaLead(
    { ...leadDaEvolution, nome: "João", anuncio_titulo: null, anuncio_post_url: null, origem: "CLIENTE_ANTIGO" },
    { conversation_id: 1022, nome: "Outro", anuncio: extrairAnuncio(comAnuncio) },
  ),
  {
    chatwoot_conversation_id: 1022,
    anuncio_titulo: "Coberta em madeira sob medida",
    anuncio_post_url: "https://www.instagram.com/p/DflLnYoAal3/",
    origem: "ANUNCIO",
  },
)

console.log("leads-captura: ok")
