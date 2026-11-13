import { MessageCircle, MessagesSquare } from "lucide-react"

import { linkChatwoot, linkWhatsApp } from "@/services/leads/contato-cliente"

type Props = {
  telefone: string | null | undefined
  conversaChatwootId?: number | null
  className?: string
}

const linkClass =
  "inline-flex items-center gap-1 rounded-lg border border-marromEscuro/20 px-2 py-1 text-xs font-medium text-marromEscuro hover:bg-marromClaro/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marromEscuro"

/** Abre a conversa com o cliente no WhatsApp e, se houver, no Chatwoot. */
export default function ContatoClienteLinks({ telefone, conversaChatwootId, className }: Props) {
  const whatsapp = linkWhatsApp(telefone)
  const chatwoot = linkChatwoot(conversaChatwootId)
  if (!whatsapp && !chatwoot) return null

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className ?? ""}`}>
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={linkClass} title="Abrir no WhatsApp">
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          WhatsApp
        </a>
      )}
      {chatwoot && (
        <a
          href={chatwoot}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
          title="Abrir a conversa no Chatwoot"
        >
          <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />
          Chatwoot
        </a>
      )}
    </div>
  )
}
