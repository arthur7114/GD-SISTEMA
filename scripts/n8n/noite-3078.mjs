import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Detectar apenas sinais explícitos. Um número, uma simulação ou a palavra
// "orçamento" não bastam para pular a coleta.
export function negociacao(texto) {
  const t = String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return /\bse (?:vc|voce|voces) (?:fechar|fecharem|fizer|fizerem) (?:nos?|por|a)\s*(?:r\$\s*)?(?:\d{2,}|\d[.]\d{3})/.test(t)
    || /\b(?:quem (?:veio|foi) aqui|(?:voce|vc|voces|o edson) (?:veio|vieram) (?:aqui|medir)|ja recebi (?:a |o )?(?:proposta|orcamento) (?:de voces|da gd|do edson))\b/.test(t)
}

export function limpaResposta(partes, entrada) {
  const espera = /\b(?:amanha|amanhã|mais tarde|depois|quando (?:eu )?chegar|ja ja|já já)(?![a-záã])/i.test(entrada)
    && /\b(?:mando|passo|envio|faco|faço|meço|vou medir|chego)\b/i.test(entrada)
  if (espera && !/[?\d]/.test(entrada) && partes.some(x=>/aguardo|quando (?:voce |você )?chegar/i.test(x)))
    return ['Fechado, fico no aguardo 👍']
  return partes.map(x=>x.replace(/\bObrigada\b/g,'Obrigado'))
}

export function turnoAtual(ultima, id) {
  return !ultima || String(ultima) === String(id)
}

const regras = `## Continuidade da conversa
Leia o histórico antes de responder. Nunca peça uma foto depois de receber vídeo do local, nem vídeo depois de foto suficiente. Medidas em imagem ilegível pedem uma única pergunta com os dois números por escrito. Não faça duas perguntas sobre as mesmas medidas em mensagens seguidas. Se já confirmou as medidas, siga para o próximo dado. Não confunda terreno com área coberta.
Quando o cliente disser que envia depois, só combine uma vez, sem repetir a lista. Nunca garanta preço, desconto ou ausência de alteração no orçamento. Se perguntar o custo da visita, diga que a equipe precisa confirmar o custo e que dá para começar pelo WhatsApp.
Pergunte sobre nota fiscal de modo neutro. Se a resposta for ambígua, não registre sim nem não por suposição. Use vazio se não houver confirmação. Não condicione o orçamento à resposta.
Na finalização chame uma única ferramenta uma única vez, com todos os campos em um objeto, inclusive opcionais como strings vazias. Nunca faça outra chamada vazia ou repita a chamada. A resposta da ferramenta encerra a coleta, confirme o encaminhamento em uma frase. Não reinicie o roteiro.
`

export function corrigir(w) {
  const no = name => {
    const n = w.nodes.find(n=>n.name===name)
    assert(n,name)
    return n
  }
  const p = name => no(name).parameters
  const copiar = (modelo,name,x,y,params) => {
    assert(!w.nodes.some(n=>n.name===name))
    const n = structuredClone(no(modelo))
    Object.assign(n,{name,id:randomUUID(),position:[x,y]})
    if (params) n.parameters=params
    delete n.webhookId
    w.nodes.push(n)
    return n
  }
  const ligar = (origem,...vias) => {
    w.connections[origem]={main:vias.map(node=>node?[{node,type:'main',index:0}]:[])}
  }
  const teste = (name,x,y,expr) => {
    const n=copiar('Pode enviar texto?',name,x,y)
    n.parameters.conditions.conditions[0].leftValue='={{ '+expr+' }}'
  }
  const code = (name,x,y,jsCode) => {
    new Function(jsCode)
    copiar('Code',name,x,y,{jsCode})
  }
  const agente=p('Pré-vendedor GD').options
  assert(agente.systemMessage.includes('SIMULAÇÃO DA PÁGINA') && !w.nodes.some(n=>n.name==='Move pro Kanban'))
  agente.systemMessage=agente.systemMessage
    .replace('## ANTES DE TUDO',regras+'\n## ANTES DE TUDO')
    .replaceAll('eu já te passo um valor bem próximo','a equipe consegue preparar uma estimativa')
    .replace('Com a foto a equipe monta o orçamento certinho, sem surpresa no valor depois.', 'A foto ajuda a equipe a avaliar o local.')
  const entrada="$('Edit Fields').first().json.Mensagem"
  teste('Negociação em andamento?',3420,420,'('+negociacao.toString()+')('+entrada+')')
  ligar('Filtra por etiqueta1','Negociação em andamento?')
  ligar('Negociação em andamento?','Encaminha negociação','Pré-vendedor GD')
  const transfere=copiar('IA falhou: devolve pra equipe','Encaminha negociação',3650,300)
  transfere.parameters.bodyParameters.parameters.push({name:'turnoGD',value:'={{ String($execution.id) }}'})
  transfere.parameters.bodyParameters.parameters.find(a=>a.name==='motivo').value =
    'Cliente menciona negociação ou visita anterior. Confira o histórico antes de responder.'
  ligar('Encaminha negociação','Confirma encaminhamento')
  code('Confirma encaminhamento',4180,300,"return [{json:{output:'Vou chamar a equipe pra continuar com você por aqui 👍'}}]")
  ligar('Confirma encaminhamento','Code')
  const saida=p('Code')
  assert(saida.jsCode.includes('})(messages).map'))
  saida.jsCode=saida.jsCode.replace('})(messages).map',()=> '})(('+limpaResposta.toString()+')(messages,'+entrada+')).map')

  // Correlacionar execuções pai/filha. O retorno HTTP imediato do n8n não
  // confirma a entrega da ficha. Só emitir o recibo após nota e pausa.
  for (const nome of ['finalizarAtendimentoWhatsApp','finalizarAtendimentoPresencial','devolverParaEquipe']) {
    p(nome).bodyParameters.parameters.push({name:'turnoGD',value:'={{ String($execution.id) }}'})
    p(nome).toolDescription+=' Use todos os argumentos em uma única chamada. Campos opcionais ausentes recebem string vazia. Nunca chame em paralelo ou repita.'
  }
  const campos=p('Edit Fields1').assignments.assignments
  const resumo=campos.find(x=>x.name==='resumo')
  assert(resumo.value.includes("t += l('Foto', b.fotoUrl);"))
  resumo.value=resumo.value.replace("t += l('Foto', b.fotoUrl);", "t += l('Foto', b.fotoUrl); if (!devolve) t += l('Nota fiscal', b.notaFiscal === 'sim' ? 'Sim' : ['nao','não'].includes(b.notaFiscal) ? 'Não' : 'A confirmar');")
  campos.push({id:randomUUID(),name:'turnoGD',type:'string',value:"={{ String($json.body.turnoGD || '') }}"})
  const coletado=p('Evento: dados coletados')
  coletado.jsonBody=coletado.jsonBody.replace('tem_foto: Boolean(b.fotoUrl)',"tem_foto: Boolean(b.fotoUrl), nota_fiscal: b.notaFiscal === 'sim' ? true : ['nao','não'].includes(b.notaFiscal) ? false : null")
  assert(!w.connections['Limpa lead pendente'])
  teste('Tem turno de origem?',-420,2640,"/^\\d+$/.test($('Edit Fields1').first().json.turnoGD)")
  ligar('Limpa lead pendente','Tem turno de origem?')
  copiar('Registra anexo','Recibo da passagem',-190,2640,{operation:'set',key:"=gd_passagem_{{ $('Edit Fields1').first().json.conversation_id }}_{{ $('Edit Fields1').first().json.turnoGD }}",value:'1',expire:true,ttl:600,keyType:'string'})
  ligar('Tem turno de origem?','Recibo da passagem',null)
  const espera=copiar('Respiro entre mensagens','Aguarda confirmação da equipe',3770,1080,{amount:8,unit:'seconds'})
  espera.webhookId=randomUUID()
  ligar('Pré-vendedor GD','Code','Aguarda confirmação da equipe')
  copiar('Mídia anterior','Consulta comprovante do turno',3990,1080,{operation:'get',propertyName:'recibo',key:"=gd_passagem_{{ $('Webhook').first().json.body.conversation.id }}_{{ $execution.id }}",options:{}})
  ligar('Aguarda confirmação da equipe','Consulta comprovante do turno')
  teste('Equipe já recebeu?',4200,1080,"String($json.recibo) === '1'")
  ligar('Consulta comprovante do turno','Equipe já recebeu?')
  ligar('Equipe já recebeu?','Confirma encaminhamento','IA falhou: devolve pra equipe')
  const falha=p('IA falhou: devolve pra equipe').bodyParameters.parameters.find(a=>a.name==='motivo')
  falha.value="={{ 'Não foi possível confirmar o atendimento automático. Confira a conversa e a ficha antes de responder. Execução ' + $execution.id }}"
  // Descartar fila antiga quando o cliente já enviou uma nova mensagem.
  copiar('Última mensagem','Turno antes do envio',4690,55)
  teste('Resposta ainda atual?',4910,55,'('+turnoAtual.toString()+")($json.ultima,$('Webhook').first().json.body.id)")
  copiar('Consulta comprovante do turno','Passagem antes do lembrete',5040,950)
  teste('Coleta continua?',5260,950,"String($json.recibo) !== '1'")
  ligar('Loop Over Items','Passagem antes do lembrete','Turno antes do envio')
  ligar('Passagem antes do lembrete','Coleta continua?')
  ligar('Coleta continua?','Marca lead pendente',null)
  ligar('Turno antes do envio','Resposta ainda atual?')
  ligar('Resposta ainda atual?','Humano assumiu?',null)
  p('Respiro entre mensagens').amount=4
  for (const k of ['HTTP Request6','Enviar áudio via Chatwoot1','Nota interna pra equipe']) {
    assert(!no(k).retryOnFail)
    p(k).options.timeout=30000
  }
  for(const n of w.nodes) if(n.parameters.options?.timeout===5000 && /no GD|^Evento:/.test(n.name)) n.parameters.options.timeout=15000
  for(const k of ['Evento: mensagem do cliente','Evento: dados coletados']){
    assert(p(k).jsonBody.includes('chave_externa'))
    Object.assign(no(k),{retryOnFail:true,maxTries:2,waitBetweenTries:2500})
  }
  return w
}
