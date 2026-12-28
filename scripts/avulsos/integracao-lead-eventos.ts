/**
 * Teste de integração do lead_evento num banco VAZIO de teste, com todas as
 * migrações aplicadas. Recusa rodar se o nome do banco não tiver "teste".
 *
 *   DATABASE_URL=.../gd_teste_xxx npx tsx scripts/avulsos/integracao-lead-eventos.ts
 */
import assert from "node:assert/strict"

import prisma from "../../src/lib/prisma"
import {
  ligarOrcamentoAoLead,
  registrarEventoDeIntegracao,
  registrarObraFechada,
} from "../../src/services/leads/lead-eventos-repo"

async function main() {
  const banco = new URL(process.env.DATABASE_URL ?? "").pathname
  if (!banco.includes("teste")) throw new Error(`banco ${banco} não é de teste`)

  // Telefone normalizado pelo gatilho do banco, inclusive em INSERT cru.
  const [{ id: clienteId }] = await prisma.$queryRaw<{ id: number }[]>`
    INSERT INTO cliente (nome, telefone) VALUES ('Cliente Teste', '(85) 98600-7654') RETURNING id`
  let cli = await prisma.cliente.findUniqueOrThrow({ where: { id: clienteId } })
  assert.equal(cli.telefone_e164, "5585986007654")
  await prisma.cliente.update({ where: { id: clienteId }, data: { telefone: "85 3222-1111" } })
  cli = await prisma.cliente.findUniqueOrThrow({ where: { id: clienteId } })
  assert.equal(cli.telefone_e164, "558532221111")
  await prisma.cliente.update({ where: { id: clienteId }, data: { telefone: "(85) 98600-7654" } })

  // Lead do WhatsApp sem cliente ligado (chegou antes do cadastro), número sem o 9.
  const lead = await prisma.lead.create({
    data: { telefone: "558586007654", chatwoot_conversation_id: 9001, primeiro_contato_em: new Date(Date.now() - 86400000) },
  })
  // Lead antigo do mesmo telefone, fora da janela: não pode ser o escolhido.
  await prisma.lead.create({
    data: { telefone: "5585986007654", chatwoot_conversation_id: 9000, primeiro_contato_em: new Date("2025-01-01") },
  })

  // Eventos do n8n: grava, ignora repetido, avança status, recusa conversa desconhecida.
  const e1 = await registrarEventoDeIntegracao({
    conversation_id: 9001, tipo: "DADOS_COLETADOS", origem: "ia", chave_externa: "ia:9001:dados",
  })
  assert.deepEqual(e1, { ok: true, lead_id: lead.id, gravado: true })
  const e1b = await registrarEventoDeIntegracao({
    conversation_id: 9001, tipo: "DADOS_COLETADOS", origem: "ia", chave_externa: "ia:9001:dados",
  })
  assert.deepEqual(e1b, { ok: true, lead_id: lead.id, gravado: false })
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status, "EM_ATENDIMENTO")
  assert.deepEqual(await registrarEventoDeIntegracao({ conversation_id: 1, tipo: "IA_PAUSADA", origem: "ia" }), {
    ok: false, erro: "lead não encontrado",
  })

  // Orçamento salvo no GD liga ao lead pelo telefone e grava ORCAMENTO_CRIADO.
  const orc = await prisma.orcamento.create({ data: { cliente_id: clienteId, titulo: "Teste lead_evento" } })
  assert.equal(await ligarOrcamentoAoLead(orc.id), lead.id)
  assert.equal(await ligarOrcamentoAoLead(orc.id), lead.id) // de novo: sem evento duplicado
  const orcLigado = await prisma.orcamento.findUniqueOrThrow({ where: { id: orc.id } })
  assert.equal(orcLigado.lead_id, lead.id)
  let l = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })
  assert.equal(l.cliente_id, clienteId)
  assert.equal(l.status, "ORCAMENTO")

  // Lembrete não volta o status.
  await registrarEventoDeIntegracao({ conversation_id: 9001, tipo: "LEMBRETE_ENVIADO", origem: "followup", dados: { motivo: "fechamento", etapa: 1 } })
  l = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })
  assert.equal(l.status, "ORCAMENTO")

  // Orçamento de outro lead não entra.
  const outro = await prisma.lead.create({ data: { telefone: "5585900000000", chatwoot_conversation_id: 9002 } })
  assert.deepEqual(
    await registrarEventoDeIntegracao({ lead_id: outro.id, tipo: "PROPOSTA_ENVIADA", origem: "pos_orcamento", orcamento_id: orc.id }),
    { ok: false, erro: "orçamento não é deste lead" }
  )

  const perfil=await prisma.role.upsert({where:{name:"VENDEDOR"},create:{name:"VENDEDOR",label:"Vendedor"},update:{}})
  const vendedor=await prisma.user.create({data:{name:"Teste",email:"teste-comercial@example.invalid",password_hash:"!",roles:{create:{role_id:perfil.id}}}})
  // Obra lançada: orçamento GANHO, lead GANHO, OBRA_FECHADA uma vez só.
  assert.equal(await registrarObraFechada(555, orc.id,"INDICACAO",vendedor.id,vendedor.id), lead.id)
  assert.equal(await registrarObraFechada(555, orc.id,"INDICACAO",vendedor.id,vendedor.id), lead.id)
  assert.equal((await prisma.orcamento.findUniqueOrThrow({ where: { id: orc.id } })).status, "GANHO")
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status, "GANHO")

  const eventos = await prisma.lead_evento.findMany({ where: { lead_id: lead.id }, orderBy: { id: "asc" } })
  assert.deepEqual(
    eventos.map((e) => e.tipo),
    ["DADOS_COLETADOS", "ORCAMENTO_CRIADO", "LEMBRETE_ENVIADO", "ORIGEM_CORRIGIDA", "OBRA_FECHADA"]
  )
  assert.equal(eventos.find((e) => e.tipo === "ORCAMENTO_CRIADO")?.orcamento_id, orc.id)

  // Orçamento sem lead possível: não liga e não quebra.
  const [{ id: semLead }] = await prisma.$queryRaw<{ id: number }[]>`
    INSERT INTO cliente (nome, telefone) VALUES ('Sem Lead', '85 99999-0000') RETURNING id`
  const orc2 = await prisma.orcamento.create({ data: { cliente_id: semLead, titulo: "Teste sem lead" } })
  assert.equal(await ligarOrcamentoAoLead(orc2.id), null)

  console.log("integracao-lead-eventos: ok")
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
