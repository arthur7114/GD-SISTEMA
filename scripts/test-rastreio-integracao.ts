// Do anúncio à obra: rotas da página e do gasto, e as leituras do schema dados.
// DATABASE_URL=postgresql://...@127.0.0.1:<porta>/gd_teste_lp npm run test:rastreio-integracao
import assert from "node:assert/strict"

const url = new URL(process.env.DATABASE_URL ?? "")
if (url.hostname !== "127.0.0.1" || !url.pathname.startsWith("/gd_teste")) {
  throw new Error("Este teste apaga leads. Use um banco local chamado gd_teste*.")
}
process.env.LP_API_TOKEN = "token-da-pagina"
process.env.LEADS_API_TOKEN = "token-do-n8n"

const AD = "120210000000000001"
const H = 3600e3

async function main() {
  const { default: prisma } = await import("../src/lib/prisma")
  const pagina = await import("../src/app/api/integracoes/pagina/route")
  const gasto = await import("../src/app/api/integracoes/meta/gasto/route")
  const formulario = await import("../src/app/api/integracoes/leads/formulario/route")
  const eventos = await import("../src/app/api/integracoes/leads/eventos/route")

  const chama = async (fn: (r: Request) => Promise<Response>, corpo: unknown, token: string) => {
    const r = await fn(
      new Request("http://local/", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) }),
    )
    return { status: r.status, corpo: await r.json() }
  }
  const passo = (visita_id: string, tipo: string, dados = {}, token = "token-da-pagina") =>
    chama(pagina.POST, { visita_id, tipo, dados }, token)

  await prisma.lead.deleteMany({})
  await prisma.pagina_evento.deleteMany({})
  await prisma.meta_gasto_dia.deleteMany({})

  // Passos: token próprio, nome conhecido, uma vez por visita.
  assert.equal((await passo("visita-aaaa", "VISITA", {}, "token-do-n8n")).status, 401)
  assert.equal((await passo("visita-aaaa", "COMPROU")).status, 400)
  assert.equal((await passo("x", "VISITA")).status, 400)
  const rastro = { ad_id: AD, utm_content: "duas-casas", utm_term: "Instagram_Reels", aparelho: "celular" }
  assert.equal((await passo("visita-aaaa", "VISITA", rastro)).status, 201)
  assert.equal((await passo("visita-aaaa", "VISITA", rastro)).status, 200)
  for (const t of ["MEDIDA", "FORMULARIO", "TIPO", "CIDADE_PRAZO", "PEDIDO", "OBRIGADO", "WHATSAPP"]) {
    assert.equal((await passo("visita-aaaa", t)).status, 201, t)
  }
  await passo("visita-bbbb", "VISITA", rastro)

  // Gasto: a mesma linha de novo substitui.
  const linha = { dia: "2027-01-05", ad_id: AD, ad_nome: "LP | Duas casas", campanha_nome: "LP JAN27", gasto: "10.00", impressoes: "900", cliques: "20" }
  assert.equal((await chama(gasto.POST, { linhas: [linha] }, "token-da-pagina")).status, 401)
  assert.equal((await chama(gasto.POST, { linhas: [{ ...linha, dia: "ontem" }] }, "token-do-n8n")).status, 400)
  await chama(gasto.POST, { linhas: [linha] }, "token-do-n8n")
  assert.equal((await chama(gasto.POST, { linhas: [{ ...linha, gasto: 12.5 }] }, "token-do-n8n")).status, 200)
  assert.equal(await prisma.meta_gasto_dia.count(), 1)

  // Pedido ligado à visita.
  const pedido = await chama(
    formulario.POST,
    { event_id: "gd-rastreio-1", codigo: "L2AR", nome: "Ana", whatsapp: "5585999990001", tipo: "Garagem", cidade: "Caucaia", prazo: "mes", largura: 4, comprimento: 6, visita_id: "visita-aaaa", ...rastro },
    "token-da-pagina",
  )
  assert.equal(pedido.status, 201)
  const lead_id: number = pedido.corpo.lead_id

  // Conversa: primeira mensagem respondida em 2 h; etapa 1 sem resposta; etapa 2 leva ao orçamento.
  const t0 = Date.now() - 400 * H
  await prisma.lead_evento.updateMany({ where: { lead_id, tipo: "FORMULARIO_ENVIADO" }, data: { ocorrido_em: new Date(t0 - H / 10) } })
  const grava = (tipo: string, horas: number, dados = {}, origem = "followup") =>
    chama(eventos.POST, { lead_id, tipo, origem, ocorrido_em: new Date(t0 + horas * H).toISOString(), dados }, "token-do-n8n")
  await grava("LEMBRETE_ENVIADO", 0, { motivo: "primeira_mensagem", etapa: 1 }, "lp")
  await grava("CLIENTE_RESPONDEU", 2, {}, "ia")
  await grava("LEMBRETE_ENVIADO", 20, { motivo: "medidas", etapa: 1 })
  await grava("LEMBRETE_ENVIADO", 40, { motivo: "medidas", etapa: 2 })
  await grava("CLIENTE_RESPONDEU", 45, {}, "ia")
  await grava("DADOS_COLETADOS", 45, {}, "ia")
  await prisma.lead_evento.create({ data: { lead_id, tipo: "ORCAMENTO_CRIADO", origem: "gd", ocorrido_em: new Date(t0 + 50 * H) } })
  // Resposta depois de 24 h não conta para o follow-up.
  await grava("LEMBRETE_ENVIADO", 100, { motivo: "fechamento", etapa: 1 })
  await grava("CLIENTE_RESPONDEU", 180, {}, "ia")

  type Linha = Record<string, unknown>
  const le = (view: string) => prisma.$queryRawUnsafe<Linha[]>(`select * from dados.${view}`)

  const [lead] = await le("funil_lead")
  assert.equal(lead.canal, "pagina")
  assert.equal(lead.criativo, "LP | Duas casas")
  assert.equal(lead.posicionamento, "Instagram_Reels")
  assert.equal(lead.qualificado, true)
  assert.ok(lead.orcamento_em && lead.dados_em && !lead.obra_em)

  const resumo = Object.fromEntries((await le("followup_resumo")).map((r) => [`${r.motivo}${r.etapa}`, r]))
  assert.equal(Number(resumo.primeira_mensagem1.responderam), 1)
  assert.equal(Number(resumo.primeira_mensagem1.horas_mediana), 2)
  assert.equal(Number(resumo.medidas1.responderam), 0)
  assert.equal(Number(resumo.medidas1.orcaram), 0)
  assert.equal(Number(resumo.medidas2.responderam), 1)
  assert.equal(Number(resumo.medidas2.orcaram), 1)
  assert.equal(Number(resumo.fechamento1.responderam), 0)

  const visitas = Object.fromEntries((await le("pagina_visita")).map((r) => [String(r.visita_id), r]))
  assert.equal(visitas["visita-aaaa"].lead_id, lead_id)
  assert.ok(visitas["visita-aaaa"].orcamento_em)
  assert.equal(visitas["visita-aaaa"].whatsapp, true)
  assert.equal(visitas["visita-bbbb"].medida, false)
  assert.equal(visitas["visita-bbbb"].lead_id, null)

  const [criativo] = await le("criativo")
  assert.equal(Number(criativo.visitas), 2)
  assert.equal(Number(criativo.pedidos_pagina), 1)
  assert.equal(Number(criativo.orcados), 1)
  assert.equal(Number(criativo.custo_por_orcado), 12.5)

  // O que vai para os atributos da conversa.
  const { etapasDesde } = await import("../src/services/leads/funil-repo")
  await prisma.lead.update({ where: { id: lead_id }, data: { chatwoot_conversation_id: 1 } })
  const [etapa] = await etapasDesde(new Date(Date.now() - H))
  assert.deepEqual([etapa.canal, etapa.ad_id, etapa.anuncio, etapa.pedido], ["pagina", AD, "LP | Duas casas", "L2AR"])

  // Veio do anúncio do WhatsApp, já tinha orçamento, e depois pediu na página por outro anúncio.
  const AD_ZAP = "120210000000000009"
  const antigo = await prisma.lead.create({
    data: { telefone: "5585999990002", origem: "ANUNCIO", meta_ad_id: AD_ZAP, anuncio_titulo: "Peça seu orçamento", chatwoot_conversation_id: 2 },
  })
  await prisma.lead_evento.create({ data: { lead_id: antigo.id, tipo: "ORCAMENTO_CRIADO", origem: "gd", ocorrido_em: new Date(Date.now() - 48 * H) } })
  const segundo = await chama(
    formulario.POST,
    { event_id: "gd-rastreio-2", codigo: "M3BS", nome: "Bia", whatsapp: "5585999990002", tipo: "Pergolado", cidade: "Fortaleza", prazo: "mes", largura: 3, comprimento: 4, ...rastro },
    "token-da-pagina",
  )
  assert.equal(segundo.corpo.lead_id, antigo.id)
  const linhaDele = (await le("funil_lead")).find((l) => l.lead_id === antigo.id)!
  assert.deepEqual([linhaDele.canal, linhaDele.ad_id, linhaDele.criativo, linhaDele.orcamento_em], ["pagina", AD, "LP | Duas casas", null])
  const porAnuncio = Object.fromEntries((await le("criativo")).map((c) => [String(c.ad_id), c]))
  assert.equal(porAnuncio[AD_ZAP], undefined)
  assert.deepEqual([Number(porAnuncio[AD].pedidos_pagina), Number(porAnuncio[AD].orcados)], [2, 1])
  const noChat = (await etapasDesde(new Date(Date.now() - H))).find((e) => e.lead_id === antigo.id)!
  assert.deepEqual([noChat.canal, noChat.ad_id, noChat.anuncio], ["pagina", AD, "LP | Duas casas"])

  console.log("rastreio: ok")
  await prisma.$disconnect()
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
