import { NextResponse } from "next/server"

import prisma from "@/lib/prisma"
import { tokenValido } from "@/services/leads/leads-captura"
import { passoSchema } from "@/services/leads/pagina"

// Passo da visita na página de orçamento. Quem chama é o servidor da página
// (LP_API_TOKEN), nunca o navegador. O mesmo passo repetido grava uma vez.
export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LP_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const parsed = passoSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  const { count } = await prisma.pagina_evento.createMany({ data: [parsed.data], skipDuplicates: true })
  return NextResponse.json({ gravado: count === 1 }, { status: count === 1 ? 201 : 200 })
}
