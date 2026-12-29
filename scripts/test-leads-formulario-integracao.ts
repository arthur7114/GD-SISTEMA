// Rota do formulário e ligação com a conversa, num banco local descartável.
// DATABASE_URL=postgresql://...@127.0.0.1:<porta>/gd_teste_lp npm run test:leads-formulario-integracao
import assert from "node:assert/strict"

const url = new URL(process.env.DATABASE_URL ?? "")
if (url.hostname !== "127.0.0.1" || !url.pathname.startsWith("/gd_teste")) {
  throw new Error("Este teste apaga leads. Use um banco local chamado gd_teste*.")
}
process.env.LP_API_TOKEN = "token-da-pagina"
process.env.LEADS_API_TOKEN = "token-do-n8n"

async function main() {
  const { default: prisma } = await import("../src/lib/prisma")
  const formulario = await import("../src/app/api/integracoes/leads/formulario/route")
  const leads = await import("../src/app/api/integracoes/leads/route")

  const chama = async (fn: (r: Request) => Promise<Response>, corpo: unknown, token: string) => {
    const r = await fn(
      new Request("http://local/", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify(corpo),
      }),
    )
    return { status: r.status, corpo: await r.json() }
  }
  let n = 0
  const pedido = (extra: object = {}) => ({
    event_id: `gd-teste-${++n}`,
    codigo: "L2AR",
    nome: "Ana",
    whatsapp: "5585999990001",
    tipo: "Garagem",
    cidade: "caucaia",
    prazo: "mes",
    largura: 4,
    comprimento: 6,
    ad_id: "120210000000000001",
    ...extra,
  })
  const envia = (p: unknown, token = "token-da-pagina") => chama(formulario.POST, p, token)
  const conversa = (c: object) => chama(leads.POST, c, "token-do-n8n")
  const fila = async (q = "", token = "token-do-n8n") => {
    const r = await formulario.GET(new Request(`http://local/?${q}`, { headers: { authorization: `Bearer ${token}` } }))
    return { status: r.status, corpo: await r.json() }
  }
  const limpa = () => prisma.lead.deleteMany({})

  await limpa()
  if (!(await prisma.cidades.findFirst({ where: { nome: "Caucaia" } }))) {
    await prisma.cidades.create({ data: { nome: "Caucaia" } })
  }

  // Cada token abre só a sua parte.
  assert.equal((await envia(pedido(), "token-do-n8n")).status, 401)
  assert.equal((await fila("", "token-da-pagina")).status, 401)
  assert.equal((await envia({})).status, 400)
  assert.equal(await prisma.lead.count(), 0)

  // Pedido novo cria o lead; o mesmo envio de novo não duplica, nem em paralelo.
  const p1 = pedido()
  const [a, b] = await Promise.all([envia(p1), envia(p1)])
  assert.deepEqual([a.status, b.status].sort(), [200, 201])
  assert.equal(a.corpo.lead_id, b.corpo.lead_id)
  const l1 = await prisma.lead.findFirstOrThrow({ include: { cidade: true, eventos: true } })
  assert.equal(await prisma.lead.count(), 1)
  assert.equal(l1.origem, "ANUNCIO")
  assert.equal(l1.meta_ad_id, "120210000000000001")
  assert.equal(l1.cidade?.nome, "Caucaia")
  assert.equal(l1.eventos.length, 1)
  assert.equal(l1.status, "NOVO")

  // Fila da primeira mensagem: respeita a espera e mostra uma linha por pessoa.
  assert.equal((await fila("minutos=5")).corpo.formularios.length, 0)
  await envia(pedido({ largura: 5 }))
  const f = (await fila("minutos=0")).corpo.formularios
  assert.equal(f.length, 1)
  assert.equal(f[0].pedido.largura, 5)
  assert.equal(await prisma.lead.count(), 1)

  // A conversa abre com o mesmo telefone (sem o 9): liga e sai da fila.
  const c1 = await conversa({ conversation_id: 9001, telefone: "558599990001", nome: "Ana S", mensagem: "oi" })
  assert.equal(c1.corpo.lead_id, l1.id)
  assert.equal(c1.corpo.criado, false)
  assert.equal((await fila("minutos=0")).corpo.formularios.length, 0)
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l1.id } })).telefone, "5585999990001")

  const eventos = await import("../src/app/api/integracoes/leads/eventos/route")
  const pacote = [
    { conversation_id: 9001, origem: "ia", tipo: "CONVERSA_ABERTA", chave_externa: "ia:9001:aberta" },
    { conversation_id: 9001, origem: "ia", tipo: "CLIENTE_RESPONDEU", chave_externa: "ia:msg:8123" },
  ]
  const antes = await prisma.lead.findUniqueOrThrow({ where: { id: l1.id } })
  for (const gravado of [true, false]) {
    const r = await chama(eventos.POST, pacote, "token-do-n8n")
    assert.equal(r.status, 200)
    assert.deepEqual(r.corpo.resultados, pacote.map(() => ({ ok: true, lead_id: l1.id, gravado })))
  }
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l1.id } })).status, antes.status)

  // Conversa três dias depois do pedido ainda liga.
  await limpa()
  const tarde = (await envia(pedido())).corpo.lead_id
  const tresDias = new Date(Date.now() - 3 * 24 * 3600e3)
  await prisma.lead.update({ where: { id: tarde }, data: { created_at: tresDias, primeiro_contato_em: tresDias } })
  assert.equal((await conversa({ conversation_id: 9002, telefone: "5585999990001", mensagem: "oi" })).corpo.lead_id, tarde)

  // Escreveu de outro número, com o código: liga e passa a valer o número da conversa.
  await limpa()
  const outro = (await envia(pedido({ codigo: "K7PX" }))).corpo.lead_id
  const c3 = await conversa({ conversation_id: 9003, telefone: "5585988887777", mensagem: "Oi! Sou Ana.\nPedido K7PX" })
  assert.equal(c3.corpo.lead_id, outro)
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: outro } })).telefone, "5585988887777")

  // Contato antigo, com lead perdido na conversa: o pedido vai para ele e o avulso sai.
  await limpa()
  const antigo = await prisma.lead.create({
    data: { telefone: "5585999990001", chatwoot_conversation_id: 9004, status: "PERDIDO", created_at: new Date("2026-08-01") },
  })
  const avulso = (await envia(pedido({ ad_id: undefined }))).corpo.lead_id
  assert.notEqual(avulso, antigo.id)
  await conversa({ conversation_id: 9004, telefone: "5585999990001", mensagem: "voltei" })
  assert.equal(await prisma.lead.count(), 1)
  const juntado = await prisma.lead.findUniqueOrThrow({ where: { id: antigo.id }, include: { eventos: true, cidade: true } })
  assert.equal(juntado.eventos.length, 1)
  assert.equal(juntado.nome, "Ana")
  assert.equal(juntado.cidade?.nome, "Caucaia")

  // Atendimento aberto: o pedido completa, não troca o que já se sabia.
  await limpa()
  const aberto = await prisma.lead.create({
    data: { telefone: "5585999990001", nome: "Ana Maria", chatwoot_conversation_id: 9005, origem: "INDICACAO" },
  })
  assert.equal((await envia(pedido())).corpo.lead_id, aberto.id)
  const completo = await prisma.lead.findUniqueOrThrow({ where: { id: aberto.id } })
  assert.equal(completo.nome, "Ana Maria")
  assert.equal(completo.origem, "INDICACAO")
  await prisma.lead.update({ where: { id: aberto.id }, data: { primeiro_contato_em: new Date(Date.now() - 86400000) } })
  assert.equal((await fila("minutos=0")).corpo.formularios.length, 0)
  assert.equal((await fila("minutos=0&reativacoes=1")).corpo.formularios[0].conversa_anterior, 9005)
  assert.equal((await fila("conversoes=1", "token-da-pagina")).status, 401)
  assert.deepEqual((await fila("conversoes=1")).corpo.conversoes, [])

  // Fluxo de hoje, sem página: conversa cria um lead por conversa, como antes.
  await limpa()
  assert.equal((await conversa({ conversation_id: 9006, telefone: "5585977776666", mensagem: "oi" })).status, 201)
  assert.equal((await conversa({ conversation_id: 9006, telefone: "5585977776666", mensagem: "oi" })).status, 200)
  assert.equal(await prisma.lead.count(), 1)

  await limpa()
  await prisma.$disconnect()
  console.log("leads-formulario-integracao: ok")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
