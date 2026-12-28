import { randomUUID } from "node:crypto"

// A macro acompanha o PDF enviado pelo atendente. Não comemorar envio pela execução da macro.
export function eventoProposta(b, agora, execucao) {
  const conv = Number(b.id)
  if (Number(b.inbox_id) !== 11 || Number(b.account?.id) !== 1 || !Number.isSafeInteger(conv) || conv <= 0) {
    throw Error("Conversa fora do 3078")
  }
  const pdf = (b.messages || []).find(m =>
    Number(m.conversation_id) === conv && Number(m.inbox_id) === 11 && m.message_type === 1 &&
    !m.private && m.sender_type === "User" && ["sent", "delivered", "read"].includes(m.status) &&
    Number.isSafeInteger(m.id) && m.created_at <= agora + 60 && m.created_at >= agora - 900 &&
    m.attachments?.some(a => a.content_type === "application/pdf" || a.extension?.toLowerCase() === "pdf"))
  const autor = pdf?.sender_id
  return {
    conversation_id: conv, tipo: pdf ? "PROPOSTA_ENVIADA" : "PROPOSTA_PENDENTE",
    origem: "pos_orcamento",
    chave_externa: pdf ? "gd:pdf:" + conv + ":" + pdf.id : "gd:conferir:" + conv + ":" + execucao,
    ocorrido_em: new Date((pdf?.created_at || agora) * 1000).toISOString(),
    dados: {
      via: "macro", pdf_confirmado: !!pdf, mensagem_id: pdf?.id, autor_chatwoot_id: autor,
      vendedor: autor && (b.meta?.assignee?.id === autor ? b.meta.assignee.name : "Atendente #" + autor),
    },
  }
}

export function permitido(c, g, medidas) {
  return g?.permitido === true && g.conversa === Number(c.conv) &&
    (medidas || (g.lead_id === Number(c.lead_id) && g.motivo === c.motivo && g.etapa === Number(c.etapa)))
}

export function revisar(w, modo) {
  const { nodes, connections, settings, name } = structuredClone(w)
  const no = nome => nodes.find(n => n.name === nome)
  if (modo === "proposta") {
    const evento = no("Evento: proposta enviada")
    evento.parameters.jsonBody = '={{ JSON.stringify((' + eventoProposta.toString() + ')($json.body, Math.floor(Date.now()/1000), $execution.id)) }}'
    evento.retryOnFail = true
    evento.maxTries = 3
    evento.waitBetweenTries = 2000
  } else {
    const medidas = modo === "medidas"
    const nome = "Confere etapa no GD"
    const reler = no("Relê antes de enviar")
    const preparar = no("Prepara o envio").parameters
    const ref = reler.parameters.url.match(/\{\{ .*?\.json\.conv \}\}/)?.[0]
    if (!ref || !preparar.jsCode.includes("const c = itens[i].json;") || no(nome) ||
        connections["Pausa aleatória"].main[0][0].node !== reler.name) throw Error("Revisar estrutura do fluxo")
    const evento = no(medidas ? "Evento: lembrete enviado" : "Evento: follow-up enviado")
    const url = evento.parameters.url.replace(/\/eventos$/, "/followups") + "?conversa=" + ref + (medidas ? "&motivo=medidas" : "")
    if (!url.includes("/leads/followups?") || !evento.credentials?.httpHeaderAuth) throw Error("Revisar integração")
    nodes.push({
      id: randomUUID(), type: reler.type, typeVersion: reler.typeVersion, name: nome,
      position: [reler.position[0] - 150, reler.position[1] - 180], credentials: evento.credentials,
      parameters: { url: "=" + url.replace(/^=/, ""), method: "GET", authentication: "genericCredentialType",
        genericAuthType: "httpHeaderAuth", options: { timeout: 12000 } },
      retryOnFail: true, maxTries: 2, waitBetweenTries: 2000,
    })
    connections[nome] = connections["Pausa aleatória"]
    connections["Pausa aleatória"] = { main: [[{ node: nome, type: "main", index: 0 }]] }
    preparar.jsCode = "const estadosGD = $('Confere etapa no GD').all();\n" + permitido.toString() + "\n" +
      preparar.jsCode.replace("const c = itens[i].json;", "const c = itens[i].json;\n  if (!permitido(c, estadosGD[i]?.json, " + medidas + ")) continue;")
  }
  return { name, nodes, connections, settings }
}
