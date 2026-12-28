import Link from "next/link"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { PageLayout } from "@/components/ui/pageLayout"
import { ETAPAS_FUNIL, NOME_ETAPA } from "@/services/leads/funil"
import { vendedorAtual } from "../access"
import { origens } from "../model"
import { prisma } from "@/lib/prisma"
import { carregar } from "./dados"
import { metricas, periodo, roas, type Resumo } from "./metricas"

export const dynamic = "force-dynamic"
const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const custo = (valor: number | null, n = 1) => (valor === null || !n ? "—" : real.format(valor / 100 / n))
const taxa = (n: number, d: number) =>
  d ? ((100 * n) / d).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "—"
const data = (s: string) => s.split("-").reverse().join("/")
const painel = "min-w-0 rounded-2xl border bg-card p-4 md:p-5 space-y-3"
const tabela =
  "w-full text-sm text-right tabular-nums whitespace-nowrap [&_th]:px-3 [&_td]:px-3 [&_th]:py-3 [&_td]:py-3 [&_tr]:border-b [&_thead]:bg-muted [&_thead]:text-muted-foreground [&_th:first-child]:text-left [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_tbody_th]:bg-card [&_thead_th]:bg-muted [&_th]:whitespace-normal [&_th:first-child]:w-36 [&_th:first-child]:min-w-32 [&_th:first-child]:break-words [&_thead]:text-xs"
const cabecalho = (
  <>
    <th>Leads</th>
    <th>Com orçamento</th>
    <th>Conversão em orçamento</th>
    <th>Com proposta</th>
    <th>Obras</th>
    <th>Conversão em venda</th>
  </>
)
function Valores({ r }: { r: Resumo }) {
  return (
    <>
      <td>{r.leads}</td>
      <td>{r.orcados}</td>
      <td>{taxa(r.orcados, r.leads)}</td>
      <td>{r.propostas}</td>
      <td>{r.obras}</td>
      <td className="font-semibold">{taxa(r.ganhos, r.leads)}</td>
    </>
  )
}

export default async function Conversao({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string; anuncio?: string }>
}) {
  if (!(await vendedorAtual())?.gestor) redirect("/sem-acesso")
  const params = await searchParams
  const ontem = periodo()!.fim
  const ultima = await prisma.meta_gasto_dia.findFirst({
    where: { dia: { lte: new Date(ontem) } },
    orderBy: { dia: "desc" },
    select: { dia: true },
  })
  const corte = ultima?.dia.toISOString().slice(0, 10)
  const fim = params.ate ?? corte ?? ontem
  const p = periodo(params.de, fim)
  if (!p)
    return (
      <PageLayout title="Conversão">
        <p className="p-6">
          Selecione até 366 dias, sem datas futuras.{" "}
          <Link className="underline" href="/comercial/conversao">
            Redefinir período
          </Link>
        </p>
      </PageLayout>
    )
  const base = await carregar(p.inicio, p.fim)
  const ad = typeof params.anuncio === "string" && /^\d{5,40}$/.test(params.anuncio) ? params.anuncio : null
  const voltar = "/comercial/conversao?de=" + p.inicio + "&ate=" + p.fim
  const gastos = base.gastos.filter((g) => !ad || g.ad === ad)
  const leads = base.leads.filter((l) => !ad || l.ad === ad)
  const fechamentos = base.fechamentos.filter((f) => !ad || f.ad === ad)
  const dias = new Set(base.gastos.map((g) => g.dia)).size
  const { anuncios, vendedores, pago, total, gasto, etapa, semAd } = metricas(leads, gastos)
  const completo = dias === p.dias
  const investimento = completo && gastos.length ? gasto : null
  const nomes = new Map(anuncios.map((a) => [a.id, a.nome]))
  const indicadores = [
    ["Leads", total.leads, "Primeiro contato no período"],
    ["Com orçamento", total.orcados, taxa(total.orcados, total.leads) + " dos leads"],
    ["Com proposta", total.propostas, taxa(total.propostas, total.leads) + " dos leads"],
    ["Obras fechadas", total.obras, total.ganhos + " leads ganhos · " + taxa(total.ganhos, total.leads)],
  ] as const
  return (
    <PageLayout title="Conversão e custos">
      <a href="#main-conversao" className="sr-only focus:not-sr-only">
        Pular para os indicadores
      </a>
      <div className="mx-auto w-full max-w-7xl min-w-0 space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/comercial" className="text-sm underline">
              Fila comercial
            </Link>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Conversão e custos</h1>
          </div>
          <form className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              De
              <input
                className="mt-1 block rounded-lg border bg-card p-2"
                type="date"
                name="de"
                aria-label="De"
                required
                defaultValue={p.inicio}
              />
            </label>
            <label className="text-sm">
              Até
              <input
                className="mt-1 block rounded-lg border bg-card p-2"
                type="date"
                name="ate"
                aria-label="Até"
                required
                defaultValue={p.fim}
              />
            </label>
            {ad && <input type="hidden" name="anuncio" value={ad} />}
            <Button type="submit">Aplicar</Button>
          </form>
        </div>
        <p className="text-sm text-muted-foreground">
          Leads que chegaram de {data(p.inicio)} a {data(p.fim)} e seus resultados até hoje.{" "}
          <a className="underline" href="#fechamentos">
            Ver obras pela data de fechamento
          </a>
        </p>
        {ad && (
          <div className="flex flex-wrap justify-between gap-2 rounded-xl border bg-card p-3 text-sm">
            <strong>
              {nomes.get(ad) || "Anúncio"} · {ad}
            </strong>
            <Link className="underline" href={voltar}>
              Ver todos os anúncios
            </Link>
          </div>
        )}
        <div id="main-conversao" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {indicadores.map(([nome, n, desc]) => (
            <div key={nome} className={painel}>
              <h2 className="text-sm font-medium">{nome}</h2>
              <p className="text-3xl font-bold tabular-nums">{n}</p>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </div>
          ))}
        </div>
        <section className={painel}>
          <h2 className="text-lg font-semibold">Investimento em anúncios</h2>
          {corte && (
            <p className="text-sm text-muted-foreground">
              Último dia importado da Meta em {data(corte)}. Atualização diária às 6h10, no horário de
              Fortaleza.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ["Faturamento contratado", custo(total.receita)],
              ["Atribuído aos anúncios", custo(pago.receita)],
              ["ROAS atribuído", roas(pago.receita, investimento)],
              ["Gasto da Meta", custo(gastos.length ? gasto : null)],
              ["Custo por orçamento", custo(investimento, pago.orcamentos)],
              ["Custo por obra fechada", custo(investimento, pago.obras)],
            ].map(([titulo, v]) => (
              <div key={titulo} className="rounded-xl bg-muted p-4">
                <p className="text-sm">{titulo}</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            O faturamento soma o valor contratado das obras existentes, independentemente do recebimento. O
            ROAS divide o valor atribuído aos anúncios pelo gasto da Meta. Cada 1× equivale a R$ 1 contratado
            por real investido.
          </p>
          {!completo && (
            <p role="status" className="font-semibold text-sm">
              Gasto parcial. Há dados em {dias} de {p.dias} dias. ROAS e custos unitários ocultos até
              completar o período.
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {ad
              ? "Gasto do anúncio selecionado."
              : "Inclui todo o gasto registrado, inclusive anúncios sem vendas."}{" "}
            Dividimos por {pago.orcamentos} orçamentos (inclui versões) ou {pago.obras} obras de leads com
            anúncio e gasto correspondente. {total.leads - pago.leads} leads ficaram fora desse cálculo.
          </p>
        </section>
        <section className={painel}>
          <h2 className="text-lg font-semibold">Por anúncio</h2>
          <p className="text-sm text-muted-foreground">
            Conversão = parcela dos leads com pelo menos um orçamento ou uma obra. Cada lead conta uma vez nas
            taxas. Clique no anúncio para filtrar o painel.
          </p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Resultados por anúncio">
            <table className={tabela}>
              <thead>
                <tr>
                  <th>Anúncio</th>
                  <th>Gasto</th>
                  <th>Faturamento</th>
                  <th>ROAS</th>
                  <th>Por orçamento</th>
                  <th>Por obra</th>
                  {cabecalho}
                  <th>Orçamentos</th>
                </tr>
              </thead>
              <tbody>
                {anuncios.map((a) => (
                  <tr key={a.id}>
                    <th scope="row" className="max-w-40 whitespace-normal">
                      <Link className="underline underline-offset-2" href={voltar + "&anuncio=" + a.id}>
                        {a.nome}
                      </Link>
                      <span className="block break-all font-mono text-xs font-normal text-muted-foreground">
                        {a.id}
                      </span>
                    </th>
                    <td>{custo(a.gasto)}</td>
                    <td>{custo(a.receita)}</td>
                    <td className="font-semibold">{roas(a.receita, completo ? a.gasto : null)}</td>
                    <td>{custo(completo ? a.gasto : null, a.orcamentos)}</td>
                    <td>{custo(completo ? a.gasto : null, a.obras)}</td>
                    <Valores r={a} />
                    <td>{a.orcamentos}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Sem ID de anúncio</th>
                  <td>—</td>
                  <td>{custo(semAd.receita)}</td>
                  <td colSpan={3}>—</td>
                  <Valores r={semAd} />
                  <td>{semAd.orcamentos}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className={painel}>
          <h2 className="text-lg font-semibold">Por vendedor</h2>
          <p className="text-sm text-muted-foreground">
            O vendedor do fechamento tem prioridade. Depois usamos o vendedor do orçamento mais recente ou do
            atendimento confirmado. Em registros antigos, usamos o autor do primeiro orçamento ou o atendente
            identificado. Contas compartilhadas podem agrupar vendas.
          </p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Resultados por vendedor">
            <table className={tabela}>
              <thead>
                <tr>
                  <th>Responsável</th>
                  {cabecalho}
                </tr>
              </thead>
              <tbody>
                {vendedores.map((v) => (
                  <tr key={v.nome}>
                    <th scope="row">{v.nome}</th>
                    <Valores r={v} />
                  </tr>
                ))}
              </tbody>
            </table>
            {!leads.length && <p className="py-3 text-sm">Sem leads no período.</p>}
          </div>
        </section>
        <section className={painel}>
          <h2 className="text-lg font-semibold">Conversão por etapa</h2>
          <p className="text-sm text-muted-foreground">
            Cada etapa mostra quantos leads passaram por ela e quantos desses fecharam obra. O mesmo lead pode
            passar por várias etapas ou pular algumas.
          </p>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Resultados por etapa">
            <table className={tabela}>
              <thead>
                <tr>
                  <th>Etapa</th>
                  <th>Agora</th>
                  <th>Passaram</th>
                  <th>Alcance</th>
                  <th>Ganhos</th>
                  <th>Conversão em venda</th>
                </tr>
              </thead>
              <tbody>
                {ETAPAS_FUNIL.map((e) => {
                  const r = etapa(e)
                  return (
                    <tr key={e}>
                      <th scope="row">{NOME_ETAPA[e]}</th>
                      <td>{r.agora}</td>
                      <td>{r.leads}</td>
                      <td>
                        <div className="flex items-center justify-end gap-3">
                          <div className="h-2 w-24 overflow-hidden rounded bg-muted">
                            <div
                              className="h-full rounded bg-primary"
                              style={{ width: taxaCss(r.leads, total.leads) }}
                            />
                          </div>
                          {taxa(r.leads, total.leads)}
                        </div>
                      </td>
                      <td>{r.ganhos}</td>
                      <td>{taxa(r.ganhos, r.leads)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section id="fechamentos" className={painel}>
          <h2 className="text-lg font-semibold">{fechamentos.length} obras abertas no período</h2>
          <p className="text-sm text-muted-foreground">
            Pela data de criação da obra, inclusive clientes que chegaram antes do período.{" "}
            {fechamentos.filter((f) => f.ad).length} com anúncio identificado.
          </p>
          {fechamentos.map((f) => (
            <div key={f.id} className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-sm">
              <strong>Obra #{f.id}</strong>
              <span>{f.origem ? origens[f.origem as keyof typeof origens] : "Sem vínculo"}</span>
              {f.anterior && <span>Já tinha orçamento</span>}
              {f.ad && (
                <span>
                  {nomes.get(f.ad) || "Anúncio"} · {f.ad}
                </span>
              )}
              <span className="text-muted-foreground">{f.entrada && "Entrada em " + data(f.entrada)}</span>
              {f.lead && (
                <Link className="ml-auto underline" href={"/comercial?aba=ganhos&lead=" + f.lead}>
                  Lead #{f.lead}
                </Link>
              )}
            </div>
          ))}
        </section>
      </div>
    </PageLayout>
  )
}
function taxaCss(n: number, total: number) {
  return (total ? (100 * n) / total : 0) + "%"
}
