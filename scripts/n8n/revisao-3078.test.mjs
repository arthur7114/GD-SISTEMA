import test from 'node:test'
import assert from 'node:assert/strict'
import { triagem } from './revisao-3078.mjs'
const body = { id: 90, event: 'message_created', message_type: 'incoming', conversation: { id: 7, inbox_id: 11, labels: ['lead'] } }
const via = (dados = {}, c = {}) => triagem({...body,...dados,conversation:{...body.conversation,...c}})
test('grupos e atualizações não geram leads',()=>{
  assert.equal(via({sender:{identifier:'123@g.us'}}),'ignorar')
  assert.equal(via({}, {meta:{sender:{identifier:'123@g.us'}}}),'ignorar')
  assert.equal(via({event:'message_updated'}),'ignorar')
  assert.equal(via({private:true}),'ignorar')
  assert.equal(via({}, {inbox_id:12}),'ignorar')
})
test('identifica operação sem confundir comprador com fornecedor',()=>{
  for(const etiqueta of ['fornecedor','parceiro','interno','operacional']) assert.equal(via({}, {labels:[etiqueta]}),'equipe')
  assert.equal(via({content:'Segue Contratos ativos , assim que forem liberados nos avisar para coletar.'}),'equipe')
  assert.equal(via({}, {id:2040}),'equipe')
  assert.equal(via({content:'Vocês têm fornecedor de telha? Preciso de uma cobertura com nota fiscal'}),'atender')
  assert.equal(via({message_type:'outgoing'}),'atender')
})
test('falha só da mensagem pública de saída correspondente',()=>{
  const evento={event:'message_updated', message_type:'outgoing'}
  const erro={messages:[{id:90,status:'failed'}]}
  assert.equal(via(evento,erro),'falha')
  assert.equal(via({...evento,private:true},erro),'ignorar')
  assert.equal(via({...evento,id:89},erro),'ignorar')
  assert.equal(via({...evento,status:'failed'}),'falha')
  assert.equal(via({...evento,message_type:'incoming'},erro),'ignorar')
})
