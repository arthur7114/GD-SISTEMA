// Regras puras da captura de leads vindos do WhatsApp (Chatwoot + n8n).
// Sem banco aqui: a rota /api/integracoes/leads usa estas funções.

/** Telefone só com dígitos e DDI 55. Retorna null quando não dá para confiar. */
export function normalizarTelefone(raw: string | null | undefined): string | null {
  const d = String(raw ?? "").split("@")[0].replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d
  return null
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
