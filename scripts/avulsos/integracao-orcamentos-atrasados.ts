/**
 * Teste de integração da fila de orçamentos atrasados num banco VAZIO de teste
 * com todas as migrações. Recusa rodar se o nome do banco não tiver "teste".
 *
 *   DATABASE_URL=.../gd_teste_xxx npx tsx scripts/avulsos/integracao-orcamentos-atrasados.ts
 */
import assert from "node:assert/strict"

import prisma from "../../src/lib/prisma"
import { orcamentosAtrasados } from "../../src/services/leads/orcamentos-atrasados"

const h = (horas: number) => new Date(Date.now() - horas * 3600e3)

async function lead(conv: number, nome: string) {
  return prisma.lead.create({ data: { telefone: `55859000${conv}`, chatwoot_conversation_id: conv, nome } })
}
async function evento(lead_id: number, tipo: string, horasAtras: number, dados?: object) {
  await prisma.lead_evento.create({ data: { lead_id, tipo, origem: "teste", ocorrido_em: h(horasAtras), dados } })
}

async function main() {
  const banco = new URL(process.env.DATABASE_URL ?? "").pathname
  if (!banco.includes("teste")) throw new Error(`banco ${banco} não é de teste`)

  const atrasado = await lead(1001, "Atrasado")
  await evento(atrasado.id, "DADOS_COLETADOS", 13, { modo: "whatsapp" })

  const recente = await lead(1002, "Recente")
  await evento(recente.id, "DADOS_COLETADOS", 5, { modo: "whatsapp" })

  const comOrcamento = await lead(1003, "Com orçamento")
  await evento(comOrcamento.id, "DADOS_COLETADOS", 20, { modo: "whatsapp" })
  await evento(comOrcamento.id, "ORCAMENTO_CRIADO", 10)

  const comProposta = await lead(1004, "Com proposta")
  await evento(comProposta.id, "DADOS_COLETADOS", 20, { modo: "whatsapp" })
  await evento(comProposta.id, "PROPOSTA_ENVIADA", 2)

  const visita = await lead(1005, "Visita")
  await evento(visita.id, "DADOS_COLETADOS", 20, { modo: "visita" })

  const avisadoAgora = await lead(1006, "Avisado agora")
  await evento(avisadoAgora.id, "DADOS_COLETADOS", 30, { modo: "whatsapp" })
  await evento(avisadoAgora.id, "AVISO_EQUIPE", 3)

  const avisadoOntem = await lead(1007, "Avisado ontem")
  await evento(avisadoOntem.id, "DADOS_COLETADOS", 40, { modo: "whatsapp" })
  await evento(avisadoOntem.id, "AVISO_EQUIPE", 26)

  const velho = await lead(1008, "Velho")
  await evento(velho.id, "DADOS_COLETADOS", 24 * 8, { modo: "whatsapp" })

  const perdido = await lead(1009, "Perdido")
  await prisma.lead.update({ where: { id: perdido.id }, data: { status: "PERDIDO" } })
  await evento(perdido.id, "DADOS_COLETADOS", 20, { modo: "whatsapp" })

  // Orçamento antigo (antes dos dados novos) não conta: o cliente voltou e pediu outro.
  const voltou = await lead(1010, "Voltou")
  await evento(voltou.id, "ORCAMENTO_CRIADO", 24 * 5)
  await evento(voltou.id, "DADOS_COLETADOS", 15, { modo: "whatsapp" })

  const lista = await orcamentosAtrasados()
  assert.deepEqual(
    lista.map((l) => l.nome),
    ["Avisado ontem", "Voltou", "Atrasado"]
  )
  const a = lista.find((l) => l.nome === "Atrasado")!
  assert.equal(a.conversation_id, 1001)
  assert.equal(a.horas_esperando, 13)
  assert.equal(a.ultimo_aviso_em, null)
  assert.ok(lista.find((l) => l.nome === "Avisado ontem")!.ultimo_aviso_em instanceof Date)

  // Limite menor pega o recente; intervalo de aviso maior tira o avisado ontem.
  const seis = await orcamentosAtrasados({ horas: 4, intervaloAvisoHoras: 48, maxDias: 7 })
  assert.deepEqual(seis.map((l) => l.nome), ["Voltou", "Atrasado", "Recente"])

  console.log("integracao-orcamentos-atrasados: ok")
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
