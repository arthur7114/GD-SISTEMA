/**
 * GRANDESIGN Design System — PageSkeletons
 *
 * Esqueletos usados pelos `loading.tsx` enquanto o servidor monta a página.
 * Mantêm sidebar, cabeçalho e título reais e só desenham a forma do conteúdo,
 * para a navegação responder no clique mesmo com a resposta demorando.
 */

import type { CSSProperties, ReactNode } from "react"
import { PageLayout } from "@/components/ui/pageLayout"
import { operationalListShellClass } from "@/components/ui/operational-list-styles"
import { cn } from "@/lib/utils"

function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div style={style} className={cn("animate-pulse rounded-md bg-[#ece5d8] motion-reduce:animate-none", className)} />
}

function Loading({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <PageLayout title={title} pageBackground="bg-[#F7F4EE]">
      <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
        <span className="sr-only">Carregando…</span>
        {children}
      </div>
    </PageLayout>
  )
}

function Header({ title, action = true }: { title?: string; action?: boolean }) {
  return (
    <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="space-y-2">
        {title ? (
          <h1 className="text-xl font-bold tracking-tight text-[#393316] md:text-2xl">{title}</h1>
        ) : (
          <Bone className="h-7 w-64 max-w-full" />
        )}
        <Bone className="h-4 w-44" />
      </div>
      {action ? <Bone className="h-10 w-32 rounded-lg" /> : null}
    </section>
  )
}

function TableRows({ columns, rows }: { columns: number; rows: number }) {
  const widths = ["w-10", "w-20", "w-28", "w-full", "w-24", "w-20", "w-16", "w-8"]
  return (
    <div className="divide-y divide-[#f0ebe2]">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-4 px-4 py-4 md:px-5">
          {Array.from({ length: columns }, (_, col) => (
            <Bone
              key={col}
              className={cn(
                "h-4 shrink-0",
                widths[col % widths.length],
                widths[col % widths.length] === "w-full" && "min-w-0 flex-1",
                col > 2 && col < columns - 1 && "hidden md:block"
              )}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Listas operacionais: contas, transações, obras, orçamentos, pedidos, clientes. */
export function ListPageSkeleton({
  title,
  tabs = 0,
  columns = 7,
  rows = 8,
  action = true,
}: {
  title?: string
  tabs?: number
  columns?: number
  rows?: number
  action?: boolean
}) {
  return (
    <Loading title={title}>
      <Header title={title} action={action} />

      <section className={cn(operationalListShellClass, "space-y-3 px-4 py-4 md:px-5")}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <Bone className="h-10 min-w-0 flex-1 rounded-lg" />
          <div className="flex gap-2">
            <Bone className="h-10 w-48 rounded-lg" />
            <Bone className="h-10 w-32 rounded-lg" />
          </div>
        </div>
        {tabs > 0 ? (
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: tabs }, (_, index) => (
              <Bone key={index} className="h-8 w-24 rounded-lg" />
            ))}
          </div>
        ) : null}
      </section>

      <section className={cn(operationalListShellClass, "overflow-hidden")}>
        <div className="border-b border-[#ece6db] bg-[#faf8f3] px-4 py-3 md:px-5">
          <Bone className="h-3 w-40" />
        </div>
        <TableRows columns={columns} rows={rows} />
      </section>
    </Loading>
  )
}

/** Dashboard financeiro: KPIs, gráfico, maiores despesas, saldos e agendas. */
export function DashboardSkeleton() {
  return (
    <Loading title="Dashboard Financeiro">
      <section className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <Bone className="h-8 w-56" />
          <p className="text-sm text-[#6F6556]">Caixa, resultado e agenda financeira.</p>
        </div>
        <Bone className="h-10 w-full rounded-lg lg:w-80" />
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className={cn(operationalListShellClass, "space-y-3 p-4")}>
            <Bone className="h-3 w-24" />
            <Bone className="h-7 w-36" />
            <Bone className="h-3 w-28" />
          </div>
        ))}
      </section>

      <section className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.92fr)] xl:grid-cols-[minmax(0,1.75fr)_minmax(340px,0.92fr)]">
        <div className={cn(operationalListShellClass, "space-y-4 p-4")}>
          <div className="flex items-center justify-between">
            <Bone className="h-4 w-40" />
            <Bone className="h-8 w-36 rounded-lg" />
          </div>
          <div className="flex h-56 items-end gap-3 md:h-64">
            {[45, 70, 55, 85, 60, 75].map((height, index) => (
              <Bone key={index} className="flex-1 rounded-b-none" style={{ height: `${height}%` }} />
            ))}
          </div>
        </div>
        <SideListCard rows={5} />
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(260px,0.82fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="md:col-span-2 xl:col-span-1">
          <SideListCard rows={3} />
        </div>
        <SideListCard rows={4} />
        <SideListCard rows={4} />
      </section>
    </Loading>
  )
}

function SideListCard({ rows }: { rows: number }) {
  return (
    <div className={cn(operationalListShellClass, "space-y-4 p-4")}>
      <Bone className="h-4 w-36" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Bone className="h-3.5 w-3/4" />
            <Bone className="h-3 w-1/3" />
          </div>
          <Bone className="h-4 w-20" />
        </div>
      ))}
    </div>
  )
}

/** Telas de detalhe e formulário: obra, orçamento, pedido de compra, cliente. */
export function DetailPageSkeleton({ title }: { title?: string }) {
  return (
    <Loading title={title}>
      <section className={cn(operationalListShellClass, "flex items-start justify-between gap-4 p-5 md:p-6")}>
        <div className="min-w-0 flex-1 space-y-3">
          <Bone className="h-7 w-full max-w-md" />
          <Bone className="h-4 w-32" />
        </div>
        <Bone className="h-8 w-24 rounded-lg" />
      </section>

      <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <div className={cn(operationalListShellClass, "space-y-5 p-5")}>
          <Bone className="h-4 w-48" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="space-y-2">
                <Bone className="h-3 w-16" />
                <Bone className="h-5 w-12" />
              </div>
            ))}
          </div>
          <Bone className="h-9 w-full max-w-xs rounded-lg" />
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="space-y-2">
                <Bone className="h-3 w-20" />
                <Bone className="h-4 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <SideListCard rows={2} />
          <SideListCard rows={2} />
        </div>
      </section>

      <section className={cn(operationalListShellClass, "space-y-4 p-5")}>
        <Bone className="h-4 w-40" />
        <TableRows columns={5} rows={3} />
      </section>
    </Loading>
  )
}

/** Relatórios: filtros, indicadores e tabela/gráfico principal. */
export function ReportSkeleton({ title }: { title?: string }) {
  return (
    <Loading title={title}>
      <Header title={title} action={false} />

      <section className={cn(operationalListShellClass, "flex flex-col gap-3 px-4 py-4 md:flex-row md:px-5")}>
        <Bone className="h-10 w-full rounded-lg md:w-56" />
        <Bone className="h-10 w-full rounded-lg md:w-40" />
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className={cn(operationalListShellClass, "space-y-3 p-4")}>
            <Bone className="h-3 w-24" />
            <Bone className="h-6 w-32" />
          </div>
        ))}
      </section>

      <section className={cn(operationalListShellClass, "overflow-hidden")}>
        <div className="border-b border-[#ece6db] bg-[#faf8f3] px-4 py-3 md:px-5">
          <Bone className="h-3 w-40" />
        </div>
        <TableRows columns={6} rows={8} />
      </section>
    </Loading>
  )
}
