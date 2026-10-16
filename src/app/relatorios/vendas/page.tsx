import type { Metadata } from "next"

import { prisma } from "@/lib/prisma"
import { getVendas } from "@/actions/relatorios/get-vendas"

import VendasClient from "./_components/VendasClient"

export const metadata: Metadata = {
  title: "Vendas | GRANDESIGN",
  description: "Relatório de vendas: obras fechadas, valor contratado e ticket médio por período.",
}

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function VendasPage() {
  const [cidades, initialData] = await Promise.all([
    prisma.cidades.findMany({
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    }),
    getVendas(),
  ])

  return <VendasClient cidades={cidades} initialData={initialData} />
}
