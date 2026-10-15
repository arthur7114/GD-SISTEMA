import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"

import {
  checkConfirmation,
  fail,
  makeConfirmation,
  type McpContext,
  ok,
  requireModule,
} from "@/lib/mcp/context"

type Shape = z.ZodRawShape
type Args<S extends Shape> = z.infer<z.ZodObject<S>>
type ModuleRef = { key: string; label: string }

export const MODULO_FINANCEIRO: ModuleRef = { key: "financeiro", label: "Financeiro" }
export const MODULO_COMPRAS: ModuleRef = { key: "compras", label: "Compras" }

type ToolConfig<S extends Shape> = {
  title: string
  description: string
  input: S
  module?: ModuleRef
}

type WriteImpl<S extends Shape> = {
  /** Valida e descreve o que será gravado, sem gravar nada. */
  preview: (args: Args<S>) => Promise<Record<string, unknown>>
  /** Grava. `confirmacao` serve de chave de idempotência. */
  execute: (args: Args<S>, confirmacao: string) => Promise<Record<string, unknown>>
}

export type Toolkit = ReturnType<typeof createToolkit>

export function createToolkit(server: McpServer, ctx: McpContext) {
  // O SDK tipa o schema com a própria compatibilidade de zod; o cast evita
  // brigar com os genéricos dele sem perder a validação em tempo de execução.
  const register = server.registerTool.bind(server) as (
    name: string,
    config: Record<string, unknown>,
    cb: (args: Record<string, unknown>) => Promise<unknown>
  ) => void

  function read<S extends Shape>(name: string, cfg: ToolConfig<S>, handler: (args: Args<S>) => Promise<unknown>) {
    register(
      name,
      {
        title: cfg.title,
        description: cfg.description,
        inputSchema: cfg.input,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async (args) => {
        try {
          if (cfg.module) requireModule(ctx, cfg.module.key, cfg.module.label)
          return ok(await handler(args as Args<S>))
        } catch (error) {
          return fail(error)
        }
      }
    )
  }

  /** Escrita direta, sem prévia: só para o que não mexe em dinheiro (anexo, observação). */
  function direct<S extends Shape>(name: string, cfg: ToolConfig<S>, handler: (args: Args<S>) => Promise<unknown>) {
    register(
      name,
      {
        title: cfg.title,
        description: cfg.description,
        inputSchema: cfg.input,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      async (args) => {
        try {
          if (cfg.module) requireModule(ctx, cfg.module.key, cfg.module.label)
          return ok(await handler(args as Args<S>))
        } catch (error) {
          return fail(error)
        }
      }
    )
  }

  function write<S extends Shape>(
    name: string,
    cfg: ToolConfig<S> & { destructive?: boolean },
    impl: WriteImpl<S>
  ) {
    register(
      name,
      {
        title: cfg.title,
        description: `${cfg.description}\n\nGravação em duas etapas: chame sem \`confirmacao\` para receber a prévia e um código; mostre a prévia ao usuário e, com o ok dele, chame de novo com os MESMOS argumentos e o código em \`confirmacao\`.`,
        inputSchema: {
          ...cfg.input,
          confirmacao: z
            .string()
            .optional()
            .describe("Código devolvido pela prévia. Omitir na primeira chamada."),
        },
        annotations: {
          readOnlyHint: false,
          destructiveHint: cfg.destructive ?? false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (all) => {
        try {
          if (cfg.module) requireModule(ctx, cfg.module.key, cfg.module.label)
          const { confirmacao, ...args } = all as Args<S> & { confirmacao?: string }

          if (confirmacao && checkConfirmation(confirmacao, ctx.userId, name, args)) {
            return ok({ ...(await impl.execute(args as Args<S>, confirmacao)), status: "GRAVADO" })
          }

          const previa = await impl.preview(args as Args<S>)
          return ok({
            status: "PREVIA",
            ...(confirmacao
              ? { aviso: "Código inválido, expirado ou de argumentos diferentes. Esta é uma nova prévia." }
              : {}),
            previa,
            confirmacao: makeConfirmation(ctx.userId, name, args),
            proximo_passo:
              "Mostre a prévia ao usuário e peça o ok. Para gravar, chame de novo com exatamente os mesmos argumentos e este código em confirmacao (vale 15 minutos).",
          })
        } catch (error) {
          return fail(error)
        }
      }
    )
  }

  return { ctx, read, direct, write }
}
