import Link from "next/link"
import { redirect } from "next/navigation"
import type { Prisma } from "@prisma/client"
import { PageLayout } from "@/components/ui/pageLayout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { prisma } from "@/lib/prisma"
import { etapaDoFunil, NOME_ETAPA, proximaAcao, TIPOS_DO_FUNIL } from "@/services/leads/funil"
import NovaOportunidade from "./NovaOportunidade"
import Atendimento from "./Atendimento"
import { vendedorAtual } from "./access"
import { campo, horario, origens } from "./model"

export const dynamic = "force-dynamic"

const tamanho = 25
const abas = {
  fila: "Atendimentos", retornos: "Retornos e visitas", prontos: "Sem envio confirmado", conciliar: "Conciliar propostas", vincular: "Sem vínculo", perdidos: "Perdidos", ganhos: "Ganhos",
}
type Aba = keyof typeof abas
const painel = "divide-y rounded-2xl border bg-card text-sm"
const linha = "grid gap-2 p-4 sm:grid-cols-[2fr_2fr_1fr] sm:items-center"
const acao = "font-semibold underline underline-offset-4 sm:justify-self-end"

async function Perdas() {
  const eventos = await prisma.lead_evento.findMany({
    where: { tipo: "PERDIDO" }, select: { dados: true, lead: { select: { meta_ad_id: true } } },
  })
  const grupos = new Map<string, number>()
  for (const e of eventos) {
    const grupo = [
      campo(e.dados, "motivo") || "Sem motivo",
      campo(e.dados, "vendedor") || "Sem vendedor registrado",
      campo(e.dados, "anuncio") || e.lead.meta_ad_id || "Sem anúncio identificado",
    ].join(" · ")
    grupos.set(grupo, (grupos.get(grupo) || 0) + 1)
  }
  return <details className="rounded-xl border bg-card p-4 text-sm">
    <summary className="cursor-pointer font-semibold">{eventos.length} perdas históricas por motivo, vendedor que registrou e anúncio</summary>
    <p className="my-2">Inclui oportunidades reativadas. Uma oportunidade pode ter várias perdas.</p>
    {Array.from(grupos).sort((a,b) => b[1] - a[1]).map(([nome,total]) =>
      <p key={nome} className="border-t py-2"><strong>{total}</strong> · {nome}</p>)}
  </details>
}

function pendencia(hora: Date | null) {
  if (!hora) return "Sem data"
  const horas = Math.max(0, Math.floor((Date.now() - hora.getTime() - 10800000) / 3600000))
  return horas < 1 ? "Há menos de 1h" : horas < 24 ? `Há ${horas}h` : `Há ${Math.floor(horas / 24)} dias`
}

export default async function Comercial({ searchParams }: { searchParams: Promise<Record<string,string | string[] | undefined>> }) {
  const usuario = await vendedorAtual()
  if (!usuario) redirect("/sem-acesso")
  const params = await searchParams
  const aba = typeof params.aba === "string" && Object.hasOwn(abas, params.aba) ? params.aba as Aba : "fila"
  const q = typeof params.q === "string" ? params.q.trim().slice(0,100) : ""
  const lead = Number(params.lead)
  const numero = Number(q)
  const id = Number.isInteger(numero) && numero > 0 && numero < 2147483648 ? numero : -1
  const pagina = Math.max(1, Math.min(100000, Math.floor(Number(params.pagina)) || 1))
  const busca = { contains: q, mode: "insensitive" as const }
  const link = (pagina: number, selecionado?: number) =>
    `/comercial?aba=${aba}&q=${encodeURIComponent(q)}&pagina=${pagina}${selecionado ? "&lead=" + selecionado : ""}`
  const orcamentos = aba === "vincular" || aba === "prontos"
  // Só o agendamento mais recente continua valendo após uma mudança de etapa.
  const agenda = aba === "retornos" ? await prisma.$queryRaw<{lead_id:number; data:string}[]>`
    SELECT lead_id, data FROM (
      SELECT DISTINCT ON (lead_id) lead_id, coalesce(dados->>'retorno_em', dados->>'visita_em') AS data
      FROM lead_evento
      WHERE tipo IN ('VISITA_AGENDADA','PROXIMA_ACAO','AGUARDANDO_CLIENTE','PERDIDO',
        'OBRA_FECHADA','REATIVADO','AGUARDANDO_FECHAMENTO','PROPOSTA_ENVIADA','ORCAMENTO_CRIADO')
      ORDER BY lead_id, ocorrido_em DESC, id DESC
    ) a WHERE data IS NOT NULL ORDER BY data, lead_id
  ` : []
  const retornos = new Map(agenda.map((r, index) => [r.lead_id, { ...r, index }]))
  const where: Prisma.leadWhereInput = {
    ...(aba === "retornos" ? { id: { in: agenda.map(r => r.lead_id) } } : {}),
    status: aba === "retornos" ? { not: "GANHO" } : aba === "ganhos" ? "GANHO" : aba === "perdidos" ? "PERDIDO" : { notIn: ["GANHO", "PERDIDO"] },
    ...(aba === "conciliar" ? { eventos: { some: {
      orcamento_id: null, tipo: { in: ["PROPOSTA_ENVIADA", "PROPOSTA_PENDENTE"] },
    } } } : {}),
    ...(q ? { OR: [{ nome: busca }, { telefone: busca }, { id }, { orcamentos: { some: { id } } }] } : {}),
  }
  const filtro: Prisma.orcamentoWhereInput = {
    excluido: false,
    ...(aba === "vincular" ? { lead_id: null } : {
      status: "ABERTO",
      lead: { status: { notIn: ["PERDIDO", "GANHO"] } },
      lead_eventos: { none: { tipo: "PROPOSTA_ENVIADA" } },
    }),
    ...(q ? { OR: [{ id }, { titulo: busca }, { cliente: { nome: busca } }, { cliente: { telefone_e164: busca } }] } : {}),
  }
  const antigos = await prisma.orcamento.count({ where: {
    status: "ABERTO", excluido: false,
    lead: { status: { notIn: ["PERDIDO", "GANHO"] } },
    lead_eventos: { none: { tipo: "PROPOSTA_ENVIADA" } },
    data_criacao: { lte: new Date(Date.now() - (24 + 3) * 3600000) },
  } })
  const paginar = { take: tamanho, skip: tamanho * (pagina - 1) }
  const total = orcamentos ? await prisma.orcamento.count({ where: filtro }) : await prisma.lead.count({ where })
  if (aba === "retornos") {
    const filtrados = await prisma.lead.findMany({ where, select: { id: true } })
    where.id = { in: filtrados.map(l => l.id)
      .sort((a,b) => retornos.get(a)!.index - retornos.get(b)!.index)
      .slice(paginar.skip, paginar.skip + tamanho) }
    paginar.skip = 0
  }
  const leads = orcamentos ? [] : await prisma.lead.findMany({
    where, ...paginar, orderBy: [{ updated_at: "desc" }, { id: "desc" }],
    select: {
      id: true, nome: true, telefone: true, status: true, origem: true, motivo_perda: { select: { nome: true } },
      eventos: {
        where: { tipo: { in: [...TIPOS_DO_FUNIL] } }, orderBy: [{ ocorrido_em: "asc" }, { id: "asc" }],
        select: { tipo: true, ocorrido_em: true, dados: true, orcamento_id: true },
      },
    },
  })
  if (aba === "retornos") leads.sort((a,b) => retornos.get(a.id)!.index - retornos.get(b.id)!.index)
  const orcs = !orcamentos ? [] : await prisma.orcamento.findMany({
    where: filtro, ...paginar, orderBy: { id: aba === "vincular" ? "desc" : "asc" },
    select: {
      id: true, titulo: true, lead_id: true, cliente_id: true, status: true, lancado_obra: true, data_criacao: true, createdBy: { select: { name: true } },
      cliente: { select: { nome: true, telefone_e164: true } },
    },
  })
  return <PageLayout title="Comercial">
    <main className="mx-auto w-full max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">Fila comercial</h1>
        <div className="flex flex-wrap gap-2">
          {usuario.gestor && <Button asChild><Link href="/comercial/conversao">Conversão e custos</Link></Button>}
          <Button variant="outline" asChild><Link href="/orcamento">Orçamentos</Link></Button>
        </div>
      </div>
      {Number.isInteger(lead) && lead > 0 && lead < 2147483648 &&
        <><Link href={link(pagina)} className={acao}>Voltar à lista</Link><Atendimento id={lead} gestor={usuario.gestor} obras={usuario.obras} /></>}
      <nav aria-label="Etapas comerciais" className="flex flex-wrap gap-2">
        {Object.entries(abas).map(([key,titulo]) => <Button asChild key={key} size="sm" variant={aba === key ? "default" : "secondary"}>
          <Link aria-current={aba === key ? "page" : undefined} href={`/comercial?aba=${key}&q=${encodeURIComponent(q)}`}>{titulo}</Link>
        </Button>)}
      </nav>
      {antigos > 0 && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <Link href="/comercial?aba=prontos" className="font-semibold underline">{antigos} orçamento(s) há mais de 24h sem envio confirmado.</Link>{" "}
        Confira a conversa antes de enviar para evitar duplicidade.
      </p>}
      {aba === "conciliar" && <p className="text-sm">Confira a conversa e vincule o envio anterior ao orçamento correto. O registro histórico não reinicia os lembretes.</p>}
      {aba === "perdidos" && <Perdas />}
      {aba === "retornos" && <p className="text-sm">Próximos contatos e visitas por data, incluindo retornos combinados após uma perda. Horário de Fortaleza.</p>}
      {aba === "prontos" && <p className="text-sm">Orçamentos abertos, do mais antigo ao mais recente, sem envio associado à versão. Confira a conversa antes de agir.</p>}
      {aba === "vincular" && <p className="text-sm">Busque o contato em Atendimentos e escolha Vincular orçamento. Confira cliente e telefone antes de confirmar. Obras exigem revisão separada.</p>}
      <form className="flex gap-2" action="/comercial">
        <input type="hidden" name="aba" value={aba} />
        <Input key={q} name="q" defaultValue={q} aria-label="Nome, telefone ou número" placeholder="Nome, telefone ou número" />
        <Button type="submit">Buscar</Button>
        {q && <Button variant="secondary" asChild><Link href={`/comercial?aba=${aba}`}>Limpar</Link></Button>}
      </form>
      <p className="text-sm">{total} resultado(s) · Página {pagina} de {Math.max(1, Math.ceil(total/tamanho))}</p>
      <div className={painel}>
        {leads.map(l => {
          const next = proximaAcao(l.status, l.eventos)
          const ultimo = l.eventos.at(-1)
          const quando = retornos.get(l.id)?.data || campo(ultimo?.dados, "retorno_em") || campo(ultimo?.dados, "visita_em")
          return <div key={l.id} className={linha}>
            <div><strong>#{l.id} · {l.nome || l.telefone}</strong><p>{l.telefone} · {origens[l.origem]}</p></div>
            <div><strong>{NOME_ETAPA[etapaDoFunil(l.status, l.eventos)]}</strong>
              <p>{l.status === "PERDIDO" ? l.motivo_perda?.nome : [next.responsavel, next.proximo].filter(Boolean).join(" · ")}</p>
              {quando && Number.isFinite(Date.parse(quando)) && <p className="font-semibold">{Date.parse(quando) < Date.now() ? "Revisar · " : ""}{horario(quando)}</p>}
            </div>
            <Link className={acao} href={link(pagina,l.id)}>Abrir lead #{l.id}</Link>
          </div>
        })}
        {orcs.map(o => <div key={o.id} className={linha}>
          <div><Link className="font-semibold underline" href={`/orcamento/detalhes/${o.id}`}>#{o.id} · {o.titulo || o.cliente.nome}</Link>
            <p>{o.cliente.nome} · {o.cliente.telefone_e164}</p></div>
          <div>{pendencia(o.data_criacao)} · {o.createdBy?.name || "Sem autor"}</div>
          {o.lead_id ? <Link href={link(pagina,o.lead_id)} className={acao}>Abrir lead #{o.lead_id}</Link> :
            <Link href={`/comercial?q=${encodeURIComponent(o.cliente.telefone_e164 || o.cliente.nome)}`} className={acao}>Localizar lead</Link>}
          {!o.lead_id && !o.lancado_obra && o.status === "ABERTO" && o.cliente.telefone_e164 &&
            <NovaOportunidade cliente={o.cliente_id} orcamento={o.id} />}
        </div>)}
        {!leads.length && !orcs.length && <p className="p-5">Nenhum resultado nesta página.</p>}
      </div>
      <nav aria-label="Paginação" className="flex justify-between gap-4 text-sm">
        {pagina > 1 && <Link className={acao} href={link(pagina-1)}>Anterior</Link>}
        {pagina * tamanho < total && <Link className={acao} href={link(pagina+1)}>Próxima</Link>}
      </nav>
    </main>
  </PageLayout>
}
