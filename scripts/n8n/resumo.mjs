import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Estes dois blocos também rodam nos nós Code do n8n.
export function filaResumo(linhas, agora) {
  const ultimas = new Map()
  for (const linha of linhas) {
    const conv = Number(linha.conv)
    const idade = agora - Date.parse(linha.createdAt)
    if (!(idade < 3 * 86400000) || !Number.isSafeInteger(conv) || conv <= 0) continue
    if (Number(linha.id) > Number(ultimas.get(conv)?.id ?? 0)) ultimas.set(conv, linha)
  }
  return [...ultimas.values()]
}

export function situacaoResumo(linha, conversa, historico) {
  if (!conversa || conversa.error || Number(conversa.id) !== Number(linha.conv)) return 'conferir'
  if (['resolved', 'snoozed'].includes(conversa.status)) return 'retirar'
  const bloqueios = ['sem_interesse', 'nao_contatar', 'ganho', 'perdido', 'fornecedor', 'parceiro', 'interno']
  const etiquetas = conversa.labels ?? []
  if (etiquetas.some(e => bloqueios.includes(e))) return 'retirar'
  if (linha.motivo === 'equipe' && etiquetas.some(e => ['proposta', 'negociacao'].includes(e))) return 'retirar'
  if (!Array.isArray(historico?.payload) || historico.error) return 'conferir'
  let legivel = false
  for (const m of historico.payload) {
    if (!m || m.private || m.status === 'failed' || ![1, 0, 'outgoing', 'incoming'].includes(m.message_type)) continue
    if (m.conversation_id && Number(m.conversation_id) !== Number(linha.conv)) return 'conferir'
    const quando = Number(m.created_at) * 1000
    if (!(quando > 0)) continue
    legivel = true
    // Uma resposta ou proposta posterior invalida a justificativa antiga.
    if ([1, 'outgoing'].includes(m.message_type) && quando > Date.parse(linha.createdAt)) return 'retirar'
  }
  return legivel ? 'manter' : 'conferir'
}

export function resumo(fechamento) {
  const { nodes, connections } = fechamento
  const achar = nome => {
    const no = nodes.find(n => n.name === nome)
    assert(no, 'Nó ausente: ' + nome)
    return no
  }
  const lista = 'Lista do resumo'
  const montar = 'Monta o resumo'
  const fila = 'Pendências recentes do resumo'
  const tem = 'Resumo tem conversas?'
  const conversa = 'Relê conversa do resumo'
  const mensagens = 'Relê mensagens do resumo'
  const destino = node => ({ node, type: 'main', index: 0 })
  const ligar = (de, ...para) => { connections[de] = { main: para.map(n => [destino(n)]) } }
  assert.deepEqual(connections[lista].main, [[destino(montar)]])
  const adicionar = (modelo, name, x, params) => {
    assert(!nodes.some(n => n.name === name))
    const novo = structuredClone(achar(modelo))
    Object.assign(novo, { id: randomUUID(), name, position: [x, 640] })
    Object.assign(novo.parameters, params)
    nodes.push(novo)
    return novo
  }
  // Sem pendências da tabela, ainda há o bloco de orçamentos consultado diretamente no GD.
  adicionar(montar, fila, 672, { jsCode: filaResumo.toString() + `
const filas = filaResumo($input.all().map(i => i.json), Date.now());
return filas.length ? filas.map(json => ({ json })) : [{ json: {} }];` })
  const condicao = adicionar('Follow-up saiu?', tem, 896, {})
  condicao.parameters.conditions.conditions = [{
    leftValue: '={{ Number($json.conv || 0) }}', rightValue: 0, operator: { type: 'number', operation: 'gt' },
  }]
  const base = achar('Conversa no Chatwoot').parameters.url
  assert(base.endsWith('{{ $json.conv }}'))
  for (const [nome, x, url] of [
    [conversa, 1120, base],
    [mensagens, 1344, base.replace('$json.conv', "$('" + fila + "').item.json.conv") + '/messages'],
  ]) {
    const http = adicionar('Conversa no Chatwoot', nome, x, {
      url, options: { timeout: 10000, batching: { batch: { batchSize: 3, batchInterval: 300 } } },
    })
    assert(http.credentials?.chatwootApi && !http.parameters.sendHeaders)
    Object.assign(http, { retryOnFail: true, maxTries: 2, waitBetweenTries: 1000, onError: 'continueRegularOutput' })
  }
  ligar(lista, fila)
  ligar(fila, tem)
  ligar(tem, conversa, montar)
  ligar(conversa, mensagens)
  ligar(mensagens, montar)
  for (const nome of [montar, 'Avisa o Arthur', 'Resumo saiu?', 'Limpa a lista', 'Evento: aviso no resumo', 'Não é ensaio?', 'Manda pro 3078']) {
    achar(nome).position[0] += 896
  }
  const p = achar(montar).parameters
  const inicio = p.jsCode.indexOf('const linhas =')
  const fim = p.jsCode.indexOf('const vistos =')
  assert(inicio > 0 && fim > inicio && p.jsCode.includes('const partes = ['))
  p.jsCode = p.jsCode.slice(0, inicio) + situacaoResumo.toString() + `
const linhas = $('${lista}').all().map(i => i.json).filter(j => j && j.id);
const maxId = linhas.reduce((max, j) => Math.max(max, Number(j.id)), 0);
const recentes = $('${fila}').all().map(i => i.json).filter(j => j.conv);
const atuais = recentes.length ? $('${conversa}').all() : [];
const lotes = recentes.length ? $input.all() : [];
const porConv = new Map();
const conferir = [];
for (let i = 0; i < recentes.length; i++) {
  const c = recentes[i];
  const estado = situacaoResumo(c, atuais[i]?.json, lotes[i]?.json);
  if (estado === 'manter') porConv.set(String(c.conv), c);
  if (estado === 'conferir') conferir.push(c);
}
` + p.jsCode.slice(fim).replace('const partes = [', `const partes = [
  bloco('⚠️ *Conferir no Chatwoot · leitura indisponível*', conferir, c => '• ' + quem(c.nome, c.telefone)),`)
  new Function(p.jsCode)
}
