import { z } from "zod"

// Passos da visita na página de orçamento. Regras puras, sem banco.
// A página manda os mesmos nomes em lp/public/gd.js (registra).

/** Na ordem do caminho. Os três últimos não fazem parte dele. */
export const PASSOS_DA_PAGINA = [
  "VISITA",
  "MEDIDA",
  "FORMULARIO",
  "TIPO",
  "CIDADE_PRAZO",
  "PEDIDO",
  "OBRIGADO",
  "WHATSAPP",
  "ENVIO_FALHOU",
  "DEPOIMENTO",
  "VIDEO_COM_SOM",
] as const

const valor = z.union([z.string().transform((v) => v.slice(0, 300)), z.number(), z.boolean()])

export const passoSchema = z.object({
  visita_id: z.string().regex(/^[\w-]{8,40}$/),
  tipo: z.enum(PASSOS_DA_PAGINA),
  dados: z
    .record(z.string().max(40), valor)
    .refine((d) => Object.keys(d).length <= 15, { message: "dados demais" })
    .default({}),
})
