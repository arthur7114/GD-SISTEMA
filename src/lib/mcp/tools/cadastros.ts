import { z } from "zod"

import { isPayableCategory, isReceivableCategory } from "@/lib/financial/fixed-category-taxonomy"
import type { Toolkit } from "@/lib/mcp/toolkit"
import { prisma } from "@/lib/prisma"

const contains = (termo?: string) => (termo?.trim() ? { contains: termo.trim(), mode: "insensitive" as const } : undefined)

export function registerCadastros({ read }: Toolkit) {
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
            fornecedores: await prisma.fornecedores.findMany({
              where: termo ? { nome: contains(termo) } : {},
              select: { id: true, nome: true, tipo: true },
              orderBy: { nome: "asc" },
              take,
            }),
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
}
