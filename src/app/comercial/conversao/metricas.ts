import type { EtapaFunil } from "@/services/leads/funil"

type Lead = {
  ad: string | null
  vendedor: string | null
  receita: number
  obras: number
  orcamentos: number
  proposta: boolean
  etapas: Set<EtapaFunil>
  atual: EtapaFunil
}
type Gasto = { dia: string; ad: string; nome: string; centavos: number }

function resumo(lista: Lead[]) {
  return {
    leads: lista.length,
    receita: lista.reduce((s, l) => s + l.receita, 0),
    orcados: lista.filter((l) => l.orcamentos > 0).length,
    orcamentos: lista.reduce((s, l) => s + l.orcamentos, 0),
    propostas: lista.filter((l) => l.proposta).length,
    ganhos: lista.filter((l) => l.obras > 0).length,
    obras: lista.reduce((s, l) => s + l.obras, 0),
  }
}
export type Resumo = ReturnType<typeof resumo>
export function metricas(leads: Lead[], gastos: Gasto[]) {
  const nomes = new Map(gastos.map((g) => [g.ad, g.nome]))
  const ids = new Set([...nomes.keys(), ...leads.flatMap((l) => (l.ad ? [l.ad] : []))])
  const anuncios = [...ids]
    .map((id) => ({
      id,
      nome: nomes.get(id) ?? "Sem gasto registrado",
      gasto: nomes.has(id) ? gastos.reduce((s, g) => (g.ad === id ? s + g.centavos : s), 0) : null,
      ...resumo(leads.filter((l) => l.ad === id)),
    }))
    .sort((a, b) => (b.gasto ?? -1) - (a.gasto ?? -1))
  const vendedores = [...new Set(leads.map((l) => l.vendedor))]
    .map((nome) => ({
      nome: nome || "Sem responsável",
      ...resumo(leads.filter((l) => l.vendedor === nome)),
    }))
    .sort((a, b) => b.leads - a.leads)
  const pago = resumo(leads.filter((l) => l.ad && nomes.has(l.ad)))
  const etapa = (e: EtapaFunil) => {
    const atingiram = leads.filter((l) => l.etapas.has(e))
    return { ...resumo(atingiram), agora: leads.filter((l) => l.atual === e).length }
  }
  return {
    anuncios,
    vendedores,
    pago,
    etapa,
    total: resumo(leads),
    gasto: gastos.reduce((s, g) => s + g.centavos, 0),
    dias: new Set(gastos.map((g) => g.dia)).size,
    semAd: resumo(leads.filter((l) => !l.ad)),
  }
}

export function periodo(de?: string, ate?: string, hoje = new Date()) {
  const dia = (n: number) => new Date(n).toISOString().slice(0, 10)
  const valido = (s?: string): s is string =>
    typeof s === "string" &&
    /^20\d\d-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    dia(Date.parse(s)) === s
  const agora = hoje.getTime() - 3 * 3600000
  const fim = ate ?? dia(agora - 86400000)
  if (!valido(fim)) return null
  const referencia = new Date(fim)
  const inicio = de ?? dia(Date.UTC(referencia.getUTCFullYear(), referencia.getUTCMonth() - 1, 1))
  if (!valido(inicio) || !valido(fim) || inicio > fim || fim > dia(agora)) return null
  const dias = 1 + (Date.parse(fim) - Date.parse(inicio)) / 86400000
  return dias <= 366 ? { inicio, fim, dias } : null
}

export function roas(receita: number, gasto: number | null) {
  return gasto && gasto > 0
    ? (receita / gasto).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "×"
    : "—"
}
