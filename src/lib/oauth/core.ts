// Servidor de autorização OAuth 2.1 do próprio sistema, usado pelo conector MCP.
// Clientes públicos com PKCE (S256) e registro dinâmico, como os clientes MCP (Claude, ChatGPT) exigem.
// Tokens são opacos: o banco guarda só o sha256, nunca o valor.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

import { prisma } from "@/lib/prisma"

export const ACCESS_TOKEN_TTL_S = 60 * 60
export const REFRESH_TOKEN_TTL_S = 30 * 24 * 60 * 60
export const AUTH_CODE_TTL_S = 5 * 60
export const MCP_SCOPE = "mcp"

/** Atualizar last_used_at a cada chamada encheria a auditoria; uma vez por hora basta. */
const LAST_USED_THROTTLE_MS = 60 * 60 * 1000

/** URL pública do sistema. Atrás do proxy, a origem da requisição é interna. */
export function baseUrl(req?: Request): string {
  const fromEnv = process.env.NEXTAUTH_URL?.trim().replace(/\/+$/, "")
  if (fromEnv) return fromEnv
  if (req) {
    const url = new URL(req.url)
    const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host
    return `${proto}://${host}`
  }
  return "http://localhost:3000"
}

export function mcpResourceUrl(req?: Request) {
  return `${baseUrl(req)}/api/mcp`
}

export function protectedResourceMetadataUrl(req?: Request) {
  return `${baseUrl(req)}/.well-known/oauth-protected-resource/api/mcp`
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url")
}

export function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function verifyPkceS256(verifier: string, challenge: string) {
  if (!verifier || !challenge) return false
  return safeEqual(createHash("sha256").update(verifier).digest("base64url"), challenge)
}

/** https em qualquer host; http só em localhost (clientes de desenvolvimento). */
export function isAllowedRedirectUri(uri: string) {
  try {
    const url = new URL(uri)
    if (url.hash) return false
    if (url.protocol === "https:") return true
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  } catch {
    return false
  }
}

export async function issueTokenPair(params: {
  clientId: string
  userId: number
  scope: string | null
  resource: string | null
}) {
  const accessToken = randomToken()
  const refreshToken = randomToken()
  const now = Date.now()

  await prisma.oAuthToken.createMany({
    data: [
      {
        token_hash: sha256Hex(accessToken),
        kind: "access",
        client_id: params.clientId,
        user_id: params.userId,
        scope: params.scope,
        resource: params.resource,
        expires_at: new Date(now + ACCESS_TOKEN_TTL_S * 1000),
      },
      {
        token_hash: sha256Hex(refreshToken),
        kind: "refresh",
        client_id: params.clientId,
        user_id: params.userId,
        scope: params.scope,
        resource: params.resource,
        expires_at: new Date(now + REFRESH_TOKEN_TTL_S * 1000),
      },
    ],
  })

  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_S,
    refresh_token: refreshToken,
    scope: params.scope ?? MCP_SCOPE,
  }
}

export type AccessTokenInfo = {
  tokenId: number
  userId: number
  clientId: string
  scope: string | null
  expiresAt: Date
}

export async function verifyAccessToken(token: string | null | undefined): Promise<AccessTokenInfo | null> {
  if (!token) return null

  const row = await prisma.oAuthToken.findUnique({ where: { token_hash: sha256Hex(token) } })
  if (!row || row.kind !== "access" || row.revoked_at || row.expires_at.getTime() <= Date.now()) return null

  const user = await prisma.user.findUnique({ where: { id: row.user_id }, select: { is_active: true } })
  if (!user?.is_active) return null

  if (!row.last_used_at || Date.now() - row.last_used_at.getTime() > LAST_USED_THROTTLE_MS) {
    await prisma.oAuthToken.update({ where: { id: row.id }, data: { last_used_at: new Date() } }).catch(() => {})
  }

  return { tokenId: row.id, userId: row.user_id, clientId: row.client_id, scope: row.scope, expiresAt: row.expires_at }
}

export function bearerFrom(req: Request) {
  const header = req.headers.get("authorization") ?? ""
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim() || null
}

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
}

export function oauthJson(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS_HEADERS, ...extra },
  })
}

export function oauthError(error: string, description: string, status = 400) {
  return oauthJson({ error, error_description: description }, status)
}

export function corsPreflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}
