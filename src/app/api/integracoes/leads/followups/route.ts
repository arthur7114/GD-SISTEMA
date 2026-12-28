import { NextResponse } from "next/server"

import prisma from "@/lib/prisma"
import { proximoFollowup } from "@/services/leads/followups"
import { tokenValido } from "@/services/leads/leads-captura"
import { followupsVencidos } from "@/services/leads/followups-repo"

// Follow-ups de fechamento e da equipe vencidos agora, para o fluxo do n8n.
// Depois de mandar, o n8n grava LEMBRETE_ENVIADO (ou FOLLOWUP_PULADO quando a
// IA decide não mandar) em /api/integracoes/leads/eventos, com dados.motivo.
export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  // Revalidação depois da espera do n8n. Não autorizar lotes incompletos.
  const params = new URL(req.url).searchParams
  if (params.has("conversa")) {
    const conversa = Number(params.get("conversa"))
    if (!Number.isSafeInteger(conversa) || conversa <= 0 || conversa > 2147483647) {
      return NextResponse.json({ permitido: false }, { status: 400 })
    }
    const lead = await prisma.lead.findUnique({
      where: { chatwoot_conversation_id: conversa },
      select: { id: true, status: true, eventos: {
        orderBy: { id: "asc" }, select: { tipo: true, ocorrido_em: true, dados: true },
      } },
    })
    if (!lead) return NextResponse.json({ conversa, permitido: false })
    if (params.get("motivo") === "medidas") {
      const permitido = ["NOVO", "EM_ATENDIMENTO"].includes(lead.status) && !lead.eventos.some(e =>
        ["ORCAMENTO_CRIADO", "PROPOSTA_ENVIADA", "PROPOSTA_PENDENTE", "DADOS_COLETADOS",
          "VISITA_AGENDADA", "AGUARDANDO_FECHAMENTO", "RECUPERADO", "PERDIDO", "IA_PAUSADA",
          "CONTRATO_ASSINADO", "CONTRATO_ENVIADO", "PROXIMA_ACAO"].includes(e.tipo))
      return NextResponse.json({ conversa, permitido })
    }
    const atual = proximoFollowup(lead.status, lead.eventos, new Date())
    return NextResponse.json({ conversa, permitido: !!atual, lead_id: lead.id, motivo: atual?.motivo, etapa: atual?.etapa })
  }
  const itens = await followupsVencidos()
  return NextResponse.json({ total: itens.length, itens })
}
