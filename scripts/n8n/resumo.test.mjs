import test from 'node:test'
import assert from 'node:assert/strict'
import { filaResumo, situacaoResumo } from './resumo.mjs'

const linha = { id: 1, conv: 2, motivo: 'equipe', createdAt: '2026-12-28T14:30:00.000Z' }
const inicio = Date.parse(linha.createdAt)
const conversa = { id: 2, status: 'open', labels: ['lead'] }
const mensagem = { message_type: 1, created_at: inicio / 1000 + 60, conversation_id: 2 }
const checar = (...payload) => situacaoResumo(linha, conversa, { payload })

test('apenas última pendência recente de cada conversa', () => {
  const nova = { ...linha, id: 2 }
  assert.deepEqual(filaResumo([nova, linha, {}, { ...linha, conv: -1 }], inicio), [nova])
  assert.deepEqual(filaResumo([linha], inicio + 3 * 86400000), [])
})

test('proposta ou follow-up após a análise invalidam a cobrança antiga', () => {
  assert.equal(checar(mensagem), 'retirar')
  assert.equal(checar({ ...mensagem, message_type: 'outgoing', attachments: [{ extension: 'pdf' }] }), 'retirar')
  assert.equal(situacaoResumo(linha, { ...conversa, labels: ['proposta'] }, {}), 'retirar')
})

test('nota interna, falha ou evento de sistema não contam como resposta', () => {
  const entrada = { ...mensagem, message_type: 0 }
  assert.equal(checar(entrada, { ...mensagem, private: true }, { ...mensagem, status: 'failed' },
    { ...mensagem, message_type: 2 }), 'manter')
  assert.equal(checar({ ...mensagem, created_at: inicio / 1000 - 1 }), 'manter')
})

test('falha de leitura pede conferência e não repete justificativa antiga', () => {
  assert.equal(checar(), 'conferir')
  assert.equal(checar({ ...mensagem, conversation_id: 12 }), 'conferir')
  assert.equal(situacaoResumo(linha, conversa, { error: true }), 'conferir')
  assert.equal(situacaoResumo(linha, { id: 3 }, {}), 'conferir')
})

test('retira conversas encerradas, adiadas ou bloqueadas', () => {
  for (const extra of [{ status: 'resolved' }, { status: 'snoozed' }, { labels: ['nao_contatar'] }]) {
    assert.equal(situacaoResumo(linha, { ...conversa, ...extra }, {}), 'retirar')
  }
})
