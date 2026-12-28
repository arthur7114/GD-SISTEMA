import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { variantesTelefone } from "@/services/leads/leads-captura"
import { etapaDoFunil, NOME_ETAPA, proximaAcao } from "@/services/leads/funil"
import { campo, horario, origens, type Acao } from "./model"
import Registro from "./Registro"

const historicoLabel: Record<string, string> = {
  PROPOSTA_ENVIADA: "Proposta enviada", PROPOSTA_PENDENTE: "Proposta para conferir",
  PROXIMA_ACAO: "Próxima ação", ATENDIMENTO_INICIADO: "Atendimento iniciado",
  AGUARDANDO_CLIENTE: "Aguardando cliente", VISITA_AGENDADA: "Visita agendada",
  AGUARDANDO_FECHAMENTO: "Aguardando fechamento", PERDIDO: "Perda registrada",
  REATIVADO: "Atendimento reativado", ORIGEM_CORRIGIDA: "Origem informada",
  ORCAMENTO_CRIADO: "Orçamento criado", CONTRATO_ENVIADO: "Contrato enviado",
  CONTRATO_ASSINADO: "Assinatura confirmada", ENTRADA_RECEBIDA: "Entrada recebida",
  SUGESTAO_PERDA: "Sugestão de perda para revisão", OBRA_FECHADA: "Obra lançada",
  OBRA_CANCELADA: "Obra cancelada", RECUPERADO: "Histórico conciliado",
}

export default async function Atendimento({ id, gestor, obras }: { id: number; gestor: boolean; obras: boolean }) {
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      eventos: { orderBy: [{ ocorrido_em: "desc" }, { id: "desc" }] },
      orcamentos: {
        where: { excluido: false }, orderBy: { id: "desc" },
        select: { obra: { select: { id: true, status_pagamento_entrada: true, link_contrato_assinado: true } }, id: true, titulo: true, status: true, createdBy: { select: { name: true } } },
      },
    },
  })
  if (!lead) return <p>Lead não encontrado.</p>
  const candidatos = await prisma.orcamento.findMany({
    where: {
      lead_id: null, status: "ABERTO", excluido: false,
      ...(lead.cliente_id ? { cliente_id: lead.cliente_id } : { cliente: { telefone_e164: { in: variantesTelefone(lead.telefone) } } }),
    },
    select: { id: true, titulo: true, cliente: { select: { nome: true } } }, orderBy: { id: "desc" },
  })
  const motivos = await prisma.motivo_perda.findMany({
    where: { ativo: true }, select: { id: true, nome: true }, orderBy: { ordem: "asc" },
  })
  const { eventos, orcamentos, status } = lead
  const pendencias = eventos.filter(e => ["PROPOSTA_ENVIADA", "PROPOSTA_PENDENTE"].includes(e.tipo) && !e.orcamento_id)
    .map(e => ({ id: String(e.id), nome: horario(e.ocorrido_em) + (e.tipo === "PROPOSTA_PENDENTE" ? " · conferir na conversa" : " · sem orçamento") }))
  const acoes: Acao[] = []
  if (status === "PERDIDO") acoes.push("REATIVADO")
  else {
    if (status !== "GANHO") {
      if (orcamentos.some(o => o.status === "ABERTO")) acoes.push("PROPOSTA_ENVIADA")
      acoes.push("PROXIMA_ACAO", "ATENDIMENTO_INICIADO", "AGUARDANDO_CLIENTE", "VISITA_AGENDADA", "AGUARDANDO_FECHAMENTO")
      if (candidatos.length) acoes.push("ORCAMENTO_CRIADO")
      acoes.push("PERDIDO")
    }
    if (orcamentos.some(o => o.status !== "PERDIDO")) acoes.push("CONTRATO_ENVIADO", "CONTRATO_ASSINADO")
  }
  if (!lead.meta_ad_id && (gestor || lead.origem === "NAO_INFORMADA")) acoes.push("ORIGEM_CORRIGIDA")
  const ordenados = [...eventos].reverse()
  const proxima = proximaAcao(status, ordenados)
  const versao = String(eventos.reduce((n, e) => e.id > n ? e.id : n, BigInt(0)))
  const historico = eventos.filter(e => Object.hasOwn(historicoLabel, e.tipo))
  const sugestao = eventos.find(e => ["SUGESTAO_PERDA", "CLIENTE_RESPONDEU", "REATIVADO", "PROPOSTA_ENVIADA", "PERDIDO", "OBRA_FECHADA"].includes(e.tipo))
  return (
    <section className="grid gap-6 rounded-2xl border bg-card p-4 text-sm md:grid-cols-2 md:p-6">
      <div className="min-w-0 space-y-3 break-words">
        <h2 className="text-xl font-semibold">{lead.nome || "Lead"} · #{lead.id}</h2>
        <p>{lead.telefone} · {origens[lead.origem]} {lead.meta_ad_id || lead.origem_detalhe}</p>
        <p className="rounded-lg bg-gd-creme-suave p-3">
          <strong>{NOME_ETAPA[etapaDoFunil(status, ordenados)]}</strong> · {proxima.responsavel} · {proxima.proximo}
        </p>
        {orcamentos.map(o => <div key={o.id}>
          <Link className="font-medium underline" href={`/orcamento/detalhes/${o.id}`}>#{o.id} · {o.titulo || "Orçamento"}</Link>
          <p>{o.createdBy?.name || "Sem autor"} · {eventos.filter(e => e.tipo === "PROPOSTA_ENVIADA" && e.orcamento_id === o.id).length} envios registrados</p>
          {obras && o.obra && <div className="mt-2 rounded-lg border p-3">
            <Link className="font-semibold underline" href={`/obras/${o.obra.id}`}>Obra #{o.obra.id}</Link>
            <p>Entrada {o.obra.status_pagamento_entrada === "EFETUADO" ? "recebida" : "pendente"} · {o.obra.link_contrato_assinado?.trim() ? "Contrato assinado anexado" : "Sem anexo de contrato assinado"}</p>
            <p className="text-xs text-muted-foreground">Dados da obra, independentes das confirmações manuais.</p>
          </div>}
        </div>)}
        {candidatos.length > 0 && <p>{candidatos.length} orçamento(s) disponível(is) para vínculo. Confira o cliente e o telefone antes de confirmar.</p>}
        {pendencias.length > 0 && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Há registros de proposta sem orçamento vinculado. Confira a conversa antes de registrar ou reenviar.</p>}
        <h3 className="font-semibold">Histórico comercial</h3>
        <ol className="max-h-72 divide-y overflow-auto" aria-label="Histórico comercial">
          {historico.map(e => {
            const data = campo(e.dados, "visita_em") || campo(e.dados, "retorno_em")
            const autor = campo(e.dados, "vendedor") || e.origem
            const motivo = campo(e.dados, "motivo")
            const revisao = e.dados && typeof e.dados === "object" && "revisao" in e.dados ? Number(e.dados.revisao) : 0
            return <li className="py-2" key={String(e.id)}>
              <p className="text-xs text-muted-foreground">{horario(e.ocorrido_em)} · {autor}</p>
              {e.tipo === "PROPOSTA_PENDENTE" && e.orcamento_id ? "Proposta conferida" : historicoLabel[e.tipo]}
              {e.orcamento_id && ` · #${e.orcamento_id}`}{motivo && ` · ${motivo}`}{revisao > 0 && ` · versão ${revisao}`}
              {data && Number.isFinite(Date.parse(data)) && ` · ${horario(data)}`}
              <p>{campo(e.dados, "detalhe")}</p>
            </li>
          })}
          {!historico.length && <li>Sem registros de venda ou proposta.</li>}
        </ol>
      </div>
      <div className="min-w-0">
        <h2 className="mb-2 text-lg font-semibold">Registrar atendimento</h2>
        <p className="mb-4 text-muted-foreground">Este registro não envia mensagens nem altera pagamentos.</p>
        {sugestao?.tipo === "SUGESTAO_PERDA" && status !== "PERDIDO" && status !== "GANHO" &&
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-amber-900">Sugestão para revisar · {campo(sugestao.dados, "motivo")}. Confira a conversa antes de decidir.</p>}
        <Registro key={lead.id + "-" + versao} lead={lead.id} versao={versao} acoes={acoes}
          candidatos={candidatos.map(o => ({ id: o.id, nome: o.cliente.nome + " · " + (o.titulo || "Orçamento") }))}
          orcamentos={orcamentos.filter(o => o.status !== "PERDIDO").map(o => ({ id: o.id, nome: o.titulo || "Orçamento", aberto: o.status === "ABERTO" }))}
          motivos={motivos} pendencias={pendencias} />
      </div>
    </section>
  )
}
