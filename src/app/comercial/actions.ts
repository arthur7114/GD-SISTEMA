"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { variantesTelefone, chaveTelefone } from "@/services/leads/leads-captura"
import { chaveDoGd, JANELA_ORCAMENTO_DIAS } from "@/services/leads/lead-eventos"
import { gravarEvento, vendedorAtivo } from "@/services/leads/lead-eventos-repo"
import { vendedorAtual } from "./access"
import { porOrcamento, rotulos, type Acao } from "./model"

const id = z.coerce.number().int().positive().max(2147483647)
const entrada = z.object({
  vendedorId: id.optional(),
  lead: id,
  versao: z.string().regex(/^\d{1,20}$/),
  tipo: z.custom<Acao>(v => typeof v === "string" && Object.hasOwn(rotulos, v)),
  orcamento: id.optional(),
  motivo: id.optional(),
  historico: z.string().regex(/^\d{0,19}$/).optional(),
  origem: z.enum(["ORGANICO", "INDICACAO", "CLIENTE_ANTIGO", "ANUNCIO", "OUTRO"]).optional(),
  detalhe: z.string().trim().max(250).default(""),
  responsavel: z.enum(["Cliente", "Equipe", "Edson"]).optional(),
  data: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).or(z.literal("")).optional(),
  confirmar: z.literal("sim"),
})

class Invalido extends Error {}
const recarregue = "Este atendimento mudou. Atualize a página e confira os dados."

export async function salvar(form: FormData) {
  const autor = await vendedorAtual()
  if (!autor) return { erro: "Sem acesso ao comercial." }
  const parsed = entrada.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { erro: "Confira os campos e a confirmação." }
  const { lead: lead_id, versao, tipo, orcamento, motivo, origem, detalhe, responsavel, data, historico } = parsed.data
  const quando = data ? new Date(data + ":00-03:00") : null
  if (quando && (!Number.isFinite(quando.getTime()) || quando.getTime() <= Date.now()))
    return { erro: "Informe uma data futura no horário de Fortaleza." }
  if (tipo === "VISITA_AGENDADA" && !quando) return { erro: "Informe data e hora da visita." }
  if (tipo === "PROXIMA_ACAO" && (!responsavel || !detalhe)) return { erro: "Indique quem deve agir e o próximo passo." }
  if (porOrcamento.includes(tipo) !== !!orcamento) return { erro: "Confira o orçamento selecionado." }
  try {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM lead WHERE id = ${lead_id} FOR UPDATE`
      const l = await tx.lead.findUniqueOrThrow({
        where: { id: lead_id },
        select: {
          cliente_id: true, telefone: true, status: true, origem: true, meta_ad_id: true, perdido_em: true,
          eventos: { select: { id: true }, orderBy: { id: "desc" }, take: 1 },
        },
      })
      if (String(l.eventos[0]?.id ?? 0) !== versao) throw new Invalido(recarregue)
      const dados: Record<string, unknown> = { usuario_id: autor.id, vendedor: autor.nome, detalhe, manual: true }
      if (tipo === "ATENDIMENTO_INICIADO" || tipo === "ORCAMENTO_CRIADO" || (tipo === "PROPOSTA_ENVIADA" && !historico)) {
        if (!parsed.data.vendedorId || !origem) throw new Invalido("Informe vendedor e origem.")
        const vendedor = await vendedorAtivo(tx, parsed.data.vendedorId)
        if (!vendedor) throw new Invalido("Escolha um vendedor ativo.")
        const conhecida = l.meta_ad_id ? "ANUNCIO" : l.origem
        if (conhecida !== "NAO_INFORMADA" && conhecida !== origem) throw new Invalido(recarregue)
        if (l.origem === "NAO_INFORMADA") await tx.lead.update({where:{id:lead_id},data:{origem}})
        Object.assign(dados,{vendedor_id:vendedor.id,vendedor:vendedor.name,origem})
      }
      let chave = `gd:manual:${lead_id}:${versao}:${tipo}`
      let ocorrido_em = new Date()
      if (tipo === "ORIGEM_CORRIGIDA") {
        if (!origem || !detalhe || l.meta_ad_id || (l.origem !== "NAO_INFORMADA" && !autor.gestor))
          throw new Invalido("Confira a origem e justifique a alteração. Anúncios rastreados são preservados.")
        dados.anterior = l.origem
        dados.origem = origem
        await tx.lead.update({ where: { id: lead_id }, data: { origem, origem_detalhe: detalhe } })
      } else if (tipo === "REATIVADO") {
        if (l.status !== "PERDIDO") throw new Invalido(recarregue)
        const limpar = { perdido_em: null, motivo_perda_id: null, motivo_perda_detalhe: null }
        await tx.lead.update({ where: { id: lead_id }, data: { ...limpar, status: "EM_ATENDIMENTO" } })
        if (l.perdido_em) await tx.orcamento.updateMany({
          where: { lead_id, status: "PERDIDO", excluido: false, perdido_em: l.perdido_em },
          data: { ...limpar, status: "ABERTO" },
        })
      } else {
        if (l.status === "PERDIDO" || (l.status === "GANHO" && !tipo.startsWith("CONTRATO_"))) throw new Invalido(recarregue)
        if (tipo === "PERDIDO") {
          if (await tx.orcamento.count({ where: { lead_id, obra: { isNot: null } } })) throw new Invalido("Existe uma obra vinculada.")
          const razao = motivo && await tx.motivo_perda.findFirst({ where: { id: motivo, ativo: true } })
          if (!razao || (razao.grupo === "OUTRO" && !detalhe)) throw new Invalido("Informe um motivo válido. Para outro, inclua o detalhe.")
          dados.motivo = razao.nome
          dados.anuncio = l.meta_ad_id
          await tx.orcamento.updateMany({
            where: { lead_id, status: "ABERTO", excluido: false },
            data: { status: "PERDIDO", perdido_em: ocorrido_em, motivo_perda_id: razao.id, motivo_perda_detalhe: detalhe || null },
          })
        }
        if (quando) dados[tipo === "VISITA_AGENDADA" ? "visita_em" : "retorno_em"] = quando.toISOString()
        if (tipo === "PROXIMA_ACAO") Object.assign(dados, { responsavel, proximo: detalhe })
        if (orcamento) {
          const o = await tx.orcamento.findFirstOrThrow({
            where: { id: orcamento, excluido: false },
            select: { lead_id: true, status: true, cliente_id: true, cliente: { select: { telefone_e164: true } }, data_criacao: true },
          })
          if (tipo === "ORCAMENTO_CRIADO") {
            if (o.lead_id || o.status !== "ABERTO" || !o.data_criacao ||
                (l.cliente_id ? o.cliente_id !== l.cliente_id : !variantesTelefone(o.cliente.telefone_e164).includes(l.telefone)))
              throw new Invalido("O orçamento deve ser do mesmo cliente ou telefone e estar sem vínculo.")
            await tx.orcamento.update({ where: { id: orcamento, lead_id: null }, data: { lead_id } })
            if (!l.cliente_id) await tx.lead.update({ where: { id: lead_id }, data: { cliente_id: o.cliente_id } })
            ocorrido_em = new Date(o.data_criacao.getTime() + 10800000)
            chave = chaveDoGd.orcamentoCriado(orcamento)
          } else {
            if (o.lead_id !== lead_id || o.status === "PERDIDO" || (tipo === "PROPOSTA_ENVIADA" && o.status !== "ABERTO"))
              throw new Invalido("Orçamento indisponível para esta ação.")
            if (tipo === "PROPOSTA_ENVIADA") {
              if (historico) {
                const anterior = await tx.lead_evento.findFirstOrThrow({
                  where: { id: BigInt(historico), lead_id, orcamento_id: null, tipo: { in: ["PROPOSTA_ENVIADA", "PROPOSTA_PENDENTE"] } },
                })
                if (!o.data_criacao || anterior.ocorrido_em.getTime() < o.data_criacao.getTime() + 10800000)
                  throw new Invalido("O envio é anterior à criação do orçamento escolhido.")
                await tx.lead_evento.update({ where: { id: anterior.id, orcamento_id: null }, data: { orcamento_id: orcamento } })
                dados.evento_original = historico
                const recuperado = await gravarEvento(tx, {
                  lead_id, origem: "gd", tipo: "RECUPERADO", ocorrido_em, dados, orcamento_id: orcamento,
                  chave_externa: `gd:conciliado:${historico}`,
                })
                if (!recuperado) throw new Invalido(recarregue)
                if (anterior.tipo === "PROPOSTA_ENVIADA") return
                ocorrido_em = anterior.ocorrido_em
              }
              dados.revisao = 1 + await tx.lead_evento.count({ where: { lead_id, tipo, orcamento_id: orcamento } })
            }
          }
        }
      }
      const ok = await gravarEvento(tx, { lead_id, tipo, origem: "gd", orcamento_id: orcamento, ocorrido_em, chave_externa: chave, dados })
      if (!ok) throw new Invalido(recarregue)
    }, { isolationLevel: "Serializable" })
  } catch (e) {
    return { erro: e instanceof Invalido ? e.message : "Não foi possível salvar. Atualize e confira se houve outra alteração." }
  }
  revalidatePath("/comercial")
  return { erro: null }
}

const nova = z.object({
  vendedorId: id,
  orcamento: id,
  cliente: id,
  confirmar: z.literal("sim"),
  origem: z.enum(["ORGANICO", "INDICACAO", "CLIENTE_ANTIGO", "ANUNCIO", "OUTRO"]),
  detalhe: z.string().trim().min(1).max(250),
})

export async function cadastrarOportunidade(form: FormData) {
  const autor = await vendedorAtual()
  if (!autor) return { erro: "Sem acesso ao comercial." }
  const parsed = nova.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { erro: "Informe e confirme a origem." }
  const { orcamento, cliente, origem, detalhe } = parsed.data
  try {
    const leadId = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orcamento WHERE id = ${orcamento} FOR UPDATE`
      const vendedor = await vendedorAtivo(tx, parsed.data.vendedorId)
      if (!vendedor) throw new Invalido("Escolha um vendedor ativo.")
      await tx.$queryRaw`SELECT id FROM cliente WHERE id = ${cliente} FOR UPDATE`
      const o = await tx.orcamento.findFirst({
        where: { id: orcamento, cliente_id: cliente, excluido: false, status: "ABERTO", lead_id: null,
          lancado_obra: false, obra: { is: null } },
        select: { data_criacao: true, cliente: { select: { nome: true, telefone_e164: true } } },
      })
      if (!o?.data_criacao) throw new Invalido(recarregue)
      const telefone = chaveTelefone(o.cliente.telefone_e164)
      if (!telefone) throw new Invalido("Atualize o telefone no cadastro do cliente.")
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"lead:" + telefone}))::text`
      const criado = new Date(o.data_criacao.getTime() + 10800000)
      const existe = await tx.lead.findFirst({
        where: {
          OR: [{ cliente_id: cliente }, { telefone: { in: variantesTelefone(telefone) } }],
          primeiro_contato_em: { gte: new Date(criado.getTime() - JANELA_ORCAMENTO_DIAS * 86400000) },
        },
        select: { id: true },
      })
      if (existe) throw new Invalido("Já existe atendimento compatível. Confira o lead #" + existe.id + " antes de vincular.")
      const lead = await tx.lead.create({
        data: { telefone, nome: o.cliente.nome, cliente_id: cliente, origem, origem_detalhe: detalhe, primeiro_contato_em: criado },
        select: { id: true },
      })
      await tx.orcamento.update({ where: { id: orcamento, lead_id: null }, data: { lead_id: lead.id } })
      const ok = await gravarEvento(tx, {
        lead_id: lead.id, tipo: "ORCAMENTO_CRIADO", origem: "gd", orcamento_id: orcamento, ocorrido_em: criado,
        chave_externa: chaveDoGd.orcamentoCriado(orcamento),
        dados: { manual: true, usuario_id: autor.id, vendedor_id:vendedor.id, vendedor:vendedor.name, origem, detalhe },
      })
      if (!ok) throw new Invalido("Existe um registro anterior para este orçamento. Revise o histórico.")
      return lead.id
    })
    revalidatePath("/comercial")
    return { erro: null, leadId }
  } catch (e) {
    return { erro: e instanceof Invalido ? e.message : "Não foi possível cadastrar. Confira se o orçamento já foi vinculado." }
  }
}
