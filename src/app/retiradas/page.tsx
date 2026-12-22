import { redirect } from "next/navigation"

import { getTodayDateOnly } from "@/lib/date-only"
import { isAdminOrDev } from "@/lib/rbac"
import { normalizarMes } from "@/lib/retiradas/calculo"
import { lerHistorico, lerPainel, lerResumoMes } from "@/lib/retiradas/dados"

import RetiradasClient from "./_components/RetiradasClient"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function RetiradasPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  // Só Admin/Dev. A rota não está no catálogo de módulos de propósito:
  // papel sem configuração herdaria acesso.
  if (!(await isAdminOrDev())) redirect("/")

  const { mes } = await searchParams
  const [painel, historico, resumo] = await Promise.all([
    lerPainel(),
    lerHistorico(),
    lerResumoMes(normalizarMes(mes, getTodayDateOnly())),
  ])
  return <RetiradasClient painel={painel} historico={historico} resumo={resumo} abaInicial={mes ? "mes" : "retirar"} />
}
