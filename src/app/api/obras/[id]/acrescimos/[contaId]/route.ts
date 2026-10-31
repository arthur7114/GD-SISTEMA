import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { desfazerAcrescimoObra } from "@/actions/obras/acrescimos"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function json(body: unknown, status = 200) {
  return new NextResponse(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

// Desfazer um acréscimo: cancela a conta a receber e tira o valor da obra.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; contaId: string }> }
) {
  const session = await getServerSession(authOptions)
  const actorId = Number((session?.user as { id?: string | number } | undefined)?.id)
  if (!Number.isFinite(actorId) || actorId <= 0) {
    return json({ error: "UNAUTHORIZED", message: "Sessão expirada. Faça login novamente." }, 401)
  }

  const { id, contaId } = await params
  const obraId = Number(id)
  const conta = Number(contaId)
  if (!Number.isInteger(obraId) || obraId <= 0 || !Number.isInteger(conta) || conta <= 0) {
    return json({ error: "ID_INVALIDO", message: "Acréscimo inválido." }, 400)
  }

  const result = await desfazerAcrescimoObra(obraId, conta, actorId)
  if (!result.ok) return json({ error: result.code, message: result.message }, result.status)
  return json({ data: result.data })
}
