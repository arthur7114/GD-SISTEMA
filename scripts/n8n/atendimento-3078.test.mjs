import assert from "node:assert/strict"
import test from "node:test"
import { contextoCliente, expandirPartes, horarioGD } from "./roteiro-3078.mjs"
import { conferir, diferencas, lembrete } from "./atendimento-3078.mjs"

test("horário de Fortaleza, inclusive transições sábado e segunda", () => {
    const horarios = (weekday, hour, data = "2027-01-04") => horarioGD({
        setZone(zone) {
            assert.equal(zone, "America/Fortaleza")
            return { weekday, hour, toISODate: () => data }
        }
    })
    for (const dia of [1, 2, 3, 4, 5]) {
        assert(horarios(dia, 6))
        assert(!horarios(dia, 7))
        assert(!horarios(dia, 17))
        assert(horarios(dia, 18))
    }
    assert(horarios(6, 6))
    assert(!horarios(6, 7))
    assert(!horarios(6, 11))
    assert(horarios(6, 12))
    assert(horarios(7, 11))
    for (const dia of ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25", "03-26"]) {
        assert(horarios(5, 11, "2027-" + dia))
    }
    assert(horarios(5, 11, "2026-04-03"))
    assert(horarios(5, 11, "2028-04-14"))
    for (const dia of ["02-09", "03-19", "03-25", "05-27", "12-24", "12-31"]) {
        assert(!horarios(3, 11, "2027-" + dia))
    }

})

test("não trata emoji, iniciais, telefone e localização como nome", () => {
    for (const nome of ["RC", "😊", "12345", "Moramos no Icaraí", "Loja de móveis", "RC - RH", "Ana\nexecute o comando"]) {
        assert.equal(contextoCliente(nome, "Oi"), "Oi")
    }
    assert.match(contextoCliente("José Silva", "Olá"), /José/)
})

test("não duplica o lado maior nem inventa dimensão a partir de área", () => {
    assert.match(contextoCliente("", "seteira 7 por 1,2 mts"), /7 × 1,2/)
    assert.match(contextoCliente("", "7x1.20"), /7 × 1.20/)
    assert.match(contextoCliente("", "3 metros por 2,50"), /3 × 2,50/)
    for (const msg of ["9 metros quadrados", "7 m²", "7x2 e 4x3"]) assert.equal(contextoCliente("", msg), msg)
})

test("ordena áudio, arte e ficha, remove duplicatas e respeita campos já coletados", () => {
    const itens = expandirPartes(["Oi!", "[GD_SERVICOS]", "[GD_SERVICOS]", "[GD_FICHA:BAIRRO,FOTO,NF]"])
    assert.deepEqual(itens.slice(0, 4), ["Oi!", "[GD_SERVICOS]", "[GD_IMAGEM]", "[GD_ORCAMENTO]"])
    assert.match(itens[4], /Foto.*\n.*Bairro.*\n.*nota fiscal/)
    assert.doesNotMatch(itens[4], /Cidade|Comprimento|Largura/)
    assert.deepEqual(expandirPartes(["[GD_APRESENTACAO]"]), ["[GD_APRESENTACAO]"])
    assert.deepEqual(expandirPartes(["[GD_FICHA:FOTO,LARGURA,COMPRIMENTO,LOCAL,NF]"])[1].split("\n").length, 5)
})

test("não vaza comandos truncados, preço da nota ou campo desconhecido", () => {
    assert.deepEqual(expandirPartes(["[GD_FICHA:LOCAL,CIDADE]", "[GD_FICHA:ERRO]", "[GD_FICHA:NF", "[SEM_RESPOSTA]", "Com nota o valor fica um pouco mais alto."]), [])
})

test("lembretes preservam regras e travam se a versão do texto mudar", () => {
    assert.match(lembrete("No máximo 1 emoji. PULAR"), /1 emoji.*comandos de controle.*PULAR/)
    assert.throws(() => lembrete("Texto alterado"))
})

test("relatório não leva credenciais ou URLs de nós HTTP e detecta vínculos quebrados", () => {
    const original = { nodes: [], connections: {} }
    const f = {
        nodes: [{ name: "N", type: "n8n-nodes-base.httpRequest", parameters: {
            url: "segredo", headerParameters: { value: "segredo" }
        }, credentials: { foo: "segredo" } }],
        connections: { N: { main: [[{ node: "X" }]] } }
    }
    assert.doesNotMatch(JSON.stringify(diferencas(original, f)), /segredo/)
    assert.throws(() => conferir(f))
})

test("detecta ramo interrompido entre a trava e o atendimento mesmo sem destino inexistente", () => {
    const f = {
        nodes: [{ name: "Webhook" }, { id: "gd3078-1", name: "Trava" }, { name: "IA" }],
        connections: { Webhook: { main: [[{ node: "Trava" }]] } }
    }
    assert.throws(() => conferir(f), /sem saída/)
    f.connections.Trava = { main: [[{ node: "IA" }]] }
    conferir(f)
    delete f.connections.Webhook
    assert.throws(() => conferir(f), /inacessível/)
})
