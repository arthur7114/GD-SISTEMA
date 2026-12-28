import { NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { nomeUtil, origemInicial, tokenValido, variantesTelefone } from "@/services/leads/leads-captura"
import { espelhoSchema, triagemEspelho } from "@/services/leads/espelho"
import { comTravaDoTelefone } from "@/services/leads/leads-repo"

export const dynamic = "force-dynamic"
const autorizado = (req: Request) => tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)
const negar = () => NextResponse.json({ error: "unauthorized" }, { status: 401 })

// O agendamento diário registra só contagens e IDs internos. Não retorna telefone ou texto.
export async function GET(req: Request) {
  if (!autorizado(req)) return negar()
  const pendentes = await prisma.lead.findMany({
    where: { origem: "ANUNCIO", chatwoot_conversation_id: null, primeiro_contato_em: {
      gte: new Date(Date.now() - 90 * 86400000), lt: new Date(Date.now() - 3600000),
    } },
    select: { id: true }, orderBy: { id: "desc" },
  })
  const [auditoria] = await prisma.$queryRaw<Array<Record<string, number>>>`
    WITH recentes AS (
      SELECT o.*, b.id AS obra_id FROM orcamento o
      LEFT JOIN obras b ON b.orcamento_id = o.id
      WHERE o.data_criacao >= (now() AT TIME ZONE 'America/Fortaleza') - interval '90 days'
        AND NOT o.excluido
    )
    SELECT count(*) FILTER (WHERE lead_id IS NULL)::int AS orcamentos_sem_lead,
      count(*) FILTER (WHERE obra_id IS NOT NULL AND lead_id IS NULL)::int AS obras_sem_lead,
      count(*) FILTER (WHERE (lancado_obra OR status='GANHO') AND obra_id IS NULL)::int AS ganhos_sem_obra,
      count(*) FILTER (WHERE obra_id IS NOT NULL AND (NOT lancado_obra OR status <> 'GANHO'))::int AS obras_sem_ganho,
      count(*) FILTER (WHERE obra_id IS NULL AND status = 'ABERTO'
        AND data_criacao < (now() AT TIME ZONE 'America/Fortaleza') - interval '24 hours'
        AND NOT EXISTS (SELECT 1 FROM lead_evento e WHERE e.orcamento_id = r.id
          AND e.tipo = 'PROPOSTA_ENVIADA'))::int AS orcamentos_sem_envio_24h,
      (SELECT count(*)::int FROM lead_evento e WHERE e.tipo IN ('PROPOSTA_ENVIADA','PROPOSTA_PENDENTE')
        AND e.ocorrido_em > now() - interval '90 days' AND e.orcamento_id IS NULL) AS propostas_sem_orcamento,
      (SELECT count(*)::int FROM lead_evento e WHERE e.tipo = 'OBRA_FECHADA'
        AND e.ocorrido_em > now() - interval '90 days'
        AND NOT EXISTS (SELECT 1 FROM obras b WHERE b.orcamento_id = e.orcamento_id)
        AND NOT EXISTS (SELECT 1 FROM lead_evento c WHERE c.tipo = 'OBRA_CANCELADA'
          AND c.orcamento_id = e.orcamento_id AND c.ocorrido_em >= e.ocorrido_em)) AS fechamentos_sem_baixa
    FROM recentes r
  `
  return NextResponse.json({ janela_dias: 90, ...auditoria, total: pendentes.length, sem_conversa: pendentes.map(l => l.id) })
}

// Reconciliação independente da IA. Não envia mensagens, altera status nem cria filas.
export async function POST(req: Request) {
  if (!autorizado(req)) return negar()
  const parsed = espelhoSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "espelho inválido" }, { status: 400 })
  const c = parsed.data
  const pacote = triagemEspelho(c)
  if (!pacote) return NextResponse.json({ ignorado: true })
  const { telefone, mensagens, anuncio, comercial } = pacote
  const telefones = variantesTelefone(telefone)
  const resultado = await comTravaDoTelefone(telefone, async tx => {
    let lead = await tx.lead.findUnique({ where: { chatwoot_conversation_id: c.conversation_id } })
    if (lead && (!telefones.includes(lead.telefone) || (lead.chatwoot_contact_id && lead.chatwoot_contact_id !== c.contact_id))) {
      return { revisar: "contato divergente" }
    }
    if (!lead) {
      if (+c.aberta < Date.now() - 86400000) return { revisar: "conversa anterior" }
      const candidatos = await tx.lead.findMany({
        where: { telefone: { in: telefones }, chatwoot_conversation_id: null,
          primeiro_contato_em: { gte: new Date(+c.aberta - 30 * 86400000) } },
        take: 2,
      })
      const avulso = candidatos[0]
      if (avulso) {
        if (candidatos.length !== 1 || (avulso.chatwoot_contact_id && avulso.chatwoot_contact_id !== c.contact_id)
          || avulso.origem !== "ANUNCIO" || Math.abs(+avulso.primeiro_contato_em - +c.aberta) > 3600000) {
          return { revisar: "vínculo não confirmado" }
        }
        lead = await tx.lead.update({
          where: { id: avulso.id, AND: { chatwoot_conversation_id: null } },
          data: { chatwoot_conversation_id: c.conversation_id, chatwoot_contact_id: c.contact_id,
            nome: avulso.nome || nomeUtil(c.nome) },
        })
      } else {
        if (!comercial) return { revisar: "sem sinal comercial" }
        const clientes = await tx.cliente.findMany({ where: { telefone_e164: { in: telefones } }, select: { id: true }, take: 2 })
        const cliente_id = clientes.length === 1 ? clientes[0].id : null
        const jaTeveObra = cliente_id != null && !!await tx.obras.findFirst({ where: { cliente_id }, select: { id: true } })
        lead = await tx.lead.create({ data: {
          telefone, nome: nomeUtil(c.nome), cliente_id, primeiro_contato_em: c.aberta,
          chatwoot_conversation_id: c.conversation_id, chatwoot_contact_id: c.contact_id,
          origem: origemInicial({ temAnuncio: !!anuncio, jaTeveObra }),
          anuncio_titulo: anuncio?.titulo, anuncio_post_url: anuncio?.postUrl,
        } })
      }
    }
    // Mesmas chaves usadas pelo webhook da IA, independentemente da ordem de chegada.
    const lead_id = lead.id
    const { count } = await tx.lead_evento.createMany({
      data: [
        { lead_id, tipo: "CONVERSA_ABERTA", origem: "chatwoot", ocorrido_em: c.aberta, chave_externa: `ia:${c.conversation_id}:aberta` },
        ...mensagens.map(m => ({ lead_id, tipo: "CLIENTE_RESPONDEU", origem: "chatwoot", ocorrido_em: m.hora, chave_externa: `ia:msg:${m.id}` })),
      ], skipDuplicates: true,
    })
    return { lead_id, eventos: count }
  })
  return NextResponse.json(resultado)
}
