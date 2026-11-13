import { NextResponse } from "next/server"

import { tokenValido } from "@/services/leads/leads-captura"
import { loteSchema } from "@/services/leads/lead-eventos"
import { registrarEventoDeIntegracao } from "@/services/leads/lead-eventos-repo"

// Eventos da linha do tempo do lead vindos do n8n (IA, lembretes, proposta,
// avaliação). Mesmo token da captura de leads (LEADS_API_TOKEN).
export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  let corpo: unknown
  try {
    corpo = await req.json()
  } catch {
    corpo = null
  }
  const parsed = loteSchema.safeParse(corpo)
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }

  const resultados = []
  for (const evento of parsed.data) {
    resultados.push(await registrarEventoDeIntegracao(evento))
  }

  // Um evento: o status diz o resultado. Lote: 200 com o resultado de cada um.
  if (resultados.length === 1) {
    const r = resultados[0]
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.erro === "lead não encontrado" ? 404 : 422 })
    return NextResponse.json(r, { status: r.gravado ? 201 : 200 })
  }
  return NextResponse.json({ resultados })
}
