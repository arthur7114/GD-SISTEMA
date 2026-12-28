// Só leitura. Não serialize os retornos: os fluxos originais contêm segredos legados.
import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { contextoCliente, expandirPartes, horarioGD, roteiro } from "./roteiro-3078.mjs"

const versoes = {
    OecPlRL3BqSG604K: "9ad1953a-2b2f-462b-a8a4-a64c96755baa",
    ytJLKEhIvprbHTj5: "a45ef971-a1b0-41fe-9e43-d5ad460a004d",
    K878l6lnEK2T1CQv: "75211a7d-3f0e-4696-8a3e-228ab31f5402"
}

export async function midias(dir) {
    const arquivos = {}
    for (const [tipo, nome] of Object.entries({
        APRESENTACAO: "apresentacao.ogg", SERVICOS: "servicos.ogg",
        IMAGEM: "servicos.jpg", ORCAMENTO: "orcamento.ogg"
    })) {
        const bytes = await readFile(join(dir, nome))
        const jpg = nome.endsWith(".jpg")
        assert(bytes.length > 100 && bytes.length < 1024 * 1024, nome)
        assert(jpg ? bytes.readUInt16BE() === 0xffd8 : bytes.toString("ascii", 0, 4) === "OggS", nome)
        arquivos["[GD_" + tipo + "]"] = {
            fileName: nome, mimeType: jpg ? "image/jpeg" : "audio/ogg", data: bytes.toString("base64")
        }
    }
    return arquivos
}

export function lembrete(mensagem) {
    assert(mensagem.includes("No máximo 1 emoji."), "Revisar o prompt de follow-up")
    return mensagem.replace("No máximo 1 emoji.", "Em lembretes cordiais, prefira um emoji pertinente como 👋 ou 📐 antes da pergunta. No máximo 1 emoji. Omita em reclamações, recusas ou assunto sensível. Nunca acrescente emoji aos comandos de controle.")
}

const expr = js => "={{ " + js + " }}"
const fluxo = (f, nome) => {
    const node = f.nodes.find(x => x.name === nome)
    assert(node, "Nó ausente: " + nome)
    return node
}
const destino = nome => ({ node: nome, type: "main", index: 0 })

export function prepararIA(f, arquivos, leituraChatwoot) {
    const node = nome => fluxo(f, nome)
    const p = nome => node(nome).parameters
    const ligar = (origem, ...saidas) => {
        f.connections[origem] = { main: saidas.map(nome => nome ? [destino(nome)] : []) }
    }
    function adicionar(nome, base, position, parametros = {}) {
        assert(!f.nodes.some(n => n.name === nome))
        const modelo = node(base)
        const novo = {
            id: "gd3078-" + nome.normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase(),
            name: nome, type: modelo.type, typeVersion: modelo.typeVersion, position,
            parameters: { ...structuredClone(modelo.parameters), ...parametros }
        }
        if (modelo.credentials) novo.credentials = structuredClone(modelo.credentials)
        f.nodes.push(novo)
        return novo
    }
    function condicao(nome, pos, teste, sim, nao) {
        const modelo = p("IA no horário?").conditions
        adicionar(nome, "IA no horário?", pos, {
            conditions: { ...modelo, conditions: [{ ...modelo.conditions[0], leftValue: expr(teste) }] }
        })
        ligar(nome, sim, nao)
    }
    const agente = p("Pré-vendedor GD")
    agente.options.systemMessage = roteiro(agente.options.systemMessage)
    agente.text = expr("(" + contextoCliente + ")($('normalizacao').first().json.message.push_name, $('Edit Fields').first().json.Mensagem)")
    // Mantém as exceções originais para número de teste e continuidade de até 2 h.
    p("IA no horário?").conditions.conditions[0].leftValue = expr("(" + horarioGD + ")($now)")

    // A leitura que falhou em 28/12 precede a pausa por intervenção humana.
    // Se o Chatwoot ficar indisponível, a trava curta no Redis ainda bloqueia envios.
    const chaveHumano = "=gd_humano_{{ $('Webhook').first().json.body.conversation.id }}"
    adicionar("Sinaliza intervenção", "Marca última mensagem", [-1168, 1040], { key: chaveHumano, value: "1", ttl: 7200 })
    f.connections.If2.main[1] = [destino("Mensagem da equipe?")]
    condicao("Mensagem da equipe?", [-1380, 1040], "$('Webhook').first().json.body.message_type === 'outgoing'", "Sinaliza intervenção", null)
    ligar("Sinaliza intervenção", "Obtém etiqueta")
    adicionar("Confere intervenção", "Última mensagem", [-1560, 384], { key: chaveHumano, propertyName: "humano" })
    const chegada = f.connections["Incoming?"].main[0].find(x => x.node === "Obtém etiqueta1")
    assert(chegada, "Entrada de leads mudou")
    chegada.node = "Confere intervenção"
    ligar("Confere intervenção", "Pode iniciar?")
    condicao("Pode iniciar?", [-1390, 384], "!$json.humano", "Obtém etiqueta1", "Conversa pendente?")

    // Uma etiqueta de funil não deve reabrir cliente, perda ou contato bloqueado.
    const permitida = "Array.isArray($json.payload) && !$json.payload.some(x => ['ia_offline','cliente','sem_interesse','nao_contatar'].includes(x))"
    for (const nome of ["Filtra por etiqueta", "Filtra por etiqueta1"]) {
        p(nome).conditions.conditions.push({
            ...p("IA no horário?").conditions.conditions[0], id: "gd-pode-atender", leftValue: expr(permitida)
        })
    }
    f.connections["Filtra por etiqueta"].main[0] = [destino("Precisa de LEAD?")]
    condicao("Precisa de LEAD?", [-960, 240], "!$json.payload.some(x => ['lead','orcamento','proposta','negociacao','ganho','perdido'].includes(x.toLowerCase()))", "Aplica LEAD", "IA já está na conversa?")
    const lead = adicionar("Aplica LEAD", "Adiciona etiqueta", [-720, 240], {
        bodyParameters: { parameters: [{ name: "labels", value: expr("Array.from(new Set([...$json.payload,'lead']))") }] }
    })
    lead.onError = "continueErrorOutput"
    ligar("Aplica LEAD", "IA já está na conversa?", "Conversa pendente?")

    const codigo = p("Code")
    assert(codigo.jsCode.includes("return messages.map("))
    codigo.jsCode = codigo.jsCode.replace("return messages.map(", "return (" + expandirPartes + ")(messages).map(")
    const loop = "Loop Over Items"
    const msg = "$('Loop Over Items').item.json.mensagem"
    const chaveMidia = "=gd_midia_{{ $('Webhook').first().json.body.conversation.id }}_{{ " + msg + " }}"
    // Uma interrupção humana encerra a sequência, inclusive a ficha textual.
    f.connections[loop].main[1] = [destino("Humano assumiu?")]
    adicionar("Humano assumiu?", "Última mensagem", [4710, 160], { key: chaveHumano, propertyName: "humano" })
    ligar("Humano assumiu?", "Continua automático?")
    condicao("Continua automático?", [4930, 160], "!$json.humano", "É mídia?", null)
    condicao("É mídia?", [5150, 160], msg + ".startsWith('[GD_')", "Mídia anterior", "Send presence")
    // O indicador de digitação demora até nove segundos.
    ligar("Send presence", "Intervenção durante a digitação?")
    adicionar("Intervenção durante a digitação?", "Última mensagem", [5370, 480], { key: chaveHumano, propertyName: "humano" })
    ligar("Intervenção durante a digitação?", "Pode enviar texto?")
    condicao("Pode enviar texto?", [5590, 480], "!$json.humano", "HTTP Request6", null)
    adicionar("Mídia anterior", "Última mensagem", [5370, 160], { key: chaveMidia, propertyName: "enviada" })
    ligar("Mídia anterior", "Mídia inédita?")
    condicao("Mídia inédita?", [5590, 160], "!$json.enviada", "Etiquetas antes da mídia", loop)
    adicionar("Etiquetas antes da mídia", "HTTP Request11", [5810, 160])
    ligar("Etiquetas antes da mídia", "Mídia permitida?")
    condicao("Mídia permitida?", [6030, 160], permitida, "Prepara anexo GD", null)
    adicionar("Prepara anexo GD", "Code", [6250, 160], {
        jsCode: "const arquivo = " + JSON.stringify(arquivos) + "[$('Loop Over Items').itemMatching(0).json.mensagem];\n" +
            "if (!arquivo) throw new Error('Mídia não cadastrada');\n" +
            "const data = await this.helpers.prepareBinaryData(Buffer.from(arquivo.data, 'base64'),arquivo.fileName,arquivo.mimeType);\n" +
            "return [{json:{}, binary:{data}, pairedItem:{item:0}}];"
    })
    ligar("Prepara anexo GD", "Enviar áudio via Chatwoot1")
    // Este é o nó de áudio já configurado para o bot da caixa 11. Não trocar
    // por uma credencial de usuário: o webhook o trataria como atendente humano.
    const envio = node("Enviar áudio via Chatwoot1")
    assert(!envio.disabled)
    envio.position = [6470, 160]
    envio.parameters.bodyParameters.parameters.find(x => x.name === "attachments[]").inputDataFieldName = "data"
    envio.onError = "continueErrorOutput"
    // O caminho legado de áudio não tem entradas ativas. Não o reconectar à sequência.
    assert(!Object.values(f.connections).some(c => c.main?.flat().some(x => x.node === "Redis4")))
    delete f.connections["Baixar áudio1"]
    ligar("Enviar áudio via Chatwoot1", "Registra anexo", "IA falhou: devolve pra equipe")
    adicionar("Registra anexo", "Marca última mensagem", [6690, 160], { key: chaveMidia, value: "1", ttl: 604800 })
    ligar("Registra anexo", "Respiro entre mensagens")
    // GET é idempotente. POST de etiquetas substitui a coleção, não repetir
    // após timeout nem usar uma lista vazia quando a consulta falhar.
    for (const nome of ["Obtém etiqueta", "Obtém etiqueta1", "HTTP Request11", "Etiquetas atuais", "Etiquetas antes da mídia"]) {
        const x = node(nome)
        assert(!x.parameters.method || x.parameters.method === "GET")
        x.credentials = structuredClone(leituraChatwoot)
        x.parameters = { url: x.parameters.url, authentication: "predefinedCredentialType", nodeCredentialType: "chatwootApi", options: { timeout: 10000 } }
        Object.assign(x, { retryOnFail: true, maxTries: 3, waitBetweenTries: 1500 })
    }
    lead.credentials = structuredClone(leituraChatwoot)
    Object.assign(lead.parameters, { authentication: "predefinedCredentialType", nodeCredentialType: "chatwootApi" })
    delete lead.parameters.headerParameters
    delete lead.parameters.sendHeaders
    return f
}

export function conferir(f) {
    const nomes = new Set(f.nodes.map(n => n.name))
    assert.equal(nomes.size, f.nodes.length)
    for (const [nome, ligacoes] of Object.entries(f.connections)) {
        assert(nomes.has(nome), "Origem inválida: " + nome)
        for (const pontas of Object.values(ligacoes)) {
            for (const ponta of pontas.flat()) if (ponta) assert(nomes.has(ponta.node), "Destino inválido: " + ponta.node)
        }
    }
    const fila = ["Webhook"]
    const vistos = new Set()
    while (fila.length) {
        const nome = fila.pop()
        if (vistos.has(nome)) continue
        vistos.add(nome)
        for (const item of f.connections[nome]?.main.flat() ?? []) if (item) fila.push(item.node)
    }
    for (const node of f.nodes.filter(n => n.id?.startsWith("gd3078-"))) {
        assert(vistos.has(node.name), "Nó inacessível: " + node.name)
        assert(f.connections[node.name]?.main.flat().length, "Nó sem saída: " + node.name)
    }
}

export async function preparar({ dir, ler }) {
    const arquivos = await midias(dir)
    const avisos = await ler("XfG7Y7BNmggmxbYT")
    const credencial = fluxo(avisos, "Conversas").credentials
    assert.equal(credencial.chatwootApi.name, "ChatWoot account")
    const preparados = []
    for (const [id, versao] of Object.entries(versoes)) {
        const original = await ler(id)
        const f = structuredClone(original)
        assert(f.active && f.versionId === versao && f.activeVersionId === versao, "Versão alterada, revisar " + id)
        if (id === "OecPlRL3BqSG604K") prepararIA(f, arquivos, credencial)
        else {
            const nome = id === "ytJLKEhIvprbHTj5" ? "Escreve o lembrete" : "Escreve o follow-up"
            const item = fluxo(f, nome).parameters.messages.messageValues[0]
            item.message = lembrete(item.message)
        }
        conferir(f)
        preparados.push(diferencas(original, f))
    }
    return preparados
}

// O JSON privado permite revisar as mudanças sem exportar o workflow.
// Para aplicar, usar prepararIA na versão de origem em memória. Nunca fazer
// PUT deste relatório: ele não contém nem deve conter o workflow completo.
export function diferencas(original, f) {
    const mudou = (a, b) => JSON.stringify(a) !== JSON.stringify(b)
    const nodes = []
    for (const atual of f.nodes) {
        const anterior = original.nodes.find(n => n.id === atual.id)
        if (!mudou(anterior, atual)) continue
        const { name, type, position, parameters, retryOnFail, maxTries, waitBetweenTries, onError } = structuredClone(atual)
        // Os nós HTTP antigos possuem credenciais literais. Exportamos só
        // metadados e o formato do corpo, nunca a configuração de transporte.
        const params = type === "n8n-nodes-base.httpRequest"
            ? { method: parameters.method ?? "GET", bodyParameters: parameters.bodyParameters, options: parameters.options }
            : parameters
        if (name === "IA no horário?") params.conditions.conditions = params.conditions.conditions.slice(0, 1)
        if (name === "Pré-vendedor GD") params.options.systemMessage = params.options.systemMessage.replace(/https?:\/\/\S+/g, "[link omitido]")
        nodes.push({ name, type, position, parameters: params, retryOnFail, maxTries, waitBetweenTries, onError })
    }
    const connections = {}
    for (const key of new Set([...Object.keys(original.connections), ...Object.keys(f.connections)])) {
        if (mudou(original.connections[key], f.connections[key])) connections[key] = f.connections[key] ?? null
    }
    return { name: f.name, versaoBase: original.versionId, nodes, connections }
}

export async function lerFluxo(id) {
    const url = process.env.N8N_API_URL?.replace(/\/$/, "")
    assert(url?.startsWith("https://") && process.env.N8N_API_KEY, "Configure o acesso ao n8n")
    const res = await fetch(url + "/workflows/" + encodeURIComponent(id), {
        headers: { "X-N8N-API-KEY": process.env.N8N_API_KEY }, redirect: "error",
        signal: AbortSignal.timeout(15000)
    })
    if (!res.ok) throw new Error("Falha ao ler " + id + ": HTTP " + res.status)
    return res.json()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const dir = process.env.GD_MIDIAS || join(homedir(), "Documents/Dev/Tráfego/GD/Criativos/2027-01/atendimento")
    const fluxos = await preparar({ dir, ler: lerFluxo })
    for (const { name, nodes } of fluxos) console.log("Validado em memória:", name, nodes.length, "nós alterados")
    if (process.argv[2]) {
        await writeFile(process.argv[2], JSON.stringify(fluxos, null, 2), { mode: 0o600, flag: "wx" })
    }
    console.log("Nenhum fluxo foi gravado, publicado ou executado.")
}
