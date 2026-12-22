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

/** Obra que ainda não foi finalizada: o dinheiro dela no caixa ainda não é lucro. */
export type NumerosAndamento = {
  recebidoC: number
  pagoC: number
  aReceberAbertoC: number
  aPagarAbertoC: number
  retiradoC: number
}

/**
 * Quanto do caixa pertence a uma obra em andamento: o que o cliente já pagou e ainda não foi gasto.
 * Negativo quando a GD adiantou dinheiro. Se a obra caminha para prejuízo, guarda também o prejuízo.
 * Pagar uma conta já lançada baixa o caixa e a reserva no mesmo valor: o teto não muda.
 */
export function calcularReservaObra(n: NumerosAndamento): number {
  const emMaosC = n.recebidoC - n.pagoC - n.retiradoC
  const lucroPrevistoC = n.recebidoC + n.aReceberAbertoC - n.pagoC - n.aPagarAbertoC
  return emMaosC + Math.max(0, -lucroPrevistoC)
}

export type Teto = {
  caixaC: number
  /** Dinheiro das obras em andamento que está no caixa. Nunca negativo. */
  reservaObrasC: number
  /** Contas abertas que não são de obra em andamento, de qualquer vencimento, retiradas incluídas. */
  outrasContasC: number
  /** O dinheiro da GD: caixa − obras em andamento − outras contas. Pode ser negativo. */
  tetoC: number
  disponivelObrasC: number
  /** Menor entre o liberado nas obras e o dinheiro da GD, nunca negativo. */
  podeRetirarC: number
}

export function calcularTeto(d: {
  caixaC: number
  /** Soma das reservas das obras, com sinal. */
  reservaObrasC: number
  outrasContasC: number
  disponivelObrasC: number
}): Teto {
  // Adiantamento da GD em obra volta quando o cliente quitar, mas hoje não está no caixa: não aumenta o teto.
  const reservaObrasC = Math.max(0, d.reservaObrasC)
  const tetoC = d.caixaC - reservaObrasC - d.outrasContasC
  return {
    caixaC: d.caixaC,
    reservaObrasC,
    outrasContasC: d.outrasContasC,
    tetoC,
    disponivelObrasC: d.disponivelObrasC,
    podeRetirarC: Math.max(0, Math.min(d.disponivelObrasC, tetoC)),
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

// ─── Retirada já paga: ligar às obras ───────────────────────────────────────

/** Quanto falta (positivo) ou passou (negativo) para os itens fecharem o valor já pago. */
export function faltaDistribuir(valorPagoC: number, valoresC: number[]): number {
  return valorPagoC - valoresC.reduce((s, v) => s + v, 0)
}

// ─── Resumo do mês ──────────────────────────────────────────────────────────

/** Aceita só "YYYY-MM" até o mês atual; qualquer outra coisa vira o mês atual. */
export function normalizarMes(valor: unknown, hoje: string): string {
  const atual = hoje.slice(0, 7)
  if (typeof valor !== "string" || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(valor)) return atual
  return valor > atual ? atual : valor
}

export function somarMeses(mes: string, n: number): string {
  const [y, m] = mes.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

/** "dezembro de 2026" */
export function nomeDoMes(mes: string): string {
  const [y, m] = mes.split("-").map(Number)
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1))
  )
}

export type TotaisMes = {
  lucroC: number
  retiradoC: number
  /** Lucro − retirado. Negativo: saiu mais do que as obras do mês deram. */
  diferencaC: number
}

export function calcularTotaisMes(lucrosC: number[], retiradasC: number[]): TotaisMes {
  const lucroC = lucrosC.reduce((s, v) => s + v, 0)
  const retiradoC = retiradasC.reduce((s, v) => s + v, 0)
  return { lucroC, retiradoC, diferencaC: lucroC - retiradoC }
}
