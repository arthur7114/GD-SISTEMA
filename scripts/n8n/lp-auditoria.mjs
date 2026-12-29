import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

function node(w, name) {
  const n = w.nodes.find(n => n.name === name)
  assert(n, name)
  return n
}
function change(n, key, from, to) {
  const s = n.parameters[key]
  assert(s.includes(from), n.name + ' mudou')
  n.parameters[key] = s.replace(from, () => to)
}
function add(w, model, name, dx, dy, parameters) {
  assert(!w.nodes.some(n => n.name === name))
  const n = structuredClone(node(w, model))
  Object.assign(n, { id: randomUUID(), name, position: [n.position[0]+dx,n.position[1]+dy] })
  if (parameters) n.parameters = parameters
  w.nodes.push(n)
  return n
}
const edge = node => ({ node, type: 'main', index: 0 })
function link(w, from, ...tos) {
  w.connections[from] = { main: tos.map(to => to ? [edge(to)] : []) }
}

export const regraLP = `## SIMULAÇÃO DA PÁGINA DE ORÇAMENTO

A mensagem pronta do site contém descrição da obra, medidas, cidade, prazo, às vezes "Vi a faixa de R$ ...", e uma linha "Pedido XXXX". A faixa é uma estimativa automática da página. O código, as medidas preenchidas, a faixa, a pesquisa de preço e a palavra pedido, por si sós, NUNCA significam conversa anterior, visita, proposta ou orçamento enviado pela equipe. Nunca acione devolverParaEquipe só por esses sinais.

Se for o primeiro contato nessa situação, acolha pelo nome informado e confirme brevemente o serviço e as medidas recebidas. Pule a lista de serviços e [GD_SERVICOS]. Peça somente o que falta. Se faltarem foto, bairro e nota fiscal, use exatamente este formato, adaptando nome, serviço e medidas.

Oi, Ana! Recebi sua simulação da garagem de 5 m por 4 m 👍 ---MSG--- [GD_FICHA:FOTO,BAIRRO,NF]

Não repita a ficha se ela já foi enviada. Não confirme preço nem apresente a simulação como proposta. Não recupere dados pessoais a partir de um código. Use os dados da mensagem. Um pedido de parada, de atendimento humano ou referência explícita a uma proposta real, visita ou conversa anterior com a equipe continua tendo prioridade, mesmo junto da mensagem do site.`

export function atendimento(w) {
  const agent = node(w,'Pré-vendedor GD')
  const p = agent.parameters.options
  const anchor = '## ANTES DE TUDO: QUEM JÁ FALOU COM A GENTE'
  assert(p.systemMessage.includes(anchor) && !p.systemMessage.includes(regraLP))
  p.systemMessage = p.systemMessage.replace(anchor, regraLP+'\n\n'+anchor)
    .replace('já recebeu orçamento ou valor','já recebeu orçamento ou valor da equipe (exclua a estimativa automática do site)')
  const tool = node(w,'devolverParaEquipe')
  tool.parameters.toolDescription += ' O código Pedido XXXX e a faixa simulada no site não indicam atendimento anterior. Nunca transfira apenas pela mensagem pronta do site.'
  assert.deepEqual(w.connections['Limpa lead pendente'].main, [[edge('É orçamento por WhatsApp?')]])
  assert.deepEqual(w.connections['É orçamento por WhatsApp?'].main.flat(),[edge('Move pro Kanban')])
  delete w.connections['Limpa lead pendente']
  delete w.connections['É orçamento por WhatsApp?']
  w.nodes = w.nodes.filter(n => !['É orçamento por WhatsApp?', 'Move pro Kanban'].includes(n.name))
  // A leitura de etiqueta é idempotente. Nunca repetir o envio.
  for (const name of ['Obtém etiqueta','Obtém etiqueta1','HTTP Request11']) {
    const n = node(w,name)
    assert.equal(n.parameters.method ?? 'GET','GET')
    Object.assign(n,{retryOnFail:true,maxTries:3,waitBetweenTries:3000})
  }
}

// A reserva expira. Depois de começar o contato, uma execução interrompida
// precisa de conferência humana, nunca de uma segunda abertura automática.
export function primeira(w) {
  const prox = node(w,'Próximo pedido')
  const decide = node(w,'Decide')
  node(w,'Pedidos sem conversa').parameters.url += '&reativacoes=1'
  change(prox,'jsCode','event_id: d.event_id,',`event_id: d.event_id, convGD: p.conversa_anterior || null, codigo: /^[A-Z0-9]{4}$/.test(d.codigo) ? d.codigo : '',`)
  change(prox,'jsCode', "&& !Object.hasOwn(tratados,", "&& !Object.hasOwn(tratados, 'gd_lp_msg_reserva_' + f.pedido.event_id) && !Object.hasOwn(tratados,")
  change(prox,'jsCode','convGD: p.conversa_anterior', "iniciou: tratados['gd_lp_msg_inicio_'+d.event_id], convGD: p.conversa_anterior")
  change(decide,'jsCode',"const r = zap.find",`if (pedido.iniciou) return equipe('Revisar envio interrompido. Conferir WhatsApp antes de responder.', {id: Number(pedido.iniciou)})
  if (pedido.convGD) return equipe('Pedido de quem já tem conversa. Revisar histórico antes de responder.', {id: Number(pedido.convGD)})
  const r = zap.find`)
  // Não tratar uma conversa diferente daquela vinculada ao pedido.
  change(decide,'jsCode','const PARA =',`if (pedido.convGD && !doNumero.some(c => c.id === pedido.convGD)) return equipe('Conferir vínculo e histórico antes de responder.', {id: pedido.convGD})
  const PARA =`)
  const reserve = node(w,'Marca como tratado')
  const key = reserve.parameters.key
  reserve.parameters.key = key.replace('gd_lp_msg_', 'gd_lp_msg_reserva_')
  reserve.parameters.ttl = 480
  const set = (name,key,value,x,y) => add(w,'Marca como tratado',name,x,y,
    {operation:'set',key,value,expire:true,ttl:604800,keyType:'string'})
  set('Conclui tratamento da página',key,'1',2650,450)
  set('Registra início sem repetir áudio', key.replace('gd_lp_msg_', 'gd_lp_msg_inicio_'),
    "={{ String($('Abre a conversa').first().json.id) }}",1350,-220)
  link(w,'Abre a conversa','Registra início sem repetir áudio')
  link(w,'Registra início sem repetir áudio','Áudio do Edson')
  link(w,'Evento: primeira mensagem','Conclui tratamento da página')
  link(w,'Liga à conversa que já existia','Conclui tratamento da página')
  link(w,'Tem conversa?','Liga à conversa que já existia','Conclui tratamento da página')
  node(w,'Tem conversa?').parameters.conditions.conditions[0].leftValue =
    "={{ !!$('Decide').first().json.conv && !$('Próximo pedido').first().json.convGD && !$('Próximo pedido').first().json.iniciou }}"
  const table = node(w,'Põe no resumo da equipe').parameters
  table.columns.value.razao = "={{ 'Pedido ' + $('Próximo pedido').first().json.codigo + ' · ' + $('Decide').first().json.razao }}"
  table.operation='upsert'
  table.matchType='allConditions'
  table.filters={conditions:['conv','motivo','razao'].map(keyName=>({keyName,condition:'eq',keyValue:table.columns.value[keyName]}))}
  const check=node(w,'Ainda espera?').parameters.conditions.conditions[0]
  check.leftValue=check.leftValue.replace('f.pedido?.event_id ===','!f.conversa_anterior && f.pedido?.event_id ===')
  // Só concluir com o evento registrado. A falha na inclusão no follow-up precisa aparecer.
  delete node(w,'Entra no follow-up').onError
}

export function montarResumo(linhas, recentes, atuais, lotes, atrasados, situacao, ensaio, agora) {
  const limite=10
  const excluir=new Set()
  const blocos=[]
  const numeros=new Set()
  const normaliza=t=>String(t||'').replace(/\D/g,'').slice(-8)
  const quem=c=>[c.nome, c.telefone].filter(Boolean).join(' · ')
  const link=c=>Number(c.conv)>0?'\n  https://zap.grandesignce.com.br/app/accounts/1/conversations/'+Number(c.conv):''
  function bloco(titulo,lista,formata) {
    const mostrar=lista.slice(0,limite)
    if(mostrar.length) blocos.push('*'+titulo+'* ('+lista.length+')\n'+mostrar.map(c=>'• '+formata(c)).join('\n')+
      (lista.length>limite?'\n+ '+(lista.length-limite)+' para a próxima rodada':''))
    return mostrar
  }
  const pagina=[], conferir=[], equipe=[], fechamento=[]
  const pendentes=linhas.filter(c=>c.motivo==='pagina' && Number(c.conv)<0)
  for(const c of pendentes) pagina.push(c)
  for(const [i,c] of recentes.entries()) {
    const estado=situacao(c,atuais[i]?.json,lotes[i]?.json)
    if(estado==='retirar') {excluir.add(c.id);continue}
    if(estado==='conferir') {conferir.push(c);continue}
    if(c.motivo==='pagina') pagina.push(c)
    else if(c.motivo==='fechamento') fechamento.push(c)
    else equipe.push(c)
  }
  const razao=c=>quem(c)+(c.razao?'\n  '+c.razao:'')+link(c)
  for(const c of bloco('🏠 Novos pedidos pelo site · revisar antes de responder',pagina,razao)) excluir.add(c.id)
  bloco('⚠️ Conferir no Chatwoot · leitura indisponível',conferir,razao)
  const orcados=bloco('⏰ Aguardando orçamento',atrasados,c=>quem(c)+' · '+Number(c.horas_esperando)+' h')
  for(const c of orcados) numeros.add(normaliza(c.telefone))
  for(const [titulo,lista] of [['🔥 Com proposta, esperando a GD',fechamento],['💬 Dúvida antes da medida',equipe]]) {
    const ordenada=lista.sort((a,b)=>b.horas_parado-a.horas_parado).filter(c=>!numeros.has(normaliza(c.telefone)))
    for(const c of bloco(titulo,ordenada,razao)) {
      excluir.add(c.id)
      numeros.add(normaliza(c.telefone))
    }
  }
  if(!blocos.length && !ensaio) return []
  const hora=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Fortaleza',hour:'2-digit',minute:'2-digit'}).format(agora)
  const texto=(ensaio?'🧪 Ensaio\n':'')+'📋 GD · resumo '+hora.replace(':','h')+'\n\n'+(blocos.join('\n\n')||'Nada pendente.')
  const eventos=ensaio?[]:orcados.map(c=>({
    lead_id:c.lead_id,tipo:'AVISO_EQUIPE',origem:'aviso',
    chave_externa:'aviso:orcamento:'+c.lead_id+':'+agora.toISOString().slice(0,13),
    dados:{motivo:'orcamento_atrasado',horas_esperando:c.horas_esperando,via:'resumo'}
  }))
  return [{json:{texto,ensaio,eventos,ids:ensaio?[]:[...excluir]}}]
}

export function resumoEquipe(w) {
  const montar=node(w,'Monta o resumo')
  const fila=node(w,'Pendências recentes do resumo')
  // Um pedido da página não pode ser sobrescrito por um follow-up da mesma pessoa.
  change(fila,'jsCode','if (!(idade < 3 * 86400000)',"if (!(linha.motivo === 'pagina' || idade < 3 * 86400000)")
  change(fila,'jsCode','if (Number(linha.id)',"if (linha.motivo === 'pagina') { ultimas.set('p'+linha.id,linha); continue }\n    if (Number(linha.id)")
  const s=montar.parameters.jsCode
  const start=s.indexOf('function situacaoResumo')
  const end=s.indexOf('const porConv =')
  assert(start>0 && end>start)
  montar.parameters.jsCode=`const ENSAIO = ['manual','test'].includes($execution.mode);
const atrasados = ($('Aguardando orçamento no GD').first().json.itens || []).slice().sort((a,b)=>b.horas_esperando-a.horas_esperando);
`+s.slice(start,end).replace(/const maxId = .*?;\n/,'')
    .replace("if (['resolved'", "if (linha.motivo !== 'pagina' && ['resolved'")
    .replace("return legivel ?", "return legivel || linha.motivo === 'pagina' ?")+
    montarResumo.toString()+'\nreturn montarResumo(linhas,recentes,atuais,lotes,atrasados,situacaoResumo,ENSAIO,new Date())'
  for(const name of ['Relê conversa do resumo','Relê mensagens do resumo']) {
    node(w,name).parameters.options.batching.batch.batchSize=1
  }
  // Executar os dois destinos em sequência e exigir o recibo de cada um.
  link(w,'Monta o resumo','Não é ensaio?')
  link(w,'Não é ensaio?','Avisa o Arthur')
  link(w,'Avisa o Arthur','Manda pro 3078')
  link(w,'Manda pro 3078','Resumo saiu?')
  const ack=node(w,'Resumo saiu?').parameters.conditions.conditions[0]
  ack.leftValue="={{ !!($json.data?.key?.id || $json.key?.id) && !!($('Avisa o Arthur').first().json.data?.key?.id || $('Avisa o Arthur').first().json.key?.id) }}"
  ack.operator={type:'boolean', operation:'true',singleValue:true}
  const code=(name,jsCode,y)=>add(w,'Monta o resumo',name,1150,y,{jsCode})
  code('Itens mostrados no resumo',"return $('Monta o resumo').first().json.ids.map(id=>({json:{id}}))",-100)
  code('Avisos de orçamento exibidos',"const eventos=$('Monta o resumo').first().json.eventos; return eventos.length?[{json:{eventos}}]:[]",100)
  code('Entrega parcial do resumo',"throw Error('Resumo sem confirmação dos dois destinos. Pendências preservadas.')",300)
  w.connections['Resumo saiu?']={main:[[edge('Itens mostrados no resumo'),edge('Avisos de orçamento exibidos')],[edge('Entrega parcial do resumo')]]}
  link(w,'Itens mostrados no resumo','Limpa a lista')
  link(w,'Avisos de orçamento exibidos','Evento: aviso no resumo')
  node(w,'Limpa a lista').parameters.filters.conditions=[{keyName:'id',condition:'eq',keyValue:'={{ $json.id }}'}]
  delete node(w,'Evento: aviso no resumo').onError
}

export function leituras(w, nome, cron) {
  const n=node(w,nome)
  assert.equal(n.parameters.method ?? 'GET','GET')
  Object.assign(n,{retryOnFail:true,maxTries:3,waitBetweenTries:4500})
  n.parameters.options ??= {}
  n.parameters.options.batching={batch:{batchSize:1,batchInterval:900}}
  if(cron) {
    const trigger=w.nodes.find(n=>n.type.endsWith('.scheduleTrigger'))
    trigger.parameters.rule.interval=[{field:'cronExpression',expression:cron}]
  }
}

export const ajustes={
  ia:atendimento,lp:primeira,sum:resumoEquipe,
  cap:w=>leituras(w,'Caixa comercial','21 */3 * * * *'),
  ig:w=>leituras(w,'Conversas da caixa 12','4,19,34,49 * * * *'),
  im:w=>leituras(w,'Conversas com cadastrado','11,26,41,56 * * * *'),
  fu:w=>leituras(w,'Conversas abertas da caixa 12','2,32 8-17 * * 1-6'),
  av:w=>leituras(w,'Conversas')
}

// Mesmo event_id do pixel. Não retroagir ao lançamento nem importar formulários
// sem sinal do navegador. A confirmação só vale para o lote inteiro.
export function loteMeta(eventos, estado, inicio, agora) {
  if(!Array.isArray(eventos)) throw Error('Fila de conversões indisponível')
  const enviados = estado.enviados ??= {}
  for(const [id,ts] of Object.entries(enviados)) if(ts < agora-172800) delete enviados[id]
  const lote = eventos.filter(e=>e.event_time>=inicio && e.event_time<=agora &&
    e.event_name==='Lead' && /^gd-[\w-]{5,77}$/.test(e.event_id) && !Object.hasOwn(enviados,e.event_id))
    .reverse().slice(0,25)
  return lote.length ? [{json:{data:lote}}] : []
}
export function confirmarMeta(resposta,lote,estado) {
  if (resposta.error || !lote.length || resposta.events_received!==lote.length) throw Error('Meta não confirmou todas as conversões')
  for(const e of lote) estado.enviados[e.event_id]=e.event_time
  return [{json:{confirmados:lote.length}}]
}

export function fluxoMeta(pagina,gasto,inicio) {
  const w={name:'[GD] LP: confirma leads na Meta',nodes:[],connections:{},
    settings:{executionOrder:'v1',timezone:'America/Fortaleza',errorWorkflow:pagina.settings.errorWorkflow,
      saveDataSuccessExecution:'none',saveDataErrorExecution:'none'}}
  const criar=(base,name,parameters)=>{
    const n={id:randomUUID(),name,position:[250*w.nodes.length,0],type:base.type,typeVersion:base.typeVersion,parameters}
    if(base.credentials) n.credentials=base.credentials
    if(w.nodes.length) link(w,w.nodes.at(-1).name,name)
    w.nodes.push(n)
  }
  const gd=node(pagina,'Pedidos sem conversa')
  const fb=node(gasto,'Lê o gasto no Meta')
  const code=node(pagina,'Decide')
  criar(pagina.nodes.find(n=>n.type.endsWith('scheduleTrigger')),'A cada cinco minutos',{rule:{interval:[{field:'cronExpression',expression:'43 */5 * * * *'}]}})
  criar(gd,'Conversões do GD',{...gd.parameters,url:gd.parameters.url.split('?')[0]+'?conversoes=1'})
  criar(code,'Lote novo',{jsCode:loteMeta.toString()+"\nif (!['trigger','production'].includes($execution.mode)) return []; return loteMeta($input.first().json.conversoes,$getWorkflowStaticData('global'),"+inicio+",Math.floor(Date.now()/1000))"})
  criar(fb,'Confirma Lead',{...fb.parameters,method:'POST',url:'https://graph.facebook.com/v27.0/2250753118862120/events',
    sendBody:true,specifyBody:'json',jsonBody:'={{ JSON.stringify({data:$json.data}) }}'})
  criar(code,'Confere recibo',{jsCode:confirmarMeta.toString()+"\nreturn confirmarMeta($input.first().json,$('Lote novo').first().json.data,$getWorkflowStaticData('global'))"})
  return w
}
