import { randomUUID } from "node:crypto"

// Somente operações de leitura na Meta. Reutiliza as credenciais do fluxo publicado.
export function prepararGastos(principal, secundaria) {
  const grupos = [principal, secundaria]
  const linhas = []
  const chaves = new Set()
  for (const [i, resposta] of grupos.entries()) {
    if (!Array.isArray(resposta?.data) || resposta.error || resposta.paging?.next)
      throw new Error("Resposta incompleta da Meta. Confira as contas e a paginação.")
    for (const l of resposta.data) {
      if (i === 1 && !/^GD\s*\|/i.test(l.campaign_name ?? "")) continue
      const soma = (tipo) => Number((l.actions || []).find((a) => a.action_type === tipo)?.value || 0)
      const chave = l.date_start + ":" + l.ad_id
      if (
        chaves.has(chave) ||
        !l.date_start ||
        !l.ad_id ||
        l.spend == null ||
        !Number.isFinite(Number(l.spend)) ||
        Number(l.spend) < 0
      )
        throw new Error("Linha inválida ou repetida na leitura da Meta.")
      chaves.add(chave)
      linhas.push({
        dia: l.date_start,
        ad_id: l.ad_id,
        ad_nome: l.ad_name,
        adset_id: l.adset_id,
        adset_nome: l.adset_name,
        campanha_id: l.campaign_id,
        campanha_nome: l.campaign_name,
        gasto: Number(l.spend),
        impressoes: Number(l.impressions || 0),
        cliques: Number(l.inline_link_clicks || 0),
        conversas: soma("onsite_conversion.messaging_conversation_started_7d"),
        pedidos: soma("offsite_conversion.fb_pixel_lead"),
      })
    }
  }
  if (!linhas.length) throw new Error("Nenhum registro de gasto nas duas contas. Verifique a cobertura.")
  const lotes = []
  for (let i = 0; i < linhas.length; i += 500) lotes.push({ json: { linhas: linhas.slice(i, i + 500) } })
  return lotes
}

export function revisarGasto(original) {
  const { name, nodes, settings, connections } = structuredClone(original)
  const [agenda, principal, normalizar, gravar] = nodes
  if (
    nodes.length !== 4 ||
    !principal.credentials?.facebookGraphApi ||
    !gravar.credentials?.httpHeaderAuth ||
    !principal.parameters.url.includes("act_439936412696278/insights") ||
    !gravar.parameters.url.endsWith("/meta/gasto") ||
    agenda.parameters.rule.interval[0].expression !== "10 6 * * *"
  )
    throw new Error("Revise o fluxo de origem")
  const outra = structuredClone(principal)
  outra.id = randomUUID()
  outra.name = "Lê campanhas GD da Conta 01"
  outra.parameters.url = principal.parameters.url.replace("act_439936412696278/", "act_1074591053136402/")
  outra.position = [440, 0]
  normalizar.position = [660, 0]
  gravar.position = [880, 0]
  for (const no of [principal, outra, gravar])
    Object.assign(no, { retryOnFail: true, maxTries: 3, waitBetweenTries: 3000 })
  connections[outra.name] = connections[principal.name]
  connections[principal.name] = { main: [[{ node: outra.name, type: "main", index: 0 }]] }
  normalizar.parameters.jsCode =
    prepararGastos.toString() +
    "\nreturn prepararGastos($(" +
    JSON.stringify(principal.name) +
    ").first().json,$input.first().json)"
  nodes.push(outra)
  return { name, nodes, connections, settings }
}
