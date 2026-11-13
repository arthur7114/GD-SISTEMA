import { normalizarTelefone } from "@/services/leads/leads-captura"

// Atalhos do orçamento e da obra para a conversa com o cliente.

/** Chatwoot da GD (conta 1), onde a IA e a equipe atendem o WhatsApp. */
export const CHATWOOT_APP_URL = "https://zap.grandesignce.com.br/app/accounts/1"

/** Abre o WhatsApp na conversa com o número; null quando o telefone não serve. */
export function linkWhatsApp(telefone: string | null | undefined): string | null {
  const t = normalizarTelefone(telefone)
  return t ? `https://wa.me/${t}` : null
}

export function linkChatwoot(conversationId: number | null | undefined): string | null {
  return conversationId && conversationId > 0 ? `${CHATWOOT_APP_URL}/conversations/${conversationId}` : null
}
