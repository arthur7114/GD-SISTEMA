import test from 'node:test'
import assert from 'node:assert/strict'
import { negociacao, limpaResposta, turnoAtual } from './noite-3078.mjs'

test('negociação e visita anterior não reiniciam a abertura',()=>{
  for(const t of ['Se vc fechar nos 3900 eu faço','Se você fizer por R$ 3.900', 'Quem veio aqui hoje?',
    'Já recebi a proposta da GD','Vocês vieram medir ontem']) assert.equal(negociacao(t),true,t)
})
test('simulação sozinha, pedido de visita e orçamento novo seguem para a coleta',()=>{
  for(const t of ['Vi a faixa de R$ 9.900 a R$ 12.400.\nPedido AB12','Quero fechar uma parte da garagem',
    'Quanto custa a visita?', 'Tenho 4500. Quanto fica?', 'Quero que vocês venham aqui']) assert.equal(negociacao(t),false,t)
})
test('adia sem insistir em mídia, respeita pergunta e medida novas',()=>{
  for(const t of ['Amanhã faço isso','Já já chego em casa e passo','Quando chegar eu mando','mais tarde envio']){
    assert.deepEqual(limpaResposta(['Fechado, quando chegar manda medidas e foto','Fico no aguardo'],t),['Fechado, fico no aguardo 👍'])
  }
  for(const t of ['Amanhã mando, pode ser vídeo?','Já já passo a foto, são 3x4'])assert.deepEqual(limpaResposta(['Fico no aguardo','outra'],t),['Fico no aguardo','outra'])
  assert.deepEqual(limpaResposta([], 'Amanhã faço isso'),[])
})
test('nova mensagem cancela o restante do lote anterior',()=>{
  assert(!turnoAtual('133',132))
  assert(turnoAtual('132',132))
  assert(turnoAtual(null,132))
})

test('não repete a ficha quando o cliente adia, sem descartar dúvidas sobre a obra',()=>{
  assert.deepEqual(limpaResposta(['Fechado, fico no aguardo','[GD_FICHA:FOTO,LARGURA]'],'Precisei sair, já já chego e passo'),['Fechado, fico no aguardo 👍'])
  assert.deepEqual(limpaResposta(['Obrigada, vamos conferir'], 'Posso mandar uma foto?'),['Obrigado, vamos conferir'])
})
