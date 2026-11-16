import { NextResponse } from "next/server"
import { z } from "zod"

import { etapasDesde } from "@/services/leads/funil-repo"
import { tokenValido } from "@/services/leads/leads-captura"

// Etapa do funil padrão de cada lead que mudou desde `desde`, para o n8n
// mover o card no kanban do Chatwoot. Mesmo token da captura (LEADS_API_TOKEN).
export const dynamic = "force-dynamic"

const MAX_DIAS = 120

const consultaSchema = z.object({
  desde: z.coerce.date().optional(),
  minutos: z.coerce.number().int().min(1).max(MAX_DIAS * 24 * 60).default(30),
})

export async function GET(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const parsed = consultaSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if (!parsed.success) {
    return NextResponse.json({ error: "parâmetros inválidos", detalhes: parsed.error.issues }, { status: 400 })
  }

  const limiteMin = Date.now() - MAX_DIAS * 24 * 60 * 60 * 1000
  const pedido = parsed.data.desde?.getTime() ?? Date.now() - parsed.data.minutos * 60 * 1000
  const itens = await etapasDesde(new Date(Math.max(pedido, limiteMin)))
  return NextResponse.json({ total: itens.length, itens })
}
