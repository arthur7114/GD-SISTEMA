import assert from "node:assert/strict"

import {
    calcularContador,
    calcularCentenas,
    indiceMes,
    mesDoIndice,
    mesesFaltando,
    montarSerie,
    rotuloMes,
    rotuloMesCurto,
    situacaoRecorde,
    type MesFaturamento,
} from "../src/lib/marcos/contador-milhao"
import { HISTORICO_FATURAMENTO, INICIO_CADASTRO_COMPLETO, INICIO_GD } from "../src/lib/marcos/historico-faturamento"

function meses(de: string, quantidade: number, faturamento: number, lucro: number | null = null): MesFaturamento[] {
    return Array.from({ length: quantidade }, (_, i) => ({
        mes: mesDoIndice(indiceMes(de) + i),
        faturamento,
        lucro,
    }))
}

// Meses: índice e rótulo vão e voltam, inclusive na virada do ano.
assert.equal(mesDoIndice(indiceMes("2024-12") + 1), "2025-01")
assert.equal(rotuloMes("2024-07"), "jul/2024")
assert.equal(rotuloMes("2026-12"), "dez/2026")
assert.throws(() => indiceMes("2024-13"))

// A história do Édson: começou em jul/2024, primeiro milhão em 8 meses, segundo em 7.
{
    const serie = [
        ...meses("2024-07", 8, 125_000, 20_000), // jul/2024–fev/2025 = 1.000.000 exato
        ...meses("2025-03", 7, 142_857.15, 20_000), // mar–set/2025 = 1.000.000,05
        ...meses("2025-10", 2, 100_000, 20_000),
    ]
    const contador = calcularContador(serie, "2025-11")

    assert.equal(contador.inicio, "2024-07")
    assert.equal(contador.total, 2_200_000.05)
    assert.equal(contador.milhoes, 2)
    assert.deepEqual(contador.marcos, [
        { numero: 1, mes: "2025-02", meses: 8 },
        { numero: 2, mes: "2025-09", meses: 7 },
    ])
    assert.deepEqual(contador.recorde, { numero: 2, mes: "2025-09", meses: 7 })
    assert.equal(contador.proximo.numero, 3)
    assert.equal(contador.proximo.falta, 799_999.95)
    assert.equal(contador.proximo.mesesAteAgora, 2, "out e nov/2025")
    assert.equal(contador.lucro.total, 340_000)
    assert.equal(contador.lucro.desde, "2024-07")
}

// Fronteira em centavos: 999.999,99 não vira; mais um centavo vira.
{
    const quase = calcularContador([{ mes: "2026-07", faturamento: 999_999.99, lucro: null }], "2026-07")
    assert.equal(quase.milhoes, 0)
    assert.equal(quase.proximo.falta, 0.01)

    const virou = calcularContador(
        [
            { mes: "2026-07", faturamento: 999_999.99, lucro: null },
            { mes: "2026-08", faturamento: 0.01, lucro: null },
        ],
        "2026-08",
    )
    assert.equal(virou.milhoes, 1)
    assert.equal(virou.proximo.falta, 1_000_000)
    assert.equal(virou.proximo.mesesAteAgora, 0, "o milhão novo começa no mês seguinte à virada")
}

// Ponto flutuante: 0,1 + 0,2 somam certo.
assert.equal(calcularContador(meses("2026-07", 1, 0.1).concat(meses("2026-08", 1, 0.2)), "2026-08").total, 0.3)

// Mês que vira dois milhões de uma vez gera dois marcos; o segundo leva 1 mês.
{
    const contador = calcularContador(
        [
            { mes: "2025-01", faturamento: 500_000, lucro: null },
            { mes: "2025-02", faturamento: 1_600_000, lucro: null },
        ],
        "2025-02",
    )
    assert.deepEqual(contador.marcos, [
        { numero: 1, mes: "2025-02", meses: 2 },
        { numero: 2, mes: "2025-02", meses: 1 },
    ])
    assert.equal(contador.recorde?.numero, 2)
}

// Empate no recorde fica com o primeiro.
{
    const contador = calcularContador(meses("2025-01", 6, 500_000), "2025-06")
    assert.equal(contador.milhoes, 3)
    assert.deepEqual(contador.recorde, { numero: 1, mes: "2025-02", meses: 2 })
}

// Mês sem venda não aparece na série, mas conta no tempo do milhão.
{
    const contador = calcularContador(
        [
            { mes: "2025-01", faturamento: 600_000, lucro: null },
            { mes: "2025-04", faturamento: 400_000, lucro: null },
        ],
        "2025-06",
    )
    assert.deepEqual(contador.marcos, [{ numero: 1, mes: "2025-04", meses: 4 }])
    assert.equal(contador.proximo.mesesAteAgora, 2, "mai e jun/2025")
}

// Sem nenhum dado.
{
    const contador = calcularContador([], "2026-10")
    assert.equal(contador.inicio, null)
    assert.equal(contador.total, 0)
    assert.deepEqual(contador.marcos, [])
    assert.equal(contador.recorde, null)
    assert.deepEqual(contador.proximo, { numero: 1, falta: 1_000_000, progresso: 0, mesesAteAgora: 0 })
    assert.deepEqual(contador.lucro, { total: 0, desde: null })
}

// Lucro: mês sem o número não soma, e o "desde" é o primeiro mês que tem.
{
    const contador = calcularContador(
        [...meses("2024-07", 2, 50_000, null), ...meses("2024-09", 2, 50_000, 10_000.5)],
        "2024-10",
    )
    assert.equal(contador.lucro.total, 20_001)
    assert.equal(contador.lucro.desde, "2024-09")
}

// A série junta planilha antes do corte e sistema depois; nada conta duas vezes.
{
    const historico = [...meses("2026-05", 2, 10, 1), ...meses("2026-07", 1, 999, 1)]
    const sistema = [...meses("2026-06", 1, 777, 1), ...meses("2026-07", 2, 20, 2)]
    assert.deepEqual(
        montarSerie(historico, sistema, "2026-07").map((item) => `${item.mes}:${item.faturamento}`),
        ["2026-05:10", "2026-06:10", "2026-07:20", "2026-08:20"],
    )
}

// Meses faltando no histórico.
assert.equal(mesesFaltando([], INICIO_GD, INICIO_CADASTRO_COMPLETO).length, 24, "jul/2024 a jun/2026")
assert.deepEqual(mesesFaltando(meses("2024-07", 24, 1), INICIO_GD, INICIO_CADASTRO_COMPLETO), [])
assert.deepEqual(mesesFaltando(meses("2024-07", 23, 1), INICIO_GD, INICIO_CADASTRO_COMPLETO), ["2026-06"])

// O histórico preenchido à mão: meses válidos, sem repetir, dentro da janela, e lucro em todos ou em nenhum.
{
    const vistos = new Set<string>()
    for (const item of HISTORICO_FATURAMENTO) {
        assert.ok(indiceMes(item.mes) >= indiceMes(INICIO_GD), `${item.mes} é antes do início da GD`)
        assert.ok(indiceMes(item.mes) < indiceMes(INICIO_CADASTRO_COMPLETO), `${item.mes} já vem do sistema`)
        assert.ok(!vistos.has(item.mes), `${item.mes} repetido`)
        assert.ok(Number.isFinite(item.faturamento) && item.faturamento >= 0, `${item.mes} sem faturamento válido`)
        vistos.add(item.mes)
    }
    const comLucro = HISTORICO_FATURAMENTO.filter((item) => item.lucro != null).length
    assert.ok(comLucro === 0 || comLucro === HISTORICO_FATURAMENTO.length, "lucro em todos os meses ou em nenhum")
}

// O histórico da planilha está inteiro e conta a história real da GD.
{
    assert.deepEqual(mesesFaltando(HISTORICO_FATURAMENTO, INICIO_GD, INICIO_CADASTRO_COMPLETO), [])
    const contador = calcularContador(HISTORICO_FATURAMENTO, "2026-06")
    assert.equal(contador.total, 3_258_945.28)
    assert.deepEqual(contador.marcos, [
        { numero: 1, mes: "2025-03", meses: 9 },
        { numero: 2, mes: "2025-10", meses: 7 },
        { numero: 3, mes: "2026-05", meses: 7 },
    ])
}

assert.equal(rotuloMesCurto("2025-03"), "mar/25")
assert.equal(rotuloMesCurto("2030-12"), "dez/30")

// Corrida contra o recorde, com a história real: o 3º virou em mai/2026, o
// recorde é o 2º (7 meses, empatado com o 3º) e o 4º começou em jun/2026.
{
    const em = (mesAtual: string) => situacaoRecorde(calcularContador(HISTORICO_FATURAMENTO, mesAtual), mesAtual)
    const recorde = { numero: 2, mes: "2025-10", meses: 7 }
    // Em nov/2026 o 4º está no 6º mês: virando ainda em novembro, leva 6 e bate o recorde.
    assert.deepEqual(em("2026-11"), { tipo: "bater", recorde, ate: "2026-11" })
    assert.deepEqual(em("2026-08"), { tipo: "bater", recorde, ate: "2026-11" })
    // Em dez/2026, no 7º mês, só empata.
    assert.deepEqual(em("2026-12"), { tipo: "empatar", recorde, ate: "2026-12" })
    // Depois disso o recorde segue com o 2º.
    assert.deepEqual(em("2027-01"), { tipo: "segue", recorde })
}

// Milhão que virou neste mês: o próximo começa no mês seguinte e o prazo conta dali.
{
    const contador = calcularContador(meses("2025-01", 4, 250_000), "2025-04")
    assert.equal(contador.proximo.mesesAteAgora, 0)
    // O 1º levou 4 meses (jan–abr); para bater, o 2º precisa de 3: mai, jun e jul.
    assert.deepEqual(situacaoRecorde(contador, "2025-04"), {
        tipo: "bater",
        recorde: { numero: 1, mes: "2025-04", meses: 4 },
        ate: "2025-07",
    })
}

// Sem milhão fechado não há recorde para correr atrás.
assert.deepEqual(situacaoRecorde(calcularContador(meses("2026-07", 2, 100_000), "2026-08"), "2026-08"), { tipo: "sem-recorde" })

console.log("contador-milhao: ok")

const centenas = calcularCentenas([
    { mes: "2026-11", obras: 210 }, { mes: "2026-06", obras: 20 },
    { mes: "2026-09", obras: 105 }, { mes: "2027-01", obras: 99 },
], "2026-07", "2026-12")
assert.deepEqual(centenas.marcos.map(m => m.meses), [3, 2, 1])
assert.equal(centenas.recorde?.numero, 3)
assert.deepEqual(centenas.proximo, { meta: 400, falta: 85, mesesAteAgora: 1 })
assert.equal(situacaoRecorde(centenas, "2026-12").tipo, "empatar")
assert.equal(calcularCentenas([], "2026-07", "2026-07").recorde, null)
assert.equal(calcularCentenas([{ mes: "2026-07", obras: 100 }], "2026-07", "2026-07").proximo.falta, 100)
