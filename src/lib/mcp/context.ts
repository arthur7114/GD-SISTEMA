import { createHmac, timingSafeEqual } from "node:crypto"

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js"

import { ADMIN_ROLE_NAMES, normalizeRoleList } from "@/lib/access/modules"
import { resolveEffectiveModuleKeys } from "@/lib/access/resolve.server"
import { prisma } from "@/lib/prisma"

export type McpContext = {
  userId: number
  userName: string
  /** Nome do aplicativo conectado (Claude, ChatGPT...), como ele se registrou. */
  clientName: string
  roles: string[]
  modules: string[]
  isAdmin: boolean
}

export async function loadMcpContext(userId: number, clientId: string): Promise<McpContext | null> {
  const client = await prisma.oAuthClient.findUnique({ where: { id: clientId }, select: { nome: true } })
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, is_active: true, roles: { select: { role: { select: { name: true } } } } },
  })
  if (!user?.is_active) return null

  const roles = normalizeRoleList(user.roles.map((r) => r.role.name))
  return {
    userId: user.id,
    userName: user.name,
    clientName: client?.nome?.trim() || "IA",
    roles,
    modules: await resolveEffectiveModuleKeys(user.id, roles),
    isAdmin: roles.some((role) => (ADMIN_ROLE_NAMES as readonly string[]).includes(role)),
  }
}

export class McpToolError extends Error {}

export function requireModule(ctx: McpContext, moduleKey: string, label: string) {
  if (!ctx.isAdmin && !ctx.modules.includes(moduleKey)) {
    throw new McpToolError(`Seu usuário não tem acesso ao módulo ${label}.`)
  }
}

/* ------------------------------------------------------------------ *
 * Prévia + confirmação: a primeira chamada devolve o que será gravado e um
 * código assinado; a gravação só acontece numa segunda chamada com os
 * MESMOS argumentos e esse código. Sem estado no servidor: o código é um
 * HMAC de usuário + ferramenta + argumentos + validade.
 * ------------------------------------------------------------------ */

const CONFIRMATION_TTL_S = 15 * 60

function secret() {
  const value = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!value) throw new Error("AUTH_SECRET ausente")
  return value
}

/** JSON com chaves ordenadas: a mesma intenção gera o mesmo texto. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`
  }
  return JSON.stringify(value ?? null)
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url")
}

export function makeConfirmation(userId: number, tool: string, args: unknown) {
  const exp = Math.floor(Date.now() / 1000) + CONFIRMATION_TTL_S
  return `${exp}.${sign(`${userId}|${tool}|${exp}|${stableStringify(args)}`)}`
}

export function checkConfirmation(token: string, userId: number, tool: string, args: unknown) {
  const [expRaw, signature] = token.split(".")
  const exp = Number(expRaw)
  if (!Number.isFinite(exp) || !signature || exp < Math.floor(Date.now() / 1000)) return false
  const expected = Buffer.from(sign(`${userId}|${tool}|${exp}|${stableStringify(args)}`))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/* ------------------------------------------------------------------ */

/** Decimal do Prisma e Date viram número e AAAA-MM-DD para o modelo ler fácil. */
export function plain(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null
  if (value instanceof Date) {
    const iso = value.toISOString()
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso
  }
  if (typeof value === "bigint") return Number(value)
  if (typeof value === "object" && typeof (value as { toNumber?: unknown }).toNumber === "function") {
    return (value as { toNumber: () => number }).toNumber()
  }
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, plain(v)]))
  }
  return value
}

export function ok(data: unknown): CallToolResult {
  const body = plain(data)
  return {
    content: [{ type: "text", text: JSON.stringify(body, null, 2) }],
    structuredContent: (body && typeof body === "object" && !Array.isArray(body) ? body : { resultado: body }) as Record<string, unknown>,
  }
}

export function fail(error: unknown): CallToolResult {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Erro inesperado."
  return { isError: true, content: [{ type: "text", text: message }] }
}

export const brl = (value: unknown) =>
  Number(value ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
