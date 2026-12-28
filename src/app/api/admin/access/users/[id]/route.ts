// src/app/api/admin/access/users/[id]/route.ts
// Define as exceções (overrides) de acesso de um usuário específico.
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { canManageAccess } from "@/lib/access/manage.server"
import { CALENDAR_EDIT_KEY, isKnownModuleKey } from "@/lib/access/modules"

type OverrideInput = { moduleKey: string; effect: "ALLOW" | "DENY" }

export async function PUT(req: Request, context: any) {
  if (!(await canManageAccess())) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 })

  const { id } = await context.params
  const userId = Number(id)
  if (!Number.isFinite(userId)) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 })
  }

  const overrides: OverrideInput[] = []
  try {
    const body = await req.json()
    if (!Array.isArray(body?.overrides)) {
      return NextResponse.json({ error: "Lista de exceções inválida." }, { status: 400 })
    }
    const seen = new Set<string>()
    for (const item of body.overrides) {
      const { moduleKey, effect } = item ?? {}
      const valid = moduleKey === CALENDAR_EDIT_KEY
        ? effect === "ALLOW"
        : isKnownModuleKey(moduleKey) && (effect === "ALLOW" || effect === "DENY")
      if (!valid || seen.has(moduleKey)) {
        return NextResponse.json({ error: "Exceção de acesso inválida." }, { status: 400 })
      }
      overrides.push({ moduleKey, effect })
      seen.add(moduleKey)
    }
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!user) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 })

  await prisma.$transaction([
    prisma.userModuleAccess.deleteMany({ where: { user_id: userId } }),
    prisma.userModuleAccess.createMany({
      data: overrides.map((o) => ({ user_id: userId, module_key: o.moduleKey, effect: o.effect })),
      skipDuplicates: true,
    }),
  ])

  return NextResponse.json({ ok: true, userId, overrides })
}
