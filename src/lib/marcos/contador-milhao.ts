export const UM_MILHAO = 1_000_000

const CENTAVOS_POR_MILHAO = UM_MILHAO * 100
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const NOMES_MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]

export type MesFaturamento = {
  /** "YYYY-MM" */
  mes: string
  faturamento: number
  /** Lucro das obras do mês; null quando a fonte não tem esse número. */
  lucro: number | null
}

export type MarcoMilhao = {
  numero: number
  /** Mês em que o acumulado passou do milhão. */
  mes: string
  /** Meses que esse milhão levou, contando o mês da virada. */
  meses: number
}

export type ContadorMilhao = {
  /** Primeiro mês da contagem; null sem nenhum dado. */
  inicio: string | null
  total: number
  milhoes: number
  marcos: MarcoMilhao[]
  /** O milhão mais rápido; no empate, o primeiro. */
  recorde: MarcoMilhao | null
  proximo: {
    numero: number
    falta: number
    /** De 0 a 1. */
    progresso: number
    /** Meses do milhão em andamento, contando o mês atual. */
    mesesAteAgora: number
  }
  lucro: { total: number; desde: string | null }
}

export type ContadorMilhaoDTO = ContadorMilhao & {
  mesAtual: string
  /** Falso enquanto faltar mês da planilha: aí a contagem vai só do cadastro completo em diante. */
  completo: boolean
  /** Meses do histórico (antes do cadastro completo) que ainda não foram carregados. */
  historicoFaltando: string[]
  /** Obras cadastradas do corte em diante. */
  obrasNoSistema: number
  centenas: ReturnType<typeof calcularCentenas>
  /**
   * Lucro das obras abertas a partir de `desde` (o cadastro completo) que já
   * estão finalizadas: recebido menos custos, com o recebido para a margem.
   */
  lucroFinalizadas: { total: number; receita: number; obras: number; desde: string }
}

/** Corrida do milhão em andamento contra o recorde. */
export type SituacaoRecorde =
  /** Ainda não há milhão fechado para comparar. */
  | { tipo: "sem-recorde" }
  /** Dá para bater: o milhão em andamento precisa virar até `ate`, inclusive. */
  | { tipo: "bater"; recorde: MarcoMilhao; ate: string }
  /** Só dá para empatar, virando em `ate`. */
  | { tipo: "empatar"; recorde: MarcoMilhao; ate: string }
  /** O milhão em andamento já passou do tempo do recorde. */
  | { tipo: "segue"; recorde: MarcoMilhao }

export function indiceMes(mes: string) {
  if (!MES_RE.test(mes)) throw new Error(`Mês inválido: ${mes}`)
  const [ano, numero] = mes.split("-").map(Number)
  return ano * 12 + (numero - 1)
}

export function mesDoIndice(indice: number) {
  const ano = Math.floor(indice / 12)
  const numero = (indice % 12) + 1
  return `${ano}-${String(numero).padStart(2, "0")}`
}

/** "2024-07" → "jul/2024". */
export function rotuloMes(mes: string) {
  const indice = indiceMes(mes)
  return `${NOMES_MES[indice % 12]}/${Math.floor(indice / 12)}`
}

/** "2024-07" → "jul/24", para legendas apertadas. */
export function rotuloMesCurto(mes: string) {
  const indice = indiceMes(mes)
  return `${NOMES_MES[indice % 12]}/${String(Math.floor(indice / 12)).slice(-2)}`
}

function emCentavos(valor: number) {
  return Math.round(Number(valor || 0) * 100)
}

/**
 * Junta o histórico da planilha (meses antes do corte) com o que o sistema
 * apura (do corte em diante). Mês do lado errado do corte é descartado, para
 * a mesma obra nunca contar duas vezes.
 */
export function montarSerie(historico: MesFaturamento[], sistema: MesFaturamento[], corte: string) {
  const limite = indiceMes(corte)
  return [
    ...historico.filter((item) => indiceMes(item.mes) < limite),
    ...sistema.filter((item) => indiceMes(item.mes) >= limite),
  ]
}

/** Meses de `inicio` até o anterior a `ate` que não aparecem na série. */
export function mesesFaltando(meses: { mes: string }[], inicio: string, ate: string) {
  const presentes = new Set(meses.map((item) => item.mes))
  const faltando: string[] = []
  for (let indice = indiceMes(inicio); indice < indiceMes(ate); indice++) {
    const mes = mesDoIndice(indice)
    if (!presentes.has(mes)) faltando.push(mes)
  }
  return faltando
}

export function calcularContador(meses: MesFaturamento[], mesAtual: string): ContadorMilhao {
  const ordenados = [...meses].sort((a, b) => indiceMes(a.mes) - indiceMes(b.mes))
  const inicio = ordenados[0]?.mes ?? null
  const marcos: MarcoMilhao[] = []

  let totalCentavos = 0
  let lucroCentavos = 0
  let lucroDesde: string | null = null
  // Índice do mês em que o milhão anterior virou; o primeiro conta a partir do início.
  let anterior = inicio ? indiceMes(inicio) - 1 : indiceMes(mesAtual)

  for (const item of ordenados) {
    totalCentavos += emCentavos(item.faturamento)
    if (item.lucro != null) {
      lucroCentavos += emCentavos(item.lucro)
      lucroDesde ??= item.mes
    }

    const indice = indiceMes(item.mes)
    // Um mês muito forte pode virar mais de um milhão; cada um vira um marco.
    while (totalCentavos >= (marcos.length + 1) * CENTAVOS_POR_MILHAO) {
      marcos.push({ numero: marcos.length + 1, mes: item.mes, meses: Math.max(1, indice - anterior) })
      anterior = indice
    }
  }

  const milhoes = marcos.length
  const recorde = marcos.reduce<MarcoMilhao | null>(
    (melhor, marco) => (melhor && melhor.meses <= marco.meses ? melhor : marco),
    null,
  )
  const noMilhaoAtual = totalCentavos - milhoes * CENTAVOS_POR_MILHAO

  return {
    inicio,
    total: totalCentavos / 100,
    milhoes,
    marcos,
    recorde,
    proximo: {
      numero: milhoes + 1,
      falta: (CENTAVOS_POR_MILHAO - noMilhaoAtual) / 100,
      progresso: noMilhaoAtual / CENTAVOS_POR_MILHAO,
      mesesAteAgora: inicio ? Math.max(0, indiceMes(mesAtual) - anterior) : 0,
    },
    lucro: { total: lucroCentavos / 100, desde: lucroDesde },
  }
}

/**
 * Até quando o milhão em andamento bate ou empata o recorde. Um milhão que
 * vira no mês M leva os meses do seu primeiro mês até M, inclusive, e o mês
 * atual já conta inteiro.
 */
export function situacaoRecorde(contador: { recorde: MarcoMilhao | null; proximo: { mesesAteAgora: number } }, mesAtual: string): SituacaoRecorde {
  const { recorde } = contador
  if (!recorde) return { tipo: "sem-recorde" }

  const decorridos = contador.proximo.mesesAteAgora
  // Primeiro mês do milhão em andamento (o seguinte, se ele virou neste mês).
  const primeiro = indiceMes(mesAtual) - decorridos + 1

  if (recorde.meses >= 2 && decorridos <= recorde.meses - 1) {
    return { tipo: "bater", recorde, ate: mesDoIndice(primeiro + recorde.meses - 2) }
  }
  if (decorridos <= recorde.meses) {
    return { tipo: "empatar", recorde, ate: mesDoIndice(primeiro + recorde.meses - 1) }
  }
  return { tipo: "segue", recorde }
}


// Usa meses de calendário, inclusive quando não houve abertura de obra.
export function calcularCentenas(linhas: { mes: string; obras: number }[], inicio: string, atual: string) {
  const marcos: MarcoMilhao[] = []
  let anterior = indiceMes(inicio) - 1
  let total = 0
  let recorde: MarcoMilhao | null = null
  for (const { mes, obras } of [...linhas].sort((a, b) => a.mes.localeCompare(b.mes))) {
    if (mes < inicio || mes > atual) continue
    total += Number(obras)
    while (total >= (marcos.length + 1) * 100) {
      const marco = { numero: marcos.length + 1, mes, meses: Math.max(1, indiceMes(mes) - anterior) }
      marcos.push(marco)
      if (!recorde || marco.meses < recorde.meses) recorde = marco
      anterior = indiceMes(mes)
    }
  }
  const falta = 100 - (total % 100)
  return { marcos, total, recorde, proximo: { meta: total + falta, falta, mesesAteAgora: Math.max(0, indiceMes(atual) - anterior) } }
}
