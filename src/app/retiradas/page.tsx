import { redirect } from "next/navigation"

import { isAdminOrDev } from "@/lib/rbac"
import { lerHistorico, lerPainel } from "@/lib/retiradas/dados"

import RetiradasClient from "./_components/RetiradasClient"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function RetiradasPage() {
  // Só Admin/Dev. A rota não está no catálogo de módulos de propósito:
  // papel sem configuração herdaria acesso.
  if (!(await isAdminOrDev())) redirect("/")

  const [painel, historico] = await Promise.all([lerPainel(), lerHistorico()])
  return <RetiradasClient painel={painel} historico={historico} />
}
