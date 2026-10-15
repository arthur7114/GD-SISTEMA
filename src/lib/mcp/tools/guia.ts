import { z } from "zod"

import { McpToolError } from "@/lib/mcp/context"
import { GUIAS } from "@/lib/mcp/guias.generated"
import type { Toolkit } from "@/lib/mcp/toolkit"

const NOMES = GUIAS.map((g) => g.nome) as [string, ...string[]]

/**
 * Serve o texto das skills do plugin como ferramenta: assim o método (conciliação, baixa,
 * relatórios) chega também a quem usa só o conector, como o ChatGPT web.
 */
export function registerGuia({ read }: Toolkit) {
  read(
    "guia",
    {
      title: "Guia de uso",
      description:
        "Método passo a passo e regras de negócio do Grandesign para uma tarefa: conciliar extrato, dar baixa com comprovante, lançar contas, pedidos de compra, agenda financeira e relatórios (gerencial, caixa, margem por obra, anúncio). Consulte ANTES de começar a tarefa, uma vez por conversa. Sem assunto, lista os guias disponíveis.",
      input: {
        assunto: z.enum(NOMES).optional(),
      },
    },
    async ({ assunto }) => {
      if (!assunto) {
        return { guias: GUIAS.map((g) => ({ assunto: g.nome, quando_usar: g.descricao })) }
      }
      const guia = GUIAS.find((g) => g.nome === assunto)
      if (!guia) throw new McpToolError(`Guia não encontrado: ${assunto}`)
      return {
        assunto: guia.nome,
        nota: "Onde o texto disser \"skill X\", chame guia com assunto X.",
        conteudo: guia.conteudo,
      }
    }
  )
}
