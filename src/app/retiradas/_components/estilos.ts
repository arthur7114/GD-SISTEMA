import { operationalListPrimaryButtonClass } from "@/components/ui/operational-list-styles"
import { cn } from "@/lib/utils"

// Foco sólido, como pede o brand.md: a 20% ninguém via.
export const botaoPrimario = cn(
  operationalListPrimaryButtonClass,
  "focus-visible:ring-2 focus-visible:ring-[#393316] focus-visible:ring-offset-2"
)

// Dinheiro em Inter com algarismos alinhados; mono fica para códigos e IDs.
export const numero = "tabular-nums"

export const vermelho = "text-[#8f3f37]"
