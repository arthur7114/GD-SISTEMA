import { z } from "zod"

import { chaveCidade, chaveTelefone, nomeUtil } from "@/services/leads/leads-captura"

// Pedido de orçamento feito na página de anúncio (LP). Regras puras, sem banco.
// A página valida para ajudar a pessoa; aqui vale a palavra final.

export const TIPOS_PEDIDO = ["Garagem", "Quintal ou varanda", "Pergolado", "Caramanchão", "Ainda não sei"] as const
export const PRAZOS_PEDIDO = ["mes", "3meses", "depois", "pesquisa"] as const

/** Cidades que mais fecham obra. Contam para "orçamento qualificado". */
const CIDADES_FOCO = new Set(
  ["Fortaleza", "Itaitinga", "Caucaia", "Aquiraz", "Eusébio", "Pacajus", "Cascavel"].map(chaveCidade),
)

/** Um pedido ainda pertence ao atendimento aberto da mesma pessoa. */
export const JANELA_FORMULARIO_DIAS = 30

/** O código que vai na mensagem pronta do WhatsApp: "Pedido L2AR". Sem I, O, 0 e 1. */
const CODIGO = "[A-HJ-NP-Z2-9]{4}"
const CODIGO_NA_MENSAGEM = new RegExp(`(?:^|\\n)\\s*Pedido (${CODIGO})\\s*(?:\\n|$)`)

export function codigoDoPedido(mensagem: string | null | undefined): string | null {
  return CODIGO_NA_MENSAGEM.exec(String(mensagem ?? ""))?.[1] ?? null
}

// Rastro do anúncio é cortado, nunca recusado: não vale perder o pedido por ele.
const rastro = (max: number) =>
  z
    .string()
    .optional()
    .nullable()
    .transform((v) => v?.trim().slice(0, max) || undefined)

const medida = z.number().min(0.5).max(50)

export const formularioSchema = z.object({
  event_id: z.string().regex(/^[\w-]{8,80}$/),
  codigo: z.string().regex(new RegExp(`^${CODIGO}$`)),
  nome: z
    .string()
    .max(80)
    .transform((v, ctx) => {
      const nome = nomeUtil(v)
      if (nome) return nome
      ctx.addIssue({ code: "custom", message: "nome sem letra" })
      return z.NEVER
    }),
  whatsapp: z
    .string()
    .max(30)
    .transform((v, ctx) => {
      const telefone = chaveTelefone(v)
      if (telefone && /^55\d{2}9\d{8}$/.test(telefone)) return telefone
      ctx.addIssue({ code: "custom", message: "celular inválido" })
      return z.NEVER
    }),
  tipo: z.enum(TIPOS_PEDIDO),
  cidade: z.string().trim().min(2).max(100),
  prazo: z.enum(PRAZOS_PEDIDO),
  largura: medida,
  comprimento: medida,
  faixa_vista: z.tuple([z.number().nonnegative(), z.number().nonnegative()]).optional().nullable(),
  versao: rastro(40),
  /** Liga o pedido aos passos da visita (pagina_evento). */
  visita_id: rastro(40),
  ad_id: rastro(40),
  utm_source: rastro(100),
  utm_medium: rastro(100),
  utm_campaign: rastro(150),
  utm_content: rastro(150),
  utm_term: rastro(150),
  fbclid: rastro(500),
  fbp: rastro(100),
  fbc: rastro(600),
})

export type Formulario = z.infer<typeof formularioSchema>

/** Cidade de foco e obra para os próximos 3 meses. Calculado aqui, não na página. */
export function pedidoQualificado(f: Pick<Formulario, "cidade" | "prazo">): boolean {
  return CIDADES_FOCO.has(chaveCidade(f.cidade)) && (f.prazo === "mes" || f.prazo === "3meses")
}

/** Id do anúncio do Meta. A macro {{ad.id}} sem trocar, ou texto solto, não vale. */
export function anuncioDoPedido(f: Pick<Formulario, "ad_id">): string | null {
  return f.ad_id && /^\d{5,40}$/.test(f.ad_id) ? f.ad_id : null
}

export function veioDeAnuncio(f: Pick<Formulario, "ad_id" | "fbclid" | "utm_medium">): boolean {
  return Boolean(anuncioDoPedido(f) || f.fbclid || f.utm_medium === "pago")
}

/** O que fica em lead_evento.dados. O event_id serve para o Meta não contar duas vezes. */
export function dadosDoPedido(f: Formulario) {
  return {
    ...f,
    m2: Math.round(f.largura * f.comprimento * 100) / 100,
    qualificado: pedidoQualificado(f),
  }
}

// Somente os sinais que o pixel já usa. Não repassar o formulário à Meta.
export function conversaoPagina(dados: unknown, quando: Date) {
  const f = formularioSchema.safeParse(dados)
  if (!f.success) return null
  const { event_id, tipo, fbp, fbc } = f.data
  const user_data = {
    ...(fbp && /^fb\.\d+\.\d{13}\.\d+$/.test(fbp) ? { fbp } : {}),
    ...(fbc && /^fb\.\d+\.\d{13}\.[\w.-]+$/.test(fbc) ? { fbc } : {}),
  }
  if (!user_data.fbc && !user_data.fbp) return null
  return {
    event_name: "Lead",
    event_id,
    event_time: Math.floor(quando.getTime() / 1000),
    action_source: "website",
    event_source_url: "https://orcamento.grandesignce.com.br/obrigado",
    user_data,
    custom_data: { content_category: tipo },
  }
}
