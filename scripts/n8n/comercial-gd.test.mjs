import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eventoProposta, permitido } from './comercial-gd.mjs'

test('Só o PDF público recente da equipe dispara confirmação, sem duplicar por execução', () => {
  const m = { id: 10, conversation_id: 2, inbox_id: 11, message_type: 1, private: false,
    sender_type: 'User', status: 'sent', created_at: 2000, attachments: [{ extension: 'pdf' }] }
  const b = { id: 2, inbox_id: 11, account: { id: 1 }, messages: [m] }
  const e = eventoProposta(b, 2100, 7)
  assert.equal(e.tipo, 'PROPOSTA_ENVIADA')
  assert.equal(e.chave_externa, eventoProposta(b, 2100, 8).chave_externa)
  for (const delta of [{ private: true }, { status: 'failed' }, { inbox_id: 12 }, { message_type: 0 },
    { conversation_id: 1 }, { attachments: [] }, { created_at: 1000 }]) {
    assert.equal(eventoProposta({ ...b, messages: [{ ...m, ...delta }] }, 2100, 9).tipo, 'PROPOSTA_PENDENTE')
  }
  assert.throws(() => eventoProposta({ ...b, inbox_id: 12 }, 2100, 10))
})

test('Releitura deve manter conversa, lead, motivo e etapa', () => {
  const c = { lead_id: 4, conv: 11, motivo: 'equipe', etapa: 2 }
  const g = { ...c, conversa: 11, permitido: true }
  assert(permitido(c, g, false))
  assert(permitido(c, { conversa: 11, permitido: true }, true))
  for (const delta of [{ permitido: false }, { etapa: 1 }, { motivo: 'fechamento' }, { conversa: 10 }, { lead_id: 12 }]) {
    assert(!permitido(c, { ...g, ...delta }, false))
  }
  assert(!permitido(c, undefined, true))
})
