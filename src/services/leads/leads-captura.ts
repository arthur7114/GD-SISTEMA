// Regras puras da captura de leads vindos do WhatsApp (Chatwoot + n8n).
// Sem banco aqui: a rota /api/integracoes/leads usa estas funções.

/** Telefone só com dígitos e DDI 55. Retorna null quando não dá para confiar. */
export function normalizarTelefone(raw: string | null | undefined): string | null {
  const d = String(raw ?? "").split("@")[0].replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d
  return null
}

/**
 * O mesmo celular com e sem o 9º dígito. A Evolution (WhatsApp Web) costuma
 * mandar sem o 9 e o Chatwoot com; para achar o lead, vale qualquer um dos dois.
 * Fixo (número começando com 2 a 5) não tem 9 e volta sozinho.
 */
export function variantesTelefone(raw: string | null | undefined): string[] {
  const t = normalizarTelefone(raw)
  if (!t) return []
  if (t.length === 13 && t[4] === "9") return [t, t.slice(0, 4) + t.slice(5)]
  if (t.length === 12 && /[6-9]/.test(t[4])) return [t, `${t.slice(0, 4)}9${t.slice(4)}`]
  return [t]
}

type LeadAnuncioAtual = {
  meta_ad_id: string | null
  anuncio_titulo: string | null
  anuncio_post_url: string | null
  origem: string
}

export type AnuncioDaEvolution = {
  meta_ad_id: string
  ctwa_clid?: string | null
  titulo?: string | null
  post_url?: string | null
}

/**
 * O que gravar no lead quando a Evolution entrega o anúncio de clique para
 * WhatsApp. O primeiro anúncio vale: lead que já tem id de anúncio volta null.
 * Título e link lidos da mensagem ficam; origem só vira ANUNCIO se não havia
 * uma informada (NAO_INFORMADA ou CLIENTE_ANTIGO, como na criação).
 */
export function dadosDoAnuncioParaLead(lead: LeadAnuncioAtual, anuncio: AnuncioDaEvolution) {
  if (lead.meta_ad_id) return null
  return {
    meta_ad_id: anuncio.meta_ad_id,
    ...(anuncio.ctwa_clid ? { ctwa_clid: anuncio.ctwa_clid } : {}),
    ...(!lead.anuncio_titulo && anuncio.titulo ? { anuncio_titulo: anuncio.titulo } : {}),
    ...(!lead.anuncio_post_url && anuncio.post_url ? { anuncio_post_url: anuncio.post_url } : {}),
    ...(lead.origem === "NAO_INFORMADA" || lead.origem === "CLIENTE_ANTIGO" ? { origem: "ANUNCIO" as const } : {}),
  }
}

export type AnuncioNaMensagem = {
  titulo: string
  corpo: string
  postUrl: string
}

// A Evolution junta o anúncio no fim da 1ª mensagem assim:
// "<texto do cliente>\n\n\n**<título>**\n<corpo>\n<link do post>"
const ANUNCIO_RE = /\n{2,}\*\*([^*\n][^\n]*?)\*\*\n([\s\S]*?)\n?(https?:\/\/\S+)\s*$/

export function extrairAnuncio(mensagem: string | null | undefined): AnuncioNaMensagem | null {
  const m = ANUNCIO_RE.exec(String(mensagem ?? ""))
  if (!m) return null
  return {
    titulo: m[1].trim().slice(0, 255),
    corpo: m[2].trim(),
    postUrl: m[3].trim().slice(0, 500),
  }
}

/** Nome de contato do WhatsApp só vale se tiver letra (há contatos com emoji ou número). */
export function nomeUtil(raw: string | null | undefined): string | null {
  const nome = String(raw ?? "").replace(/\s+/g, " ").trim()
  if (!/\p{L}/u.test(nome)) return null
  return nome.slice(0, 150)
}

/** Comparação de nome de cidade sem acento, caixa ou espaço sobrando. */
export function chaveCidade(nome: string | null | undefined): string {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

export type OrigemInicial = "ANUNCIO" | "CLIENTE_ANTIGO" | "NAO_INFORMADA"

/** Origem na criação: anúncio vence; sem anúncio, quem já é cliente é cliente antigo. */
export function origemInicial(opts: { temAnuncio: boolean; jaECliente: boolean }): OrigemInicial {
  if (opts.temAnuncio) return "ANUNCIO"
  if (opts.jaECliente) return "CLIENTE_ANTIGO"
  return "NAO_INFORMADA"
}

/** Token comparado em tempo constante. Sem token configurado, ninguém entra. */
export function tokenValido(header: string | null | undefined, esperado: string | null | undefined): boolean {
  if (!esperado) return false
  const m = /^Bearer\s+(.+)$/i.exec(String(header ?? "").trim())
  if (!m) return false
  const a = Buffer.from(m[1])
  const b = Buffer.from(esperado)
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}
