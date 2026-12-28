// src/app/api/admin/access/roles/[role]/route.ts
// Define o conjunto de módulos concedidos a um papel. ADMIN/DEV não são editáveis
// (têm acesso total por bypass no resolver).
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { canManageAccess } from "@/lib/access/manage.server"
import { ADMIN_ROLE_NAMES, isKnownModuleKey } from "@/lib/access/modules"

export async function PUT(req: Request, context: any) {
  if (!(await canManageAccess())) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 })

  const { role } = await context.params
  const roleName = String(role || "").toUpperCase()

  if ((ADMIN_ROLE_NAMES as readonly string[]).includes(roleName)) {
    return NextResponse.json(
      { error: "ADMIN e DEV têm acesso total e não são configuráveis." },
      { status: 400 }
    )
  }

  let moduleKeys: string[] = []
  try {
    const body = await req.json()
    // Descartar chaves inválidas poderia deixar a lista vazia, liberando todos os módulos.
    if (!Array.isArray(body?.moduleKeys) || !body.moduleKeys.every(isKnownModuleKey)) {
      return NextResponse.json({ error: "Lista de módulos inválida." }, { status: 400 })
    }
    moduleKeys = [...new Set<string>(body.moduleKeys)]
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const roleRow = await prisma.role.findUnique({ where: { name: roleName } })
  if (!roleRow) return NextResponse.json({ error: "Papel não encontrado" }, { status: 404 })

  await prisma.$transaction([
    prisma.roleModuleAccess.deleteMany({ where: { role_id: roleRow.id } }),
    prisma.roleModuleAccess.createMany({
      data: moduleKeys.map((module_key) => ({ role_id: roleRow.id, module_key })),
      skipDuplicates: true,
    }),
  ])

  return NextResponse.json({ ok: true, role: roleName, moduleKeys })
}
