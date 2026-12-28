import { randomUUID } from 'node:crypto'
import { operacional } from '../../src/services/leads/triagem.mjs'

// Só os contatos da caixa comercial. Nunca disparar pelo relógio um atendimento ou mensagem.
export function conversasRecentes(itens, agora) {
  const conversas = new Map()
  for (const item of itens) {
    for (const c of item.json.data.payload) {
      const s = c.meta?.sender
      if (c.account_id !== 1 || c.inbox_id !== 11 || !s || s.blocked || c.id === 2040) continue
      if (operacional({ nome: s.name, telefone: s.identifier, etiquetas: c.labels })) continue
      if (!/^\+?55\d{10,11}$/.test(s.phone_number) || !Number.isSafeInteger(c.id)) continue
      if (!c.created_at || !(c.last_activity_at >= agora - 600)) continue
      conversas.set(c.id, { json: {
        account_id: 1, inbox_id: 11, conversation_id: c.id, contact_id: s.id,
        nome: String(s.name || '').slice(0, 500), telefone: s.phone_number,
        etiquetas: c.labels || [], aberta: new Date(c.created_at * 1000).toISOString(),
      } })
    }
  }
  return [...conversas.values()]
}

export function pacoteDeMensagens(c, historico, agora) {
  const mensagens = historico.payload.filter(m =>
    !m.private && m.sender?.type === 'contact' && m.sender.id === c.contact_id &&
    m.conversation_id === c.conversation_id && m.inbox_id === 11 && m.message_type === 0 &&
    m.created_at >= agora - 900 && m.created_at <= agora + 60 && Number.isSafeInteger(m.id)
  )
  if (!mensagens.length) return null
  return { ...c, mensagens: mensagens.slice(-30).map(m => ({
    id: m.id, hora: new Date(m.created_at * 1000).toISOString(), texto: String(m.content ?? '').slice(0, 4000),
  })) }
}

export function prepararEspelho({ gd, cw, alerta }) {
  if (!gd?.httpHeaderAuth?.id || !cw?.chatwootApi?.id || !alerta) throw new Error('Configuração incompleta')
  const nodes = [], connections = {}
  const nome = '[GD] Captura independente do 3078'
  const app = 'https://app.grandesignce.com.br/api/integracoes/leads/espelho'
  const conversas = 'https://zap.grandesignce.com.br/api/v1/accounts/1/conversations'
  function cria(name, tipo, parametros, anterior, configuracao = {}) {
    const y = name === 'Auditoria diária' || name === 'Anúncios sem conversa' ? 300 : 0
    const x = anterior ? nodes.find(n => n.name === anterior).position[0] + 250 : 0
    nodes.push({ id: randomUUID(), name, position: [x, y], type: 'n8n-nodes-base.' + tipo, typeVersion: tipo === 'code' ? 2 : tipo === 'httpRequest' ? 4.2 : 1.2, parameters: parametros, ...configuracao })
    if (anterior) connections[anterior] = { main: [[{ node: name, type: 'main', index: 0 }]] }
    return name
  }
  function agendar(name, expression) {
    return cria(name, 'scheduleTrigger', { rule: { interval: [{ field: 'cronExpression', expression }] } })
  }
  function http(name, anterior, url, credentials, post = false) {
    const auth = credentials === gd
      ? { authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth' }
      : { authentication: 'predefinedCredentialType', nodeCredentialType: 'chatwootApi' }
    return cria(name, 'httpRequest', {
      url, ...auth, options: { timeout: 30000, batching: { batch: { batchSize: 1, batchInterval: 350 } } },
      ...(post ? { method: 'POST', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json) }}' } : {}),
    }, anterior, { credentials, retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 })
  }
  const relogio = agendar('A cada três minutos', '*/3 * * * *')
  const paginas = cria('Duas páginas recentes', 'code', { jsCode: 'return [1,2].map(page => ({json:{page}}));' }, relogio)
  const recentes = http('Caixa comercial', paginas, '=' + conversas + '?status=all&inbox_id=11&sort_by=last_activity_at_desc&page={{ $json.page }}', cw)
  const contatos = cria('Contatos recentes', 'code', {
    jsCode: operacional.toString() + '\n' + conversasRecentes.toString() + '\nreturn conversasRecentes($input.all(), Date.now()/1000);',
  }, recentes)
  const historico = http('Ler mensagens', contatos, '=' + conversas + '/{{ $json.conversation_id }}/messages', cw)
  const lotes = cria('Só mensagens recebidas', 'code', {
    jsCode: pacoteDeMensagens.toString() + '\nconst contatos=$("Contatos recentes").all();return $input.all().flatMap((item,i)=>{const json=pacoteDeMensagens(contatos[i].json,item.json,Date.now()/1000);return json?[{json}]:[]});',
  }, historico)
  http('Registrar no GD', lotes, app, gd, true)
  http('Anúncios sem conversa', agendar('Auditoria diária', '17 7 * * *'), app, gd)
  return { name: nome, nodes, connections, settings: {
    executionOrder: 'v1', timezone: 'America/Fortaleza', errorWorkflow: alerta, availableInMCP: true,
  } }
}
