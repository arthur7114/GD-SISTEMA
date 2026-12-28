import assert from "node:assert/strict"

import { proximoFollowup, type EventoLinha } from "../src/services/leads/followups"

const agora = new Date("2026-11-20T15:00:00Z")
const h = (horas: number) => new Date(agora.getTime() - horas * 3600e3)
const ev = (tipo: string, horasAtras: number, dados?: object): EventoLinha => ({ tipo, ocorrido_em: h(horasAtras), dados })

// Fechamento: 2 dias depois da proposta, etapa 1.
let f = proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 49)], agora)
assert.equal(f?.motivo, "fechamento")
assert.equal(f?.etapa, 1)
assert.equal(f?.espera_h, 48)
assert.equal(f?.horas_parado, 49)
// Antes de 2 dias, nada.
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 47)], agora), null)

// Etapa 2: 3 dias depois do 1º lembrete.
const l1 = ev("LEMBRETE_ENVIADO", 73, { motivo: "fechamento", etapa: 1 })
f = proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 121), l1], agora)
assert.equal(f?.etapa, 2)
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 100), ev("LEMBRETE_ENVIADO", 50, { motivo: "fechamento" })], agora), null)

// Resposta do cliente reinicia o silêncio.
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 100), ev("CLIENTE_RESPONDEU", 10)], agora), null)

// Depois de 3 lembretes, para.
const tres = [ev("PROPOSTA_ENVIADA", 600), ...[400, 300, 200].map((x, i) => ev("LEMBRETE_ENVIADO", x, { motivo: "fechamento", etapa: i + 1 }))]
assert.equal(proximoFollowup("ORCAMENTO", tres, agora), null)

// Lembrete das medidas antes da proposta não conta para o fechamento.
f = proximoFollowup("ORCAMENTO", [ev("LEMBRETE_ENVIADO", 300, { motivo: "medidas" }), ev("PROPOSTA_ENVIADA", 60)], agora)
assert.equal(f?.etapa, 1)

// Proposta com mais de 30 dias, ganho, perdido ou obra fechada: nada.
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 24 * 31)], agora), null)
assert.equal(proximoFollowup("GANHO", [ev("PROPOSTA_ENVIADA", 60)], agora), null)
assert.equal(proximoFollowup("PERDIDO", [ev("PROPOSTA_ENVIADA", 60)], agora), null)
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 60), ev("OBRA_FECHADA", 5)], agora), null)

// IA disse PULAR: para de vez. ESPERAR: segura 48 h.
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 60), ev("FOLLOWUP_PULADO", 5, { motivo: "fechamento", decisao: "pular" })], agora), null)
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 60), ev("FOLLOWUP_PULADO", 5, { motivo: "fechamento", decisao: "esperar" })], agora), null)
assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 120), ev("FOLLOWUP_PULADO", 50, { motivo: "fechamento", decisao: "esperar" })], agora)?.etapa, 1)
// PULAR de outro motivo não atrapalha.
assert.equal(proximoFollowup("ORCAMENTO", [ev("FOLLOWUP_PULADO", 100, { motivo: "equipe", decisao: "pular" }), ev("PROPOSTA_ENVIADA", 60)], agora)?.motivo, "fechamento")

// Equipe: pausa e silêncio de 1 dia.
f = proximoFollowup("EM_ATENDIMENTO", [ev("IA_PAUSADA", 30, { motivo: "equipe_assumiu" })], agora)
assert.equal(f?.motivo, "equipe")
assert.equal(f?.etapa, 1)
assert.equal(f?.total_etapas, 2)
assert.equal(proximoFollowup("EM_ATENDIMENTO", [ev("IA_PAUSADA", 20)], agora), null)
// Proposta depois da pausa vira fechamento.
assert.equal(proximoFollowup("ORCAMENTO", [ev("IA_PAUSADA", 200), ev("PROPOSTA_ENVIADA", 50)], agora)?.motivo, "fechamento")
// Vez da equipe: dados coletados e sem orçamento.
assert.equal(proximoFollowup("EM_ATENDIMENTO", [ev("DADOS_COLETADOS", 30), ev("IA_PAUSADA", 30, { motivo: "dados_coletados" })], agora), null)
// Orçamento criado não comprova envio.
f = proximoFollowup("ORCAMENTO", [ev("DADOS_COLETADOS", 80), ev("IA_PAUSADA", 80), ev("ORCAMENTO_CRIADO", 60)], agora)
assert.equal(f, null)
for (const tipo of ["RECUPERADO", "REATIVADO", "VISITA_AGENDADA", "ORCAMENTO_CRIADO", "PROPOSTA_PENDENTE"]) {
  assert.equal(proximoFollowup("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 80), ev(tipo, 60)], agora), null)
}
// Pausa com mais de 15 dias: nada. Sem proposta nem pausa: nada (é o follow-up das medidas).
assert.equal(proximoFollowup("EM_ATENDIMENTO", [ev("IA_PAUSADA", 24 * 16)], agora), null)
assert.equal(proximoFollowup("NOVO", [ev("CONVERSA_ABERTA", 100)], agora), null)

console.log("test-followups: ok")
