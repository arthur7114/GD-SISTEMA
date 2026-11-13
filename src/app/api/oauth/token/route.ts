import {
  corsPreflight,
  issueTokenPair,
  oauthError,
  oauthJson,
  sha256Hex,
  verifyPkceS256,
} from "@/lib/oauth/core"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function readParams(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? ""
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v ?? "")]))
  }
  const form = new URLSearchParams(await req.text())
  return Object.fromEntries(form.entries())
}

async function exchangeCode(p: Record<string, string>) {
  if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) {
    return oauthError("invalid_request", "code, client_id, redirect_uri e code_verifier são obrigatórios.")
  }

  const row = await prisma.oAuthCode.findUnique({ where: { code_hash: sha256Hex(p.code) } })
  if (!row || row.used_at || row.expires_at.getTime() <= Date.now()) {
    return oauthError("invalid_grant", "Código inválido, expirado ou já usado.")
  }
  if (row.client_id !== p.client_id || row.redirect_uri !== p.redirect_uri) {
    return oauthError("invalid_grant", "Código não pertence a este cliente ou redirect_uri.")
  }
  if (!verifyPkceS256(p.code_verifier, row.code_challenge)) {
    return oauthError("invalid_grant", "code_verifier não confere.")
  }

  // Marca como usado só se ninguém usou antes (corrida entre duas trocas).
  const claimed = await prisma.oAuthCode.updateMany({
    where: { id: row.id, used_at: null },
    data: { used_at: new Date() },
  })
  if (claimed.count !== 1) return oauthError("invalid_grant", "Código já usado.")

  return oauthJson(
    await issueTokenPair({ clientId: row.client_id, userId: row.user_id, scope: row.scope, resource: row.resource })
  )
}

async function refresh(p: Record<string, string>) {
  if (!p.refresh_token || !p.client_id) {
    return oauthError("invalid_request", "refresh_token e client_id são obrigatórios.")
  }

  const row = await prisma.oAuthToken.findUnique({ where: { token_hash: sha256Hex(p.refresh_token) } })
  if (!row || row.kind !== "refresh" || row.client_id !== p.client_id) {
    return oauthError("invalid_grant", "refresh_token inválido.")
  }
  if (row.revoked_at || row.expires_at.getTime() <= Date.now()) {
    return oauthError("invalid_grant", "refresh_token expirado ou revogado.")
  }

  const user = await prisma.user.findUnique({ where: { id: row.user_id }, select: { is_active: true } })
  if (!user?.is_active) return oauthError("invalid_grant", "Usuário inativo.")

  // Rotação: o refresh usado deixa de valer.
  const revoked = await prisma.oAuthToken.updateMany({
    where: { id: row.id, revoked_at: null },
    data: { revoked_at: new Date() },
  })
  if (revoked.count !== 1) return oauthError("invalid_grant", "refresh_token já usado.")

  return oauthJson(
    await issueTokenPair({ clientId: row.client_id, userId: row.user_id, scope: row.scope, resource: row.resource })
  )
}

export async function POST(req: Request) {
  const p = await readParams(req)
  if (p.grant_type === "authorization_code") return exchangeCode(p)
  if (p.grant_type === "refresh_token") return refresh(p)
  return oauthError("unsupported_grant_type", "Use authorization_code ou refresh_token.")
}

export function OPTIONS() {
  return corsPreflight()
}
