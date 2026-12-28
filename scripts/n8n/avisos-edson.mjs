// node --env-file=.env scripts/n8n/avisos-edson.mjs [arquivo-privado.json]
// Somente leitura. Exporta apenas os nós Code alterados, sem credenciais.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export function contato(x, link) {
  const original = String(x.telefone ?? '').trim()
  const digitos = original.replace(/\D/g, '')
  const local = digitos.replace(/^55(?=\d{10,11}$)/, '')
  const br = /^\d{10,11}$/.test(local) && (!original.startsWith('+') || original.startsWith('+55'))
  const telefone = br ? local.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3')
    : /^\+?\d{8,15}$/.test(original) ? original : 'Telefone indisponível'
  const id = 'conversation_id' in x ? x.conversation_id : x.id
  if (x.frente !== 'igreen') return telefone
  return telefone + (/^[1-9]\d*$/.test(String(id)) ? ' · ' + link(id) : '')
}

export function preparar(workflow) {
  const versao = workflow.activeVersionId
  assert(workflow.active && versao === workflow.versionId && ['2183061f','73a57a11'].some(v => versao.startsWith(v)), 'Versão mudou, revise antes de gerar')
  const alterados = {}
  function trocar(nome, de, para) {
    const codigo = alterados[nome] ?? workflow.nodes.find(n => n.name === nome)?.parameters.jsCode
    assert.equal(codigo?.split(de).length, 2, 'Trecho inesperado em ' + nome)
    alterados[nome] = codigo.replace(de, () => para)
  }
  if (versao.startsWith('73a57a11')) {
    trocar('Monta o aviso', '  return telefone +', "  if (x.frente !== 'igreen') return telefone\n  return telefone +")
    return { id: workflow.id, versao, alterados }
  }
  trocar('Quem conferir', 'id: c.id, frente:', 'id: c.id, telefone: c.meta?.sender?.phone_number, frente:')
  trocar('Quem está esperando', 'id: c.id, nome: c.nome,', 'id: c.id, nome: c.nome, telefone: c.telefone,')
  const monta = 'Monta o aviso'
  trocar(monta, 'const linhaUrgente =', contato.toString() + '\nconst linhaUrgente =')
  trocar(monta, '+ link(x.id);', '+ contato(x, link);')
  trocar(monta, "x => '• ' + f(x)", "x => '• ' + f(x) + '\\n' + contato(x, link)")
  trocar(monta, ".map(linha).join('\\n')", ".map(linha).join('\\n\\n')")
  for (const code of Object.values(alterados)) new Function(code) // só valida a sintaxe
  return { id: workflow.id, versao, alterados }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const resposta = await fetch(process.env.N8N_API_URL + '/workflows/XfG7Y7BNmggmxbYT', {
    headers: { 'X-N8N-API-KEY': process.env.N8N_API_KEY },
  })
  if (!resposta.ok) throw Error('n8n ' + resposta.status)
  const patch = preparar(await resposta.json())
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(patch, null, 2), { flag: 'wx', mode: 0o600 })
  console.log('Nós validados sem publicação:', Object.keys(patch.alterados))
}
