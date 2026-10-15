import { baseUrl, MCP_SCOPE, mcpResourceUrl } from "@/lib/oauth/core"

/** RFC 9728: o recurso protegido aponta para o servidor de autorização. */
export function protectedResourceMetadata(req: Request) {
  return {
    resource: mcpResourceUrl(req),
    authorization_servers: [baseUrl(req)],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Grandesign",
  }
}

/** RFC 8414: metadados do servidor de autorização. */
export function authorizationServerMetadata(req: Request) {
  const base = baseUrl(req)
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    scopes_supported: [MCP_SCOPE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  }
}
