import type { Prisma } from "@prisma/client"

import prisma from "@/lib/prisma"
import { chaveTelefone } from "@/services/leads/leads-captura"

// Um lead por telefone e por contato. A IA do Chatwoot e o fluxo de anúncios
// da Evolution chegam juntos para a mesma mensagem, em qualquer ordem; quem
// chegar primeiro cria o lead e o outro completa.

/** Janela do mesmo contato: cobre atraso do n8n sem pegar um lead antigo da pessoa. */
export const JANELA_LEAD_MS = 24 * 60 * 60 * 1000

export function janelaDoContato(quando: Date) {
  return {
    gte: new Date(quando.getTime() - JANELA_LEAD_MS),
    lte: new Date(quando.getTime() + JANELA_LEAD_MS),
  }
}

/**
 * Transação com trava por telefone (advisory lock do Postgres): as duas
 * chamadas para o mesmo número rodam uma depois da outra, nunca juntas.
 */
export function comTravaDoTelefone<T>(telefone: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
  const chave = `lead:${chaveTelefone(telefone) ?? telefone}`
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${chave}))::text`
    return fn(tx)
  })
}
