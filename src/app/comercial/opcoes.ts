"use server"

import { prisma } from "@/lib/prisma"
import { vendedorAtual } from "./access"
import { leadDoOrcamento, perfisComerciais } from "@/services/leads/lead-eventos-repo"

export async function opcoesComerciais(cliente?: number, orcamento?: number, oportunidade?: number) {
  const usuario = await vendedorAtual()
  if (!usuario || (orcamento && !usuario.obras)) throw new Error("Sem acesso comercial.")
  for (const id of [cliente, orcamento, oportunidade])
    if (id != null && (!Number.isSafeInteger(id) || id < 1 || id > 2147483647))
      throw new Error("Registro inválido.")
  const vendedores = await prisma.user.findMany({
    where: { is_active: true, roles: { some: { role: { name: { in: perfisComerciais } } } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  })
  const o = orcamento
    ? await prisma.orcamento.findUniqueOrThrow({
        where: { id: orcamento },
        select: { cliente_id: true, lead_id: true, data_criacao: true },
      })
    : null
  const cliente_id = o?.cliente_id ?? cliente
  const cadastro =
    o?.lead_id ??
    oportunidade ??
    (cliente_id
      ? (
          await leadDoOrcamento(prisma, {
            cliente_id,
            criado_em: o?.data_criacao ? new Date(o.data_criacao.getTime() + 10800000) : new Date(),
          })
        )?.id
      : null)
  const lead = cadastro
    ? await prisma.lead.findUnique({ where: { id: cadastro }, select: { meta_ad_id: true, origem: true } })
    : null
  const evento =
    o && orcamento
      ? await prisma.lead_evento.findFirst({
          where: { orcamento_id: orcamento, tipo: "ORCAMENTO_CRIADO" },
          select: { dados: true },
        })
      : null
  const anterior = (evento?.dados as { vendedor_id?: number } | null)?.vendedor_id
  return {
    vendedores,
    origem: lead?.meta_ad_id ? "ANUNCIO" : lead && lead.origem !== "NAO_INFORMADA" ? lead.origem : "",
    vendedorId: vendedores.some((v) => v.id === anterior) ? anterior : undefined,
  }
}
