import {
  Construction,
  Cpu,
  HardHat,
  Home,
  Landmark,
  Megaphone,
  Package,
  Percent,
  Tag,
  TreePine,
  Wrench,
  type LucideIcon,
} from "lucide-react"

import { normalizarTipoFornecedor, type TipoFornecedor } from "@/lib/fornecedores/tipos"

const ICONES: Record<TipoFornecedor, LucideIcon> = {
  madeira: TreePine,
  telha: Home,
  andaime: Construction,
  material: Package,
  mao_de_obra: HardHat,
  comissao: Percent,
  servico: Wrench,
  tecnologia: Cpu,
  marketing: Megaphone,
  financeiro: Landmark,
  outro: Tag,
}

export function iconeTipoFornecedor(tipo?: string | null): LucideIcon {
  const t = normalizarTipoFornecedor(tipo)
  return t ? ICONES[t] : Tag
}
