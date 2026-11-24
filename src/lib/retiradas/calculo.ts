// Regras puras da retirada de lucro (docs/SPEC-retirada-de-lucro.md).
// Tudo em centavos inteiros: nada de soma de dinheiro em ponto flutuante.
// Este arquivo não importa Prisma, para rodar no servidor, no cliente e nos testes.

export type NumerosObra = {
  /** Lançamentos de receita nos centros de custo da obra. */
  recebidoC: number
  /** Lançamentos de despesa nos centros de custo da obra, sem categorias fora da DRE. */
  pagoC: number
  /** Saldo das contas a pagar da obra ainda em aberto (sem as de retirada). */
  aPagarAbertoC: number
  /** Saldo das contas a receber da obra ainda em aberto. */
  aReceberAbertoC: number
  /** Reserva + imposto informados no fechamento. */
  ajustesC: number
  /** Soma das retiradas não canceladas desta obra. */
  retiradoC: number
}

export type SaldoObra = {
  /** Lucro da obra: o que entrou e vai entrar, menos o que saiu e vai sair, menos ajustes. */
  lucroC: number
  /** Parte do lucro que depende de conta a receber ainda não recebida. */
  travadoC: number
  retiradoC: number
  /** Lucro − travado − retirado. Pode ficar negativo se entrou custo depois da retirada. */
  liberadoC: number
  /** O que dá para retirar agora (nunca negativo). */
  disponivelC: number
  /** Já saiu mais do que a obra deu. */
  retiradoAcimaC: number
}

export function calcularSaldoObra(n: NumerosObra): SaldoObra {
  const lucroC = n.recebidoC + n.aReceberAbertoC - n.pagoC - n.aPagarAbertoC - n.ajustesC
  // Só trava o que existe de lucro: obra com prejuízo não fica com "travado" fantasma.
  const travadoC = Math.max(0, Math.min(n.aReceberAbertoC, lucroC))
  const liberadoC = lucroC - travadoC - n.retiradoC
  return {
    lucroC,
    travadoC,
    retiradoC: n.retiradoC,
    liberadoC,
    disponivelC: Math.max(0, liberadoC),
    retiradoAcimaC: n.retiradoC > 0 && liberadoC < 0 ? -liberadoC : 0,
  }
}

export type Teto = {
  caixaC: number
  aPagarMesC: number
  /** Caixa − contas a pagar até o fim do mês. Pode ser negativo. */
  tetoC: number
  disponivelObrasC: number
  /** Menor entre o liberado nas obras e o teto, nunca negativo. */
  podeRetirarC: number
}

export function calcularTeto(caixaC: number, aPagarMesC: number, disponivelObrasC: number): Teto {
  const tetoC = caixaC - aPagarMesC
  return {
    caixaC,
    aPagarMesC,
    tetoC,
    disponivelObrasC,
    podeRetirarC: Math.max(0, Math.min(disponivelObrasC, tetoC)),
  }
}

export type ObraParaDividir = {
  obraId: number
  disponivelC: number
  /** "YYYY-MM-DD" ou ISO; obras sem data vão para o fim. */
  dataConclusao: string | null
}

export type ItemDivisao = { obraId: number; valorC: number; parcial: boolean }

export type Divisao = {
  itens: ItemDivisao[]
  totalC: number
  /** O valor pedido passou do liberado e foi reduzido. */
  ajustado: boolean
}

export function ordenarParaRetirada<T extends ObraParaDividir>(obras: T[]): T[] {
  return [...obras].sort((a, b) => {
    const da = a.dataConclusao ?? "9999"
    const db = b.dataConclusao ?? "9999"
    if (da !== db) return da < db ? -1 : 1
    return a.obraId - b.obraId
  })
}

/** Pega 100% das obras mais antigas e deixa a última parcial para bater o valor. */
export function dividirAutomatico(obras: ObraParaDividir[], alvoC: number): Divisao {
  const itens: ItemDivisao[] = []
  let faltaC = Math.max(0, Math.trunc(alvoC))
  for (const obra of ordenarParaRetirada(obras)) {
    if (faltaC <= 0) break
    if (obra.disponivelC <= 0) continue
    const valorC = Math.min(obra.disponivelC, faltaC)
    itens.push({ obraId: obra.obraId, valorC, parcial: valorC < obra.disponivelC })
    faltaC -= valorC
  }
  const totalC = itens.reduce((s, i) => s + i.valorC, 0)
  return { itens, totalC, ajustado: totalC < Math.trunc(alvoC) }
}

/** Converte reais para centavos; null se negativo, não finito ou com mais de 2 casas. */
export function reaisParaCentavos(valor: number): number | null {
  if (!Number.isFinite(valor) || valor < 0) return null
  const c = Math.round(valor * 100)
  if (Math.abs(c - valor * 100) > 1e-6) return null
  return c
}

export function centavosParaReais(c: number): number {
  return c / 100
}

export function formatarReais(c: number): string {
  return (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

/** Último dia do mês de uma data "YYYY-MM-DD". */
export function fimDoMes(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number)
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${y}-${String(m).padStart(2, "0")}-${String(ultimo).padStart(2, "0")}`
}
