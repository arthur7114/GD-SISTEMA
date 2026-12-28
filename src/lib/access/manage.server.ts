import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { ADMIN_ROLE_NAMES } from "./modules"

// Um token anterior à retirada do papel administrativo não pode conceder acessos.
export async function canManageAccess() {
  const session = await getServerSession(authOptions)
  const actorId = Number(session?.user?.id)
  if (!Number.isSafeInteger(actorId) || actorId < 1 ||
      !ADMIN_ROLE_NAMES.some((role) => session?.user?.roles?.includes(role))) {
    return false
  }
  const actor = await prisma.user.findFirst({
    where: {
      id: actorId,
      is_active: true,
      roles: { some: { role: { name: { in: [...ADMIN_ROLE_NAMES] } } } },
    },
    select: { id: true },
  })
  return Boolean(actor)
}
