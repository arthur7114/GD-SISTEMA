import test from 'node:test'
import assert from 'node:assert/strict'
import { montarResumo, regraLP } from './lp-auditoria.mjs'
import { situacaoResumo } from './resumo.mjs'

const agora=new Date('2026-12-29T14:52:00Z')
const pagina={id:10,conv:77,motivo:'pagina',nome:'Teste',razao:'Pedido AB4X · 3 por 6 m',createdAt:'2026-12-28T21:54:00Z'}
const resumo=(linhas,atrasados=[],ensaio=false,atual={id:77,labels:['ia_offline']},mensagens=[{message_type:0,created_at:1}])=>
  montarResumo(linhas,linhas.filter(c=>c.conv>0),[{json:atual}],[{json:{payload:mensagens}}],atrasados,situacaoResumo,ensaio,agora)[0]?.json

test('pedido em conversa pausada tem bloco próprio, medidas e link',()=>{
  const r=resumo([pagina])
  assert.match(r.texto,/Novos pedidos pelo site/)
  assert.match(r.texto,/3 por 6 m/)
  assert.match(r.texto,/conversations\/77/)
  assert.doesNotMatch(r.texto,/Dúvida/)
  assert.deepEqual(r.ids,[10])
})
test('leitura indisponível preserva a linha',()=>{
  assert.deepEqual(resumo([pagina],[],false,{error:true}).ids,[])
})
test('só dez orçamentos recebem aviso e o 11º pedido fica para depois',()=>{
  const fila=Array.from({length:11},(_,i)=>({...pagina,id:i+1,conv:-i-1,lead_id:i+1,horas_esperando:3}))
  const r=resumo(fila,fila)
  assert.equal(r.ids.length,10)
  assert.equal(r.eventos.length,10)
  assert.ok(!r.ids.includes(11))
  assert.ok(!r.eventos.some(e=>e.lead_id===11))
  assert.doesNotMatch(r.texto,/conversations\/-/)
})
test('ensaio nunca registra ou remove',()=>{
  const r=resumo([pagina],[{lead_id:1}],true)
  assert.deepEqual([r.ids,r.eventos],[[],[]])
})
test('simulação por si só não indica transferência',()=>{
  assert.match(regraLP,/GD_FICHA:FOTO,BAIRRO,NF/)
  assert.match(regraLP,/proposta real/)
})

import { loteMeta, confirmarMeta } from './lp-auditoria.mjs'
test('Meta recebe só pedidos novos, falha permite nova tentativa e confirmação impede repetição',()=>{
  const evento={event_time:102,event_id:'gd-simulacao-1',event_name:'Lead'}
  const estado={}
  const lote=loteMeta([{...evento,event_time:99,event_id:'gd-anterior'},evento],estado,100,103)[0].json.data
  assert.deepEqual(lote,[evento])
  assert.throws(()=>confirmarMeta({events_received:0},lote,estado))
  assert.equal(loteMeta([evento],estado,100,104).length,1)
  confirmarMeta({events_received:1},lote,estado)
  assert.deepEqual(loteMeta([evento],estado,100,105),[])
  assert.throws(()=>loteMeta(undefined,estado,100,105))
})
