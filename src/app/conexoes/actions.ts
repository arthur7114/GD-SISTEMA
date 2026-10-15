"use server"

import { revalidatePath } from "next/cache"

import { revokeMcpConnection } from "@/lib/oauth/connections"
import { requireAuth } from "@/lib/rbac"

export async function revogarConexao(userId: number, clientId: string) {
  const session = await requireAuth()
  const roles = session.user.roles ?? []
  const isAdmin = roles.includes("ADMIN") || roles.includes("DEV")

  // Cada um derruba as próprias conexões; ADMIN/DEV derrubam a de qualquer um.
  if (!isAdmin && Number(session.user.id) !== userId) {
    return { ok: false as const, error: "Você só pode revogar as suas conexões." }
  }

  const revogados = await revokeMcpConnection(userId, clientId)
  revalidatePath("/conexoes")
  return { ok: true as const, revogados }
}
