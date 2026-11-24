import prisma from "@/lib/prisma"
import { proximoFollowup, REGRAS, type Followup } from "@/services/leads/followups"

export type FollowupDoLead = Followup & {
  lead_id: number
  conversation_id: number
  nome: string | null
}

const DIA = 24 * 3600e3

/** Leads com follow-up vencido agora, do mais antigo para o mais novo. */
export async function followupsVencidos(agora = new Date()): Promise<FollowupDoLead[]> {
  const maxDias = Math.max(...Object.values(REGRAS).map((r) => r.maxDias))
  const desde = new Date(agora.getTime() - maxDias * DIA)

  const leads = await prisma.lead.findMany({
    where: {
      chatwoot_conversation_id: { not: null },
      status: { notIn: ["GANHO", "PERDIDO"] },
      eventos: { some: { tipo: { in: ["PROPOSTA_ENVIADA", "IA_PAUSADA"] }, ocorrido_em: { gte: desde } } },
    },
    select: {
      id: true,
      nome: true,
      status: true,
      chatwoot_conversation_id: true,
      eventos: {
        where: { ocorrido_em: { gte: new Date(desde.getTime() - DIA) } },
        select: { tipo: true, ocorrido_em: true, dados: true },
      },
    },
  })

  const vencidos: FollowupDoLead[] = []
  for (const l of leads) {
    const f = proximoFollowup(l.status, l.eventos, agora)
    if (f) vencidos.push({ ...f, lead_id: l.id, conversation_id: l.chatwoot_conversation_id!, nome: l.nome })
  }
  return vencidos.sort((a, b) => a.ultima_atividade.getTime() - b.ultima_atividade.getTime())
}
