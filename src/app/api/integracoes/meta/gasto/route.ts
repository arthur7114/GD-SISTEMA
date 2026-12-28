import { NextResponse } from "next/server"
import { z } from "zod"

import prisma from "@/lib/prisma"
import { tokenValido } from "@/services/leads/leads-captura"

// Gasto do Meta por anúncio e dia, mandado pelo n8n (LEADS_API_TOKEN).
// O Meta corrige os números dos últimos dias: a mesma linha de novo substitui.
export const dynamic = "force-dynamic"

const id = z.string().regex(/^\d{5,40}$/)
const nome = z.string().trim().transform((v) => v.slice(0, 255))
const inteiro = z.coerce.number().int().nonnegative().default(0)

const linhaSchema = z.object({
  dia: z.string().date().transform((v) => new Date(`${v}T00:00:00Z`)),
  ad_id: id,
  ad_nome: nome,
  adset_id: id.optional(),
  adset_nome: nome.optional(),
  campanha_id: id.optional(),
  campanha_nome: nome.optional(),
  gasto: z.coerce.number().nonnegative().max(1_000_000),
  impressoes: inteiro,
  cliques: inteiro,
  conversas: inteiro,
  pedidos: inteiro,
})
const loteSchema = z.object({ linhas: z.array(linhaSchema).min(1).max(500) })

export async function POST(req: Request) {
  if (!tokenValido(req.headers.get("authorization"), process.env.LEADS_API_TOKEN)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const parsed = loteSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: "payload inválido", detalhes: parsed.error.issues }, { status: 400 })
  }
  await prisma.$transaction(
    parsed.data.linhas.map((l) =>
      prisma.meta_gasto_dia.upsert({ where: { dia_ad_id: { dia: l.dia, ad_id: l.ad_id } }, create: l, update: l }),
    ),
  )
  return NextResponse.json({ gravadas: parsed.data.linhas.length })
}
