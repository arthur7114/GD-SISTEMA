import { z } from "zod"
import { operacional } from "./triagem.mjs"
import { extrairAnuncio, normalizarTelefone } from "./leads-captura"

const id = z.number().int().positive().max(2147483647)
export const espelhoSchema = z.object({
  account_id: z.literal(1),
  inbox_id: z.literal(11),
  conversation_id: id,
  contact_id: id,
  telefone: z.string().max(60),
  nome: z.string().max(500),
  etiquetas: z.array(z.string().max(255)).max(100),
  aberta: z.coerce.date(),
  mensagens: z.array(z.object({
    id, hora: z.coerce.date(), texto: z.string().max(4000),
  })).min(1).max(30),
})
export type Espelho = z.infer<typeof espelhoSchema>

export function triagemEspelho(c: Espelho, agora = Date.now()) {
  const telefone = normalizarTelefone(c.telefone)
  // O 5576 publica o resumo interno da GD, que contém termos comerciais.
  if (!telefone || c.contact_id === 162 || [379, 2040].includes(c.conversation_id) ||
    /^55859?94115576$/.test(telefone) || c.aberta.getTime() > agora + 60000) return null
  if (c.etiquetas.some(e => /^(igreen|internos?|equipe|funcionario|bloqueado|nao_contatar|spam)$/i.test(e))) return null
  if (c.mensagens.some(m => operacional({ ...c, mensagem: m.texto }))) return null
  const mensagens = c.mensagens.filter(m =>
    m.hora.getTime() >= Math.max(c.aberta.getTime() - 60000, agora - 24 * 3600000) && m.hora.getTime() <= agora + 60000
  ).sort((a, b) => +a.hora - +b.hora)
  if (!mensagens.length) return null
  const anuncio = mensagens.map(m => extrairAnuncio(m.texto)).find(Boolean)
  const comercial = !!anuncio || c.etiquetas.some(e => e.toLowerCase() === "lead") ||
    mensagens.some(m => /\b(or[çc]amento|coberta|caramanch[ãa]o|telhado|pergolado|energia solar|placa solar|eletroposto|ar[- ]condicionado)\b/i.test(m.texto))
  return { telefone, mensagens, anuncio, comercial }
}
