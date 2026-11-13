// src/lib/prisma.ts
import { AsyncLocalStorage } from "node:async_hooks"
import { PrismaClient } from "@prisma/client"

/*
 * Auditoria: os triggers do banco gravam toda alteração em `audit_trail` e
 * leem o usuário de `app.user_id`. Esse valor vale só dentro da transação
 * (set_config(..., true)), então toda escrita do app roda numa transação que
 * começa definindo o usuário da sessão atual.
 */

const WRITE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
  "$executeRaw",
  "$executeRawUnsafe",
])

const RAW_QUERY_OPERATIONS = new Set(["$queryRaw", "$queryRawUnsafe"])
const WRITE_SQL = /\b(insert|update|delete|merge|truncate)\b/i

// Contextos únicos no processo: o Next pode avaliar este módulo mais de uma vez
// (rotas, server actions, HMR) e o client fica em globalThis. Contexto criado por
// outra cópia do módulo não seria visto pelo client e o usuário se perderia.
const auditGlobals = globalThis as unknown as {
  __gdAuditScope?: AsyncLocalStorage<true>
  __gdAuditUser?: AsyncLocalStorage<number>
}

/** Dentro de uma transação já preparada: as escritas não precisam de outra. */
const auditScope = (auditGlobals.__gdAuditScope ??= new AsyncLocalStorage<true>())

function rawSqlText(args: unknown): string {
  if (typeof args === "string") return args
  if (Array.isArray(args)) return typeof args[0] === "string" ? args[0] : rawSqlText(args[0])
  const sql = (args as { sql?: unknown; strings?: unknown } | null)
  if (typeof sql?.sql === "string") return sql.sql
  if (Array.isArray(sql?.strings)) return sql.strings.join(" ")
  return ""
}

function isWrite(operation: string, args: unknown) {
  if (WRITE_OPERATIONS.has(operation)) return true
  return RAW_QUERY_OPERATIONS.has(operation) && WRITE_SQL.test(rawSqlText(args))
}

/** Usuário explícito para escritas fora de requisição (script, cron, teste). */
const auditUser = (auditGlobals.__gdAuditUser ??= new AsyncLocalStorage<number>())

export function withAuditUser<T>(userId: number, fn: () => Promise<T>): Promise<T> {
  return auditUser.run(userId, fn)
}

/** Usuário da escrita: o explícito, senão o da sessão; vazio fora de requisição. */
async function currentUserId(): Promise<string> {
  const explicit = auditUser.getStore()
  if (explicit != null) return String(explicit)

  try {
    // Import tardio: `@/lib/auth` importa este arquivo.
    const [{ getServerSession }, { authOptions }] = await Promise.all([
      import("next-auth"),
      import("@/lib/auth"),
    ])
    const session = await getServerSession(authOptions)
    const id = Number((session?.user as { id?: unknown } | undefined)?.id)
    return Number.isSafeInteger(id) && id > 0 ? String(id) : ""
  } catch {
    return ""
  }
}

function createPrismaClient() {
  const base = new PrismaClient()

  const setAuditUser = (userId: string) =>
    base.$queryRaw`SELECT set_config('app.user_id', ${userId}, true)`

  const extended = base.$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        if (auditScope.getStore() || !isWrite(operation, args)) return query(args)

        const userId = await currentUserId()
        const [, result] = await base.$transaction([setAuditUser(userId), query(args)])
        return result
      },
    },
  })

  type Extended = typeof extended

  // $transaction próprio: define o usuário no início e marca o escopo para que
  // as escritas de dentro não tentem abrir outra transação.
  const $transaction = (async (input: unknown, options?: unknown) => {
    const userId = await currentUserId()

    if (typeof input === "function") {
      return extended.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.user_id', ${userId}, true)`
          return auditScope.run(true, () => (input as (t: typeof tx) => Promise<unknown>)(tx))
        },
        options as Parameters<Extended["$transaction"]>[1]
      )
    }

    const results = await auditScope.run(true, () =>
      extended.$transaction(
        [extended.$queryRaw`SELECT set_config('app.user_id', ${userId}, true)`, ...(input as never[])],
        options as never
      )
    )
    return (results as unknown[]).slice(1)
  }) as Extended["$transaction"]

  // A extensão é só de query: a API é a mesma do PrismaClient, e manter esse
  // tipo evita quebrar quem recebe `PrismaClient`/`Prisma.TransactionClient`.
  return new Proxy(extended, {
    get(target, prop, receiver) {
      if (prop === "$transaction") return $transaction
      return Reflect.get(target, prop, receiver)
    },
  }) as unknown as PrismaClient
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
}

export default prisma
