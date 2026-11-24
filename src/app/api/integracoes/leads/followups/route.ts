import { NextResponse } from "next/server"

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
  const itens = await followupsVencidos()
  return NextResponse.json({ total: itens.length, itens })
}
