import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { criarAcrescimoObra, listarAcrescimosObra, type NovoAcrescimoInput } from "@/actions/obras/acrescimos"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function json(body: unknown, status = 200) {
  return new NextResponse(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

async function getActorId(): Promise<number | null> {
  const session = await getServerSession(authOptions)
  const n = Number((session?.user as { id?: string | number } | undefined)?.id)
  return Number.isFinite(n) && n > 0 ? n : null
}

function parseObraId(raw: string) {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getActorId())) {
    return json({ error: "UNAUTHORIZED", message: "Sessão expirada. Faça login novamente." }, 401)
  }
  const obraId = parseObraId((await params).id)
  if (!obraId) return json({ error: "OBRA_ID_INVALIDO", message: "ID da obra inválido." }, 400)

  return json({ data: await listarAcrescimosObra(obraId) })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actorId = await getActorId()
  if (!actorId) {
    return json({ error: "UNAUTHORIZED", message: "Sessão expirada. Faça login novamente." }, 401)
  }
  const obraId = parseObraId((await params).id)
  if (!obraId) return json({ error: "OBRA_ID_INVALIDO", message: "ID da obra inválido." }, 400)

  let input: NovoAcrescimoInput
  try {
    input = await req.json()
  } catch {
    return json({ error: "INVALID_JSON", message: "Payload inválido." }, 400)
  }

  const result = await criarAcrescimoObra(obraId, input, actorId)
  if (!result.ok) return json({ error: result.code, message: result.message }, result.status)
  return json({ data: result.data }, 201)
}
