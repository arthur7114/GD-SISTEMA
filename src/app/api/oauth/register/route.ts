import { corsPreflight, isAllowedRedirectUri, oauthError, oauthJson, randomToken } from "@/lib/oauth/core"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_REDIRECT_URIS = 10

/** RFC 7591: registro dinâmico de cliente público (PKCE, sem segredo). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return oauthError("invalid_client_metadata", "Corpo JSON inválido.")

  const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : []
  if (redirectUris.length === 0 || redirectUris.length > MAX_REDIRECT_URIS) {
    return oauthError("invalid_redirect_uri", "Informe de 1 a 10 redirect_uris.")
  }
  const invalid = redirectUris.find((uri) => !isAllowedRedirectUri(uri))
  if (invalid) return oauthError("invalid_redirect_uri", `redirect_uri não permitido: ${invalid}`)

  const nome = typeof body.client_name === "string" ? body.client_name.slice(0, 120) : null
  const client = await prisma.oAuthClient.create({
    data: { id: `gd_${randomToken(18)}`, nome, redirect_uris: redirectUris },
  })

  return oauthJson(
    {
      client_id: client.id,
      client_id_issued_at: Math.floor(client.created_at.getTime() / 1000),
      client_name: client.nome ?? undefined,
      redirect_uris: client.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201
  )
}

export function OPTIONS() {
  return corsPreflight()
}
