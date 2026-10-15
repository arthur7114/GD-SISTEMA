import { prisma } from "@/lib/prisma"

/**
 * Uma conexão é o par (usuário, cliente OAuth) com algum token ainda válido.
 * O access token roda a cada hora, então quem diz que a conexão existe é o
 * refresh vivo; revogar é derrubar todos os tokens do par.
 */
export type McpConnection = {
  clientId: string
  clientName: string
  userId: number
  userName: string
  autorizadaEm: Date | null
  ultimoUso: Date
  expiraEm: Date
}

export async function listMcpConnections(filter: { userId?: number } = {}): Promise<McpConnection[]> {
  const now = new Date()
  const tokens = await prisma.oAuthToken.findMany({
    where: { revoked_at: null, expires_at: { gt: now }, ...(filter.userId ? { user_id: filter.userId } : {}) },
    select: {
      client_id: true,
      user_id: true,
      kind: true,
      created_at: true,
      last_used_at: true,
      expires_at: true,
      client: { select: { nome: true } },
      user: { select: { name: true, email: true } },
    },
  })

  const byPair = new Map<string, McpConnection>()
  for (const token of tokens) {
    const key = `${token.user_id}:${token.client_id}`
    const usedAt = token.last_used_at && token.last_used_at > token.created_at ? token.last_used_at : token.created_at
    const current = byPair.get(key)
    if (!current) {
      byPair.set(key, {
        clientId: token.client_id,
        clientName: token.client.nome?.trim() || token.client_id,
        userId: token.user_id,
        userName: token.user.name?.trim() || token.user.email,
        autorizadaEm: null,
        ultimoUso: usedAt,
        expiraEm: token.expires_at,
      })
      continue
    }
    if (usedAt > current.ultimoUso) current.ultimoUso = usedAt
    if (token.expires_at > current.expiraEm) current.expiraEm = token.expires_at
  }

  const connections = [...byPair.values()]
  if (connections.length === 0) return connections

  // Quando o usuário clicou em "Permitir": o último código trocado do par.
  const codes = await prisma.oAuthCode.groupBy({
    by: ["user_id", "client_id"],
    where: {
      used_at: { not: null },
      OR: connections.map((c) => ({ user_id: c.userId, client_id: c.clientId })),
    },
    _max: { used_at: true },
  })
  for (const code of codes) {
    const connection = byPair.get(`${code.user_id}:${code.client_id}`)
    if (connection) connection.autorizadaEm = code._max.used_at
  }

  return connections.sort((a, b) => b.ultimoUso.getTime() - a.ultimoUso.getTime())
}

/** Derruba a conexão: tokens do par revogados e códigos pendentes inutilizados. */
export async function revokeMcpConnection(userId: number, clientId: string) {
  const now = new Date()
  const [tokens] = await prisma.$transaction([
    prisma.oAuthToken.updateMany({
      where: { user_id: userId, client_id: clientId, revoked_at: null },
      data: { revoked_at: now },
    }),
    prisma.oAuthCode.updateMany({
      where: { user_id: userId, client_id: clientId, used_at: null },
      data: { used_at: now },
    }),
  ])
  return tokens.count
}
