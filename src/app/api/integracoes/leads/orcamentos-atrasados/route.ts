import { NextResponse } from "next/server"
import { z } from "zod"

import { tokenValido } from "@/services/leads/leads-captura"
import { OPCOES_PADRAO, orcamentosAtrasados } from "@/services/leads/orcamentos-atrasados"

// Lista para o aviso do n8n: leads com dados coletados pela IA há mais de N
// horas e sem orçamento nem proposta. Já tira quem foi avisado há pouco.
// Depois de avisar, o n8n grava AVISO_EQUIPE em /api/integracoes/leads/eventos.
export const dynamic = "force-dynamic"

const consultaSchema = z.object({
  horas: z.coerce.number().int().min(1).max(168).default(OPCOES_PADRAO.horas),
  intervalo_aviso_horas: z.coerce.number().int().min(1).max(168).default(OPCOES_PADRAO.intervaloAvisoHoras),
  max_dias: z.coerce.number().int().min(1).max(60).default(OPCOES_PADRAO.maxDias),
})

export async function GET(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const params = Object.fromEntries(new URL(req.url).searchParams)
  const parsed = consultaSchema.safeParse(params)
  if (!parsed.success) {
    return NextResponse.json({ error: "parâmetros inválidos", detalhes: parsed.error.issues }, { status: 400 })
  }
  const q = parsed.data
  const itens = await orcamentosAtrasados({
    horas: q.horas,
    intervaloAvisoHoras: q.intervalo_aviso_horas,
    maxDias: q.max_dias,
  })
  return NextResponse.json({ total: itens.length, itens })
}
