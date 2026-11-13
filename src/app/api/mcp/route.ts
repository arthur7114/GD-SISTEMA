import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"

import { loadMcpContext } from "@/lib/mcp/context"
import { createGdMcpServer } from "@/lib/mcp/server"
import {
  baseUrl,
  bearerFrom,
  CORS_HEADERS,
  corsPreflight,
  protectedResourceMetadataUrl,
  verifyAccessToken,
} from "@/lib/oauth/core"
import { withAuditUser } from "@/lib/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 120

function unauthorized(req: Request, description: string) {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: description }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      "WWW-Authenticate": `Bearer error="invalid_token", error_description="${description}", resource_metadata="${protectedResourceMetadataUrl(req)}"`,
    },
  })
}

function withCors(res: Response) {
  const headers = new Headers(res.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value)
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

async function handle(req: Request) {
  const token = await verifyAccessToken(bearerFrom(req))
  if (!token) return unauthorized(req, "Token ausente, inválido ou expirado.")

  const ctx = await loadMcpContext(token.userId, token.clientId)
  if (!ctx) return unauthorized(req, "Usuário inativo.")

  // Sem sessão no servidor: cada requisição monta o servidor e responde em JSON.
  const server = createGdMcpServer(ctx, baseUrl(req))
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)

  try {
    // Tudo que as ferramentas gravarem sai na auditoria em nome de quem autorizou.
    return withCors(await withAuditUser(ctx.userId, () => transport.handleRequest(req)))
  } finally {
    await server.close().catch(() => {})
  }
}

export const POST = handle
export const GET = handle
export const DELETE = handle

export function OPTIONS() {
  return corsPreflight()
}
