import assert from "node:assert/strict"
import test from "node:test"
import { conferirAntesDeEnviar, motivoDePausa } from "./pausas.mjs"

test("pedido de pausa persiste após agradecimento ou resposta da equipe", () => {
    for (const texto of [
        "Não tenho dinheiro sobrando no momento, obrigado",
        "Está muito fora do meu orçamento!",
        "Não quero mais",
        "Desisti.",
        "Depois das festas te procuro",
        "Darei um retorno em janeiro",
        "Bom dia!\nMeu esposo já está em.contato com.vcs",
        "Minha mulher já falou com vocês",
        "O rapaz já.vaio até aqui",
        '[áudio: "Estou sem verba"]',
    ]) assert(motivoDePausa("CLIENTE: " + texto + "\nGD: Obrigado\nCLIENTE: 👍"), texto)
})

test("promessa de enviar medida, dúvida, nota fiscal e retomada não encerram a conversa", () => {
    for (const texto of [
        "Não quero nota fiscal",
        "Vou pedir para o meu filho medir",
        "Amanhã te mando as medidas",
        "Quais as formas de pagamento?",
        "Vou falar com o meu esposo",
        "Antes estava sem dinheiro\nCLIENTE: quero retomar",
    ]) assert.equal(motivoDePausa("GD: sem dinheiro\nCLIENTE: " + texto), "", texto)
})

test("a última leitura bloqueia troca de conversa, erro e atividade nova durante a pausa", () => {
    const c = { conv: "14", historico: "CLIENTE: Olá", inicioLeitura: 100 }
    const mensagem = { conversation_id: 14, message_type: 0, created_at: 99, content: "estou sem dinheiro" }
    const simular = valores => conferirAntesDeEnviar(c, { payload: [{ ...mensagem, ...valores }] })
    assert(simular({}).motivo)
    assert.equal(simular({ message_type: 1 }).motivo, "")
    assert(simular({ created_at: 100 }).pendente)
    assert(simular({ conversation_id: 15 }).pendente)
    assert(simular({ private: true }).pendente)
    assert(conferirAntesDeEnviar(c, { error: "timeout" }).pendente)
})
