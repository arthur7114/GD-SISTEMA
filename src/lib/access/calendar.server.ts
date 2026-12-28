import { getServerSession } from "next-auth"
import { NextResponse } from "next/server"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { canEditCalendar } from "./modules"
import { resolveEffectiveModuleKeys } from "./resolve.server"

function denied(status: 401 | 403, error: string) {
  return { ok: false as const, error, response: NextResponse.json({ error }, { status }) }
}

export async function requireCalendarEditor() {
  const session = await getServerSession(authOptions)
  const userId = Number(session?.user?.id)
  if (!Number.isSafeInteger(userId) || userId < 1) return denied(401, "Não autenticado")

  // Revogações precisam valer também para sessões abertas antes da alteração.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { is_active: true, roles: { select: { role: { select: { name: true } } } } },
  })
  if (!user?.is_active) return denied(403, "Sem permissão")

  const roles = user.roles.map(({ role }) => role.name)
  const modules = await resolveEffectiveModuleKeys(userId, roles)
  if (!canEditCalendar({ roles, modules })) return denied(403, "Sem permissão")

  return { ok: true as const, userId }
}
