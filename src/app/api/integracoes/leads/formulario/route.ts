import { NextResponse } from "next/server"
import { z } from "zod"

import { formularioSchema } from "@/services/leads/formulario"
import { conversoesPagina, formulariosSemConversa, registrarFormulario } from "@/services/leads/formulario-repo"
import { tokenValido } from "@/services/leads/leads-captura"

// Pedido de orçamento da página de anúncio. Quem chama é o servidor da página,
// nunca o navegador. O token dela (LP_API_TOKEN) só grava aqui: não lê lead.
export const dynamic = "force-dynamic"

const naoAutorizado = () => NextResponse.json({ error: "unauthorized" }, { status: 401 })

export async function POST(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LP_API_TOKEN)) return naoAutorizado()

  const parsed = formularioSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const resultado = await registrarFormulario(parsed.data)
  return NextResponse.json(resultado, { status: resultado.gravado ? 201 : 200 })
}

const filaSchema = z.object({
  reativacoes: z.enum(["0", "1"]).optional().transform(v => v === "1"),
  minutos: z.coerce.number().int().min(0).max(1440).default(5),
  horas: z.coerce.number().int().min(1).max(168).default(24),
})

/** Pedidos sem conversa aberta, para o n8n (LEADS_API_TOKEN). */
export async function GET(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) return naoAutorizado()

  if (new URL(req.url).searchParams.get("conversoes") === "1") {
    return NextResponse.json({ conversoes: await conversoesPagina() }, { headers: { "Cache-Control": "no-store" } })
  }

  const parsed = filaSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if (!parsed.success) {
    return NextResponse.json({ error: "parâmetros inválidos", detalhes: parsed.error.issues }, { status: 400 })
  }
  return NextResponse.json({ formularios: await formulariosSemConversa(parsed.data) })
}
