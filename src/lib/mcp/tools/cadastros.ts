import { z } from "zod"

import { criarFornecedor, validarTipoFornecedor } from "@/actions/fornecedores-db/fornecedores-db"
import { isPayableCategory, isReceivableCategory } from "@/lib/financial/fixed-category-taxonomy"
import { rotuloTipoFornecedor, TIPO_FORNECEDOR_VALUES, TIPOS_FORNECEDOR } from "@/lib/fornecedores/tipos"
import { McpToolError } from "@/lib/mcp/context"
import type { Toolkit } from "@/lib/mcp/toolkit"
import { prisma } from "@/lib/prisma"

const contains = (termo?: string) => (termo?.trim() ? { contains: termo.trim(), mode: "insensitive" as const } : undefined)

export function registerCadastros({ ctx, read, write }: Toolkit) {
  read(
    "buscar_cadastro",
    {
      title: "Buscar cadastro",
      description:
        "Acha o id de fornecedor, cliente, categoria financeira, centro de custo, conta bancária ou obra pelo nome. Use antes de lançar ou filtrar. Categorias trazem se servem para conta a pagar e/ou a receber.",
      input: {
        tipo: z.enum(["fornecedor", "cliente", "categoria", "centro_custo", "conta_bancaria", "obra"]),
        termo: z.string().optional().describe("Parte do nome. Vazio lista os primeiros."),
        limite: z.number().int().min(1).max(100).optional().default(20),
      },
    },
    async ({ tipo, termo, limite }) => {
      const take = limite
      switch (tipo) {
        case "fornecedor":
          return {
            fornecedores: (
              await prisma.fornecedores.findMany({
                where: termo ? { nome: contains(termo) } : {},
                select: { id: true, nome: true, tipo: true },
                orderBy: { nome: "asc" },
                take,
              })
            ).map((f) => ({ ...f, tipo_rotulo: rotuloTipoFornecedor(f.tipo) })),
          }
        case "cliente":
          return {
            clientes: await prisma.cliente.findMany({
              where: termo ? { nome: contains(termo) } : {},
              select: { id: true, nome: true, telefone: true, bairro: true },
              orderBy: { nome: "asc" },
              take,
            }),
          }
        case "categoria": {
          const rows = await prisma.categoria.findMany({
            where: { ativo: true, ...(termo ? { nome: contains(termo) } : {}) },
            select: { id: true, nome: true, tipo: true, categoria_pai_id: true, categoria_pai: { select: { nome: true } } },
            orderBy: { nome: "asc" },
            take,
          })
          return {
            categorias: rows.map((c) => ({
              id: c.id,
              nome: c.nome,
              tipo: c.tipo,
              grupo: c.categoria_pai?.nome ?? null,
              serve_conta_pagar: isPayableCategory(c),
              serve_conta_receber: isReceivableCategory(c),
            })),
          }
        }
        case "centro_custo":
          return {
            centros_custo: await prisma.centroCusto.findMany({
              where: { ativo: true, ...(termo ? { nome: contains(termo) } : {}) },
              select: { id: true, nome: true, obra_id: true },
              orderBy: { nome: "asc" },
              take,
            }),
          }
        case "conta_bancaria":
          return {
            contas_bancarias: await prisma.contasBancaria.findMany({
              where: { ativo: true, ...(termo ? { nome: contains(termo) } : {}) },
              select: { id: true, nome: true, tipo: true, banco: true, agencia: true, conta: true, saldo_atual: true },
              orderBy: { nome: "asc" },
              take,
            }),
          }
        case "obra": {
          const filtro = contains(termo)
          return {
            obras: await prisma.obras.findMany({
              where: filtro
                ? { OR: [{ titulo: filtro }, { endereco_obra: filtro }, { cliente: { nome: filtro } }] }
                : {},
              select: {
                id: true,
                titulo: true,
                status: true,
                endereco_obra: true,
                data_inicio_obra: true,
                cliente: { select: { id: true, nome: true } },
              },
              orderBy: { id: "desc" },
              take,
            }),
          }
        }
      }
    }
  )

  // Fornecedor serve a Financeiro e a Compras: basta ter um dos dois.
  const exigirModulo = () => {
    if (!ctx.isAdmin && !ctx.modules.includes("financeiro") && !ctx.modules.includes("compras")) {
      throw new McpToolError("Seu usuário não tem acesso aos módulos Financeiro ou Compras.")
    }
  }

  write(
    "cadastrar_fornecedor",
    {
      title: "Cadastrar fornecedor",
      description: `Cadastra um fornecedor novo. Use quando buscar_cadastro com tipo "fornecedor" não achar a empresa (tente antes por parte do nome). O tipo é o ramo do fornecedor, não a categoria financeira: a categoria continua sendo escolhida em cada conta a pagar. Tipos: ${TIPOS_FORNECEDOR.map((t) => `${t.value} (${t.label})`).join(", ")}. Madeira e andaime abrem catálogo de preços no sistema.`,
      input: {
        nome: z.string().trim().min(2).max(120).describe("Nome como aparece na nota ou no extrato, ex.: OpenRouter"),
        tipo: z.enum(TIPO_FORNECEDOR_VALUES).describe("Ramo do fornecedor"),
      },
    },
    {
      async preview({ nome, tipo }) {
        exigirModulo()
        validarTipoFornecedor(tipo)
        const parecidos = await prisma.fornecedores.findMany({
          where: { nome: contains(nome.split(/\s+/)[0]) },
          select: { id: true, nome: true, tipo: true },
          take: 5,
        })
        const igual = parecidos.find((f) => f.nome.trim().toLowerCase() === nome.trim().toLowerCase())
        if (igual) throw new McpToolError(`Já existe o fornecedor "${igual.nome}" (#${igual.id}). Use esse id.`)
        return {
          fornecedor: nome.trim(),
          tipo: rotuloTipoFornecedor(tipo),
          ...(parecidos.length
            ? { nomes_parecidos: parecidos.map((f) => `#${f.id} ${f.nome}`), aviso: "Confira com o usuário se não é um destes." }
            : {}),
        }
      },
      async execute({ nome, tipo }) {
        exigirModulo()
        const f = await criarFornecedor(nome, tipo)
        return { fornecedor: { id: f.id, nome: f.nome, tipo: rotuloTipoFornecedor(f.tipo) } }
      },
    }
  )
}
