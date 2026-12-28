import test from 'node:test'
import assert from 'node:assert/strict'
import { conversasRecentes, pacoteDeMensagens, prepararEspelho } from './espelho-3078.mjs'

const contato = { id: 33, phone_number: '+5500000000000' }
const c = { account_id: 1, inbox_id: 11, id: 99, meta: { sender: contato }, created_at: 100, last_activity_at: 200 }
test('exclui outras caixas, parceiros, grupos e duplicatas', () => {
  const payload = [c, c, { ...c, id: 3, inbox_id: 12 }, { ...c, id: 4, labels: ['fornecedor'] },
    { ...c, id: 5, meta: { sender: { ...contato, identifier: 'grupo@g.us' } } }]
  const itens = [{ json: { data: { payload } } }]
  assert.equal(conversasRecentes(itens, 300).length, 1)
  assert.equal(conversasRecentes(itens, 950).length, 0)
})
test('mensagens privadas, de saída, antigas ou de outro contato não entram', () => {
  const m = { message_type: 0, inbox_id: 11, sender: { id: 33, type: 'contact' }, id: 9, created_at: 240, conversation_id: 99 }
  const payload = [m, { ...m, id: 2, private: true }, { ...m, id: 3, message_type: 1 }, { ...m, id: 4, conversation_id: 32 }]
  const input = { contact_id: 33, conversation_id: 99 }
  assert.deepEqual(pacoteDeMensagens(input, { payload }, 300).mensagens.map(m => m.id), [9])
  assert.equal(pacoteDeMensagens(input, { payload }, 2000), null)
})
test('o fluxo só escreve no GD e contém código compilável', () => {
  const fluxo = prepararEspelho({ gd: { httpHeaderAuth: { id: 'gd' } }, cw: { chatwootApi: { id: 'cw' } }, alerta: 'alerta' })
  const escrita = fluxo.nodes.filter(n => n.parameters.method === 'POST')
  assert.equal(escrita.length, 1)
  assert.equal(new URL(escrita[0].parameters.url).hostname, 'app.grandesignce.com.br')
  for (const n of fluxo.nodes.filter(n => n.parameters.jsCode)) assert.doesNotThrow(() => new Function(n.parameters.jsCode))
})
