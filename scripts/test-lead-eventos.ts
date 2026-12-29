import assert from "node:assert/strict"

import { entradaIdempotente, chaveDoGd, loteSchema, proximoStatus, TIPOS_EVENTO } from "../src/services/leads/lead-eventos"

// Status só avança.
assert.equal(proximoStatus("NOVO", "DADOS_COLETADOS"), "EM_ATENDIMENTO")
assert.equal(proximoStatus("NOVO", "ORCAMENTO_CRIADO"), "ORCAMENTO")
assert.equal(proximoStatus("ORCAMENTO", "IA_PAUSADA"), null)
assert.equal(proximoStatus("ORCAMENTO", "LEMBRETE_ENVIADO"), null)
assert.equal(proximoStatus("EM_ATENDIMENTO", "EM_ATENDIMENTO" as never), null)
assert.equal(proximoStatus("ORCAMENTO", "OBRA_FECHADA"), "GANHO")
assert.equal(proximoStatus("ORCAMENTO", "PERDIDO"), "PERDIDO")
// GANHO é final.
assert.equal(proximoStatus("GANHO", "PERDIDO"), null)
assert.equal(proximoStatus("GANHO", "ORCAMENTO_CRIADO"), null)
// PERDIDO só sai com avanço real.
assert.equal(proximoStatus("PERDIDO", "LEMBRETE_ENVIADO"), null)
assert.equal(proximoStatus("PERDIDO", "DADOS_COLETADOS"), null)
assert.equal(proximoStatus("PERDIDO", "ORCAMENTO_CRIADO"), "ORCAMENTO")
assert.equal(proximoStatus("PERDIDO", "OBRA_FECHADA"), "GANHO")
// Eventos sem status não mexem.
for (const t of ["CONVERSA_ABERTA", "ANUNCIO_CLICADO", "CLIENTE_RESPONDEU", "AVISO_EQUIPE", "AVALIACAO_IA"] as const) {
  assert.equal(proximoStatus("NOVO", t), null, t)
}
assert.ok(TIPOS_EVENTO.includes("LEMBRETE_ENVIADO"))

// Payload do n8n.
const um = loteSchema.safeParse({
  conversation_id: "1027",
  tipo: "LEMBRETE_ENVIADO",
  origem: "followup",
  ocorrido_em: "2026-11-13T15:00:00-03:00",
  chave_externa: "followup:1027:medidas:1",
  dados: { motivo: "medidas", etapa: 1 },
})
assert.ok(um.success)
assert.equal(um.data.length, 1)
assert.equal(um.data[0].conversation_id, 1027)
assert.equal(um.data[0].ocorrido_em?.toISOString(), "2026-11-13T18:00:00.000Z")

const lote = loteSchema.safeParse([
  { lead_id: 1, tipo: "DADOS_COLETADOS", origem: "ia" },
  { lead_id: 1, tipo: "IA_PAUSADA", origem: "ia" },
])
assert.ok(lote.success)
assert.equal(lote.data.length, 2)

// Recusas: sem lead, tipo desconhecido, origem desconhecida, tipo que só o GD grava, lote vazio ou grande.
assert.equal(loteSchema.safeParse({ tipo: "DADOS_COLETADOS", origem: "ia" }).success, false)
assert.equal(loteSchema.safeParse({ lead_id: 1, tipo: "QUALQUER", origem: "ia" }).success, false)
assert.equal(loteSchema.safeParse({ lead_id: 1, tipo: "DADOS_COLETADOS", origem: "planilha" }).success, false)
assert.equal(loteSchema.safeParse({ lead_id: 1, tipo: "ORCAMENTO_CRIADO", origem: "ia" }).success, false)
assert.equal(loteSchema.safeParse({ lead_id: 1, tipo: "OBRA_FECHADA", origem: "ia" }).success, false)
assert.equal(loteSchema.safeParse([]).success, false)
assert.equal(
  loteSchema.safeParse(Array.from({ length: 51 }, () => ({ lead_id: 1, tipo: "AVISO_EQUIPE", origem: "aviso" }))).success,
  false
)
assert.equal(
  loteSchema.safeParse({ lead_id: 1, tipo: "AVALIACAO_IA", origem: "avaliacao", dados: { t: "x".repeat(20001) } }).success,
  false
)

// Chaves do GD estáveis.
assert.equal(chaveDoGd.orcamentoCriado(42), "gd:orcamento:42:criado")
assert.equal(chaveDoGd.obraFechada(7), "gd:obra:7:fechada")

console.log("test-lead-eventos: ok")

const entrada = { conversation_id: 42, tipo: "CLIENTE_RESPONDEU", origem: "ia", chave_externa: "ia:msg:123" } as const
assert.equal(entradaIdempotente(entrada), true)
assert.equal(entradaIdempotente({ ...entrada, tipo: "CONVERSA_ABERTA", chave_externa: "ia:42:aberta" }), true)
for (const extra of [{ tipo: "DADOS_COLETADOS" }, { chave_externa: "ia:msg:" }, { tipo: "CONVERSA_ABERTA" },
  { lead_id: 2 }, { orcamento_id: 3 }, { origem: "gd" }, { chave_externa: undefined }] as const) {
  assert.equal(entradaIdempotente({ ...entrada, ...extra }), false)
}
