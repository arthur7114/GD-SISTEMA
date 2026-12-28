import assert from "node:assert/strict"
import { etapaDoFunil, ETAPAS_FUNIL, NOME_ETAPA, proximaAcao } from "../src/services/leads/funil"

const ev = (tipo: string, hora: number, orcamento_id?: number, dados?: Record<string, string>) =>
  ({ tipo, ocorrido_em: new Date(Date.UTC(2026, 10, 16, hora)), orcamento_id, dados })
const orc = ev("ORCAMENTO_CRIADO", 2, 1)
const proposta = ev("PROPOSTA_ENVIADA", 4, 1)
const resposta = ev("CLIENTE_RESPONDEU", 5)

assert.equal(etapaDoFunil("NOVO", [ev("CONVERSA_ABERTA", 1), ev("CLIENTE_RESPONDEU", 1)]), "LEAD")
assert.equal(etapaDoFunil("EM_ATENDIMENTO", [ev("IA_PAUSADA", 1)]), "EM_ATENDIMENTO")
assert.equal(etapaDoFunil("NOVO", [ev("ATENDIMENTO_INICIADO", 1)]), "EM_ATENDIMENTO")
assert.equal(etapaDoFunil("NOVO", [ev("LEMBRETE_ENVIADO", 2, undefined, { motivo: "medidas" })]), "AGUARDANDO_CLIENTE")
assert.equal(etapaDoFunil("NOVO", [ev("AGUARDANDO_CLIENTE", 2), resposta]), "EM_ATENDIMENTO")
assert.equal(etapaDoFunil("EM_ATENDIMENTO", [ev("DADOS_COLETADOS", 1), ev("IA_PAUSADA", 2)]), "AGUARDANDO_ORCAMENTO")
assert.equal(etapaDoFunil("ORCAMENTO", [orc, resposta]), "ORCAMENTO_PRONTO")
assert.equal(etapaDoFunil("ORCAMENTO", [orc, ev("CLIENTE_RESPONDEU", 3), proposta]), "PROPOSTA_ENVIADA")
assert.equal(etapaDoFunil("ORCAMENTO", [proposta, ev("CLIENTE_RESPONDEU", 4)]), "PROPOSTA_ENVIADA")
assert.equal(etapaDoFunil("ORCAMENTO", [resposta, proposta, orc]), "NEGOCIACAO")
assert.equal(etapaDoFunil("ORCAMENTO", [proposta, resposta, ev("ORCAMENTO_CRIADO", 6, 2)]), "ORCAMENTO_PRONTO")
assert.equal(etapaDoFunil("ORCAMENTO", [proposta, resposta, ev("PROPOSTA_ENVIADA", 6, 1)]), "PROPOSTA_ENVIADA")
assert.equal(etapaDoFunil("ORCAMENTO", [proposta, ev("VISITA_AGENDADA", 4), resposta]), "VISITA_TECNICA")
assert.equal(etapaDoFunil("ORCAMENTO", [ev("AGUARDANDO_FECHAMENTO", 2), resposta]), "AGUARDANDO_FECHAMENTO")
assert.equal(etapaDoFunil("PERDIDO", [proposta, ev("PERDIDO", 6)]), "PERDIDO")
assert.equal(etapaDoFunil("EM_ATENDIMENTO", [proposta, ev("PERDIDO", 6), ev("REATIVADO", 7), ev("CLIENTE_RESPONDEU", 8)]), "EM_ATENDIMENTO")
const cancelamento = [orc, ev("OBRA_FECHADA", 6, 1), ev("OBRA_CANCELADA", 8, 1)]
assert.equal(etapaDoFunil("ORCAMENTO", cancelamento), "ORCAMENTO_PRONTO")
assert.equal(etapaDoFunil("ORCAMENTO", [...cancelamento, ev("OBRA_FECHADA", 7, 2)]), "FECHADO")
assert.equal(etapaDoFunil("GANHO", []), "FECHADO")
const acao = { proximo: "Agendar visita", responsavel: "Edson" }
const manual = ev("PROXIMA_ACAO", 3, 1, acao)
assert.deepEqual(proximaAcao("ORCAMENTO", [orc, manual]), acao)
assert.equal(proximaAcao("ORCAMENTO", [orc, manual, proposta]).responsavel, "Cliente")
assert.equal(proximaAcao("ORCAMENTO", [orc, proposta, resposta]).responsavel, "Equipe")
assert.deepEqual(ETAPAS_FUNIL.map((e) => NOME_ETAPA[e]), [
  "Novo lead", "Em atendimento", "Aguardando cliente", "Aguardando orçamento", "Orçamento pronto",
  "Proposta enviada", "Negociação", "Visita técnica", "Aguardando fechamento", "Fechado", "Perdido",
])
console.log("funil: ok")
