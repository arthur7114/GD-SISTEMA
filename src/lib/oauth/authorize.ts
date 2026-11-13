import { MCP_SCOPE } from "@/lib/oauth/core"
import { prisma } from "@/lib/prisma"

export type AuthorizeCheck =
  | {
      ok: true
      clientId: string
      clientName: string | null
      redirectUri: string
      codeChallenge: string
      scope: string
      resource: string | null
    }
  /** redirectUri presente = erro que pode voltar ao cliente; ausente = mostrar na tela. */
  | { ok: false; message: string; redirectUri?: string }

export async function validateAuthorizeRequest(p: Record<string, string | undefined>): Promise<AuthorizeCheck> {
  if (!p.client_id) return { ok: false, message: "client_id ausente." }

  const client = await prisma.oAuthClient.findUnique({ where: { id: p.client_id } })
  if (!client) return { ok: false, message: "Cliente não registrado." }

  // Só redireciona para um endereço registrado pelo próprio cliente.
  if (!p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) {
    return { ok: false, message: "redirect_uri não registrado para este cliente." }
  }

  if (p.response_type !== "code") {
    return { ok: false, message: "response_type deve ser code.", redirectUri: p.redirect_uri }
  }
  if (!p.code_challenge || p.code_challenge_method !== "S256") {
    return { ok: false, message: "PKCE com S256 é obrigatório.", redirectUri: p.redirect_uri }
  }

  return {
    ok: true,
    clientId: client.id,
    clientName: client.nome,
    redirectUri: p.redirect_uri,
    codeChallenge: p.code_challenge,
    scope: p.scope?.trim() || MCP_SCOPE,
    resource: p.resource?.trim() || null,
  }
}
