import prisma from "@/lib/prisma"
import { variantesTelefone } from "@/services/leads/leads-captura"

/**
 * Conversa do Chatwoot mais recente do telefone do cliente, achada pelo lead
 * (com e sem o 9º dígito). Sem lead com conversa, volta null.
 */
export async function conversaChatwootDoTelefone(telefone: string | null | undefined): Promise<number | null> {
  const telefones = variantesTelefone(telefone)
  if (telefones.length === 0) return null
  try {
    const lead = await prisma.lead.findFirst({
      where: { telefone: { in: telefones }, chatwoot_conversation_id: { not: null } },
      orderBy: { created_at: "desc" },
      select: { chatwoot_conversation_id: true },
    })
    return lead?.chatwoot_conversation_id ?? null
  } catch (error) {
    // O atalho é conveniência: falha na busca não derruba a página.
    console.warn("[conversa-do-cliente] busca falhou:", error instanceof Error ? error.message : error)
    return null
  }
}
