import assert from "node:assert/strict"

import { NextRequest } from "next/server"

import { middleware } from "../src/middleware"

process.env.NEXTAUTH_SECRET = "teste"

const BASE = "http://localhost:3000"

async function status(path: string, method = "GET", headers: Record<string, string> = {}) {
  const res = await middleware(new NextRequest(`${BASE}${path}`, { method, headers }))
  return res.headers.get("x-middleware-next") === "1" ? "passa" : res.status
}

async function main() {
  // Sem sessão, nada de dado de cliente nem de usuário.
  for (const path of [
    "/api/Orcamentos",
    "/api/orcamentos",
    "/api/Orcamentos/1",
    "/api/orcamentos/1",
    "/api/Orcamentos/table-search",
    "/api/bairros",
    "/api/test-roles",
    "/api/clientes",
  ]) {
    assert.equal(await status(path), 401, path)
  }
  assert.equal(await status("/api/users", "POST"), 401)

  // Token só abre a leitura do detalhe; quem confere o valor é a rota.
  const bearer = { authorization: "Bearer qualquer" }
  assert.equal(await status("/api/Orcamentos/1", "GET", bearer), "passa")
  assert.equal(await status("/api/Orcamentos/1", "PUT", bearer), 401)
  assert.equal(await status("/api/Orcamentos", "GET", bearer), 401)
  assert.equal(await status("/api/Orcamentos/table-search", "GET", bearer), 401)

  // Continuam sem sessão: login, MCP e integrações validam por conta própria.
  assert.equal(await status("/login"), "passa")
  assert.equal(await status("/api/mcp", "POST"), "passa")
  assert.equal(await status("/api/integracoes/leads", "POST"), "passa")

  console.log("rotas-publicas: ok")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
