import assert from "node:assert/strict"

import { etapaDoFunil, ETAPAS_FUNIL, NOME_ETAPA } from "../src/services/leads/funil"

const d = (h: number) => new Date(Date.UTC(2026, 10, 16, h))
const ev = (tipo: string, h: number) => ({ tipo, ocorrido_em: d(h) })

// Sem evento: lead capturando medidas.
assert.equal(etapaDoFunil("NOVO", []), "LEAD")
assert.equal(etapaDoFunil("NOVO", [ev("CONVERSA_ABERTA", 1), ev("LEMBRETE_ENVIADO", 2)]), "LEAD")

// IA coletou os dados ou passou para a equipe.
assert.equal(etapaDoFunil("EM_ATENDIMENTO", [ev("DADOS_COLETADOS", 1)]), "AGUARDANDO_ORCAMENTO")
assert.equal(etapaDoFunil("EM_ATENDIMENTO", [ev("IA_PAUSADA", 1)]), "AGUARDANDO_ORCAMENTO")

// Orçamento criado ou proposta enviada.
assert.equal(etapaDoFunil("ORCAMENTO", [ev("DADOS_COLETADOS", 1), ev("ORCAMENTO_CRIADO", 2)]), "PROPOSTA_RECEBIDA")
assert.equal(etapaDoFunil("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 2)]), "PROPOSTA_RECEBIDA")

// Resposta antes da proposta não é negociação; depois, é.
assert.equal(etapaDoFunil("ORCAMENTO", [ev("CLIENTE_RESPONDEU", 1), ev("PROPOSTA_ENVIADA", 2)]), "PROPOSTA_RECEBIDA")
assert.equal(etapaDoFunil("ORCAMENTO", [ev("PROPOSTA_ENVIADA", 2), ev("CLIENTE_RESPONDEU", 3)]), "NEGOCIACAO")
// Conta a partir da primeira proposta.
assert.equal(
  etapaDoFunil("ORCAMENTO", [ev("ORCAMENTO_CRIADO", 2), ev("CLIENTE_RESPONDEU", 3), ev("PROPOSTA_ENVIADA", 4)]),
  "NEGOCIACAO"
)

// Perdido e fechado.
assert.equal(etapaDoFunil("PERDIDO", [ev("PROPOSTA_ENVIADA", 2), ev("PERDIDO", 3)]), "PERDIDO")
assert.equal(etapaDoFunil("GANHO", []), "FECHADO")
assert.equal(etapaDoFunil("ORCAMENTO", [ev("OBRA_FECHADA", 5)]), "FECHADO")
// Fechou depois de perdido: fechado ganha.
assert.equal(etapaDoFunil("PERDIDO", [ev("OBRA_FECHADA", 5)]), "FECHADO")

// Toda etapa tem coluna, na ordem do funil.
assert.deepEqual(ETAPAS_FUNIL.map((e) => NOME_ETAPA[e]), [
  "Lead / medidas",
  "Aguardando orçamento",
  "Proposta recebida",
  "Negociação",
  "Fechado",
  "Perdido",
])

console.log("funil: ok")
