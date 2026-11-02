import { Barlow_Semi_Condensed } from "next/font/google"

/**
 * Fonte da IDV da GD, usada só no contador do milhão (brand.md §12). Fica fora
 * do layout raiz para o Next pré-carregar os arquivos só na Home.
 */
export const barlowCondensada = Barlow_Semi_Condensed({
  variable: "--font-gd-cond",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
})
