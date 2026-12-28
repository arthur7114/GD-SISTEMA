import { randomUUID } from "node:crypto"
import assert from "node:assert/strict"

// A função também roda no Code do n8n. Não depende do processo que gera a revisão.
export function motivoDePausa(historico) {
    let motivo = ""
    for (const linha of String(historico || "").split(/\n(?=(?:CLIENTE|GD):)/i)) {
        if (!/^CLIENTE:/i.test(linha)) continue
        const texto = linha.slice(8).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
        if (/\b(desisti|nao tenho (mais )?interesse|nao quero( mais)?$|nao quero (mais )?(seguir|continuar|fazer a obra|receber mensagens|receber contato)|nao estou interessad[oa]|nao entre em contato|nao (me )?(procure|mande mais|chame mais)|ja fechei com outr[oa])\b/.test(texto)) {
            motivo = "cliente recusou ou pediu para encerrar"
        } else if (/\b(sem (dinheiro|condicoes financeiras|verba|grana)|nao (tenho|estou com|to com) (o )?(dinheiro|grana|verba|condicoes)|fora do meu orcamento|nao vou conseguir fazer agora)\b/.test(texto)) {
            motivo = "cliente sem disponibilidade financeira"
        } else if (/\b(te procuro|eu (te |vos |lhes )?(chamo|procuro|entro em contato) depois|vou esperar passar|darei um retorno em|retomo em|vamos retomar (em|depois)|eu volto a falar|quando (eu )?puder (eu )?te (chamo|procuro)|deixar (pra|para) (depois|o ano|o mes|mais (tarde|adiante)))\b/.test(texto)) {
            motivo = "cliente preferiu retomar por iniciativa própria"
        } else if (/\b(espos[oa]|marido|mulher|filh[oa]|irma[oa]|pai|mae|soci[oa]) (ja )?(esta|ta|entrou|falou|conversou|entrou em contato|tratou|resolveu|acertou|combinou) (em contato|falando|conversando|tratando|com voces|com vcs|com a equipe)\b/.test(texto)
            || /\b(ja (estou|to|estamos) (em contato|falando|tratando) (com voces|com vcs|com a equipe|por outro)|por outro (telefone|numero|whatsapp)|ja (veio|vaio|vieram) (ate )?aqui|visita ja (foi )?(feita|realizada|agendada))\b/.test(texto)) {
            motivo = "atendimento em andamento por outro contato ou visita"
        } else if (/\b(quero (retomar|seguir com|dar continuidade|fechar|contratar)|podemos retomar|vamos fechar|pode me chamar agora)\b/.test(texto)) {
            motivo = ""
        }
    }
    return motivo
}

const regra = `
Regra prioritária, inclusive após o prazo de ESPERAR. Responda PULAR e um motivo curto quando o cliente recusou, está sem dinheiro, deixou o projeto para outra época, prefere voltar por iniciativa própria, já é atendido por outro contato (inclusive familiar) ou a visita já aconteceu. Não cobre fotos, dados ou medidas nesses casos. Um agradecimento posterior não desfaz a pausa. Diferencie uma retomada explícita do projeto, uma simples promessa de enviar medidas mais tarde e uma pergunta sobre pagamento.`

export function conferirAntesDeEnviar(c, lote) {
    const todas = lote?.payload
    if (!Array.isArray(todas) || !todas.length || todas.some(m => String(m.conversation_id) !== String(c.conv))) {
        return { pendente: true }
    }
    const mensagens = todas.filter(m => !m.private && [0, 1, "incoming", "outgoing"].includes(m.message_type))
    if (!Number.isFinite(c.inicioLeitura) || !mensagens.length || mensagens.some(m => !Number(m.created_at) || Number(m.created_at) >= c.inicioLeitura)) {
        // Nova atividade enquanto o modelo escrevia ou durante a pausa. A próxima rodada relê tudo.
        return { pendente: true }
    }
    const cliente = mensagens.filter(m => [0, "incoming"].includes(m.message_type))
        .map(m => "CLIENTE: " + String(m.content || "").replace(/\s+/g, " ")).join("\n")
    return { motivo: motivoDePausa(cliente) || motivoDePausa(c.historico) }
}

function no(fluxo, nome) {
    const n = fluxo.nodes.find(n => n.name === nome)
    assert(n, "Nó ausente: " + nome)
    return n
}

function substituir(n, antes, depois) {
    assert(n.parameters.jsCode.includes(antes), "Código inesperado em " + n.name)
    n.parameters.jsCode = n.parameters.jsCode.replace(antes, () => depois)
}

const destino = node => ({ main: [[{ node, type: "main", index: 0 }]] })

export function pausas(medidas, fechamento) {
    const modelo = no(fechamento, "Mensagens da conversa")
    assert(modelo.credentials?.chatwootApi)
    for (const fluxo of [medidas, fechamento]) {
        const medir = fluxo === medidas
        const redacao = no(fluxo, medir ? "Escreve o lembrete" : "Escreve o follow-up")
        const prompt = redacao.parameters.messages.messageValues[0]
        if (prompt.message.includes(regra)) continue
        prompt.message += "\n" + regra
        const fila = no(fluxo, "Quem está na hora")
        if (medir) substituir(fila, "$execution.mode === 'test'", "['test', 'manual'].includes($execution.mode)")
        const marca = medir ? "{ chave, conv," : "{ ...i, conv:"
        substituir(fila, marca, marca.replace("{ ", "{ inicioLeitura: Math.floor(Date.now() / 1000), "))

        // Mantém a pausa antes do envio, mas só registra o resultado após reler a conversa.
        const pausa = no(fluxo, "Pausa aleatória")
        pausa.parameters.amount = "={{ ['manual', 'test'].includes($execution.mode) ? 1 : 30 + Math.floor(Math.random() * 270) }}"
        const preparo = no(fluxo, "Prepara o envio")
        const desvio = no(fluxo, medir ? "Manda, encerra ou só registra?" : "Manda ou registra?")
        const leitura = structuredClone(modelo)
        leitura.id = randomUUID()
        leitura.name = "Relê antes de enviar"
        const itens = medir ? "$('Junta o contexto').all()" : "$('Confere a conversa').all().filter(i => i.json.acao === 'lembrar')"
        assert(leitura.parameters.url.includes("$('Quem está na hora').item.json.conv"))
        leitura.parameters.url = leitura.parameters.url.replace("$('Quem está na hora').item.json.conv", () => itens + "[$itemIndex].json.conv")
        fluxo.nodes.push(leitura)
        const ligacoes = fluxo.connections
        assert.equal(ligacoes[desvio.name].main[0][0].node, pausa.name)
        ligacoes[desvio.name].main[0] = ligacoes[pausa.name].main[0]
        ligacoes[redacao.name] = destino(pausa.name)
        ligacoes[pausa.name] = destino(leitura.name)
        ligacoes[leitura.name] = destino(preparo.name)
        pausa.position = [redacao.position[0] + 40, redacao.position[1] - 300]
        leitura.position = [preparo.position[0], preparo.position[1] - 300]
        substituir(preparo, "const saidas = $input.all();", `${motivoDePausa}
${conferirAntesDeEnviar}
const saidas = $('Pausa aleatória').all();
const lotes = $input.all();
if (itens.length !== saidas.length || itens.length !== lotes.length) throw new Error('Lotes de follow-up desencontrados');`)
        substituir(preparo, "let t = String(bruto.text || '').trim();", `const revisao = conferirAntesDeEnviar(c, lotes[i].json);
  if (revisao.pendente) continue;
  let t = revisao.motivo ? 'PULAR: ' + revisao.motivo : String(bruto.text || '').trim();`)
    }
}
