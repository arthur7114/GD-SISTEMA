import "server-only"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { resolveEffectiveModuleKeys } from "@/lib/access/resolve.server"
import { prisma } from "@/lib/prisma"

export async function vendedorAtual() {
  const id = Number((await getServerSession(authOptions))?.user?.id)
  if (!Number.isSafeInteger(id) || id < 1) return null
  const user = await prisma.user.findFirst({
    where: { id, is_active: true },
    select: { name: true, roles: { select: { role: { select: { name: true } } } } },
  })
  if (!user) return null
  const roles = user.roles.map(({ role }) => role.name.toUpperCase())
  if (!roles.some(role => ["ADMIN", "DEV", "GERENTE", "VENDEDOR"].includes(role))) return null
  const modulos = await resolveEffectiveModuleKeys(id, roles)
  if (!modulos.includes("orcamento")) return null
  return { id, obras: modulos.includes("obras"), nome: user.name, gestor: roles.some(role => ["ADMIN", "DEV", "GERENTE"].includes(role)) }
}
