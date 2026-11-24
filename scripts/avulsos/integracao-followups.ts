/**
 * Teste de integração da consulta de follow-ups num banco VAZIO de teste.
 *   DATABASE_URL=.../gd_teste_xxx npx tsx scripts/avulsos/integracao-followups.ts
 */
import assert from "node:assert/strict"

import prisma from "../../src/lib/prisma"
import { followupsVencidos } from "../../src/services/leads/followups-repo"

const h = (horas: number) => new Date(Date.now() - horas * 3600e3)

async function main() {
  const banco = new URL(process.env.DATABASE_URL ?? "").pathname
  if (!banco.includes("teste")) throw new Error(`banco ${banco} não é de teste`)

  const criar = async (conv: number, nome: string, eventos: Array<[string, number, object?]>, status: "ORCAMENTO" | "GANHO" | "EM_ATENDIMENTO" = "ORCAMENTO") => {
    const l = await prisma.lead.create({ data: { telefone: `55859100${conv}`, chatwoot_conversation_id: conv, nome, status } })
    for (const [tipo, horas, dados] of eventos) {
      await prisma.lead_evento.create({ data: { lead_id: l.id, tipo, origem: "teste", ocorrido_em: h(horas), dados } })
    }
  }
  await criar(2001, "Proposta 3 dias", [["PROPOSTA_ENVIADA", 72]])
  await criar(2002, "Proposta ontem", [["PROPOSTA_ENVIADA", 20]])
  await criar(2003, "Ganho", [["PROPOSTA_ENVIADA", 72]], "GANHO")
  await criar(2004, "Equipe 2 dias", [["IA_PAUSADA", 48, { motivo: "equipe_assumiu" }]], "EM_ATENDIMENTO")
  await criar(2005, "Proposta velha", [["PROPOSTA_ENVIADA", 24 * 40]])
  // Sem conversa do Chatwoot: não entra.
  const semConversa = await prisma.lead.create({ data: { telefone: "5585910099", status: "ORCAMENTO" } })
  await prisma.lead_evento.create({ data: { lead_id: semConversa.id, tipo: "PROPOSTA_ENVIADA", origem: "teste", ocorrido_em: h(72) } })

  const lista = await followupsVencidos()
  assert.deepEqual(lista.map((f) => [f.nome, f.motivo, f.etapa]), [
    ["Proposta 3 dias", "fechamento", 1],
    ["Equipe 2 dias", "equipe", 1],
  ])
  assert.equal(lista[0].conversation_id, 2001)
  console.log("integracao-followups: ok")
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
