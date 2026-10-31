import assert from "node:assert/strict"

import {
    calcularContador,
    indiceMes,
    mesDoIndice,
    mesesFaltando,
    montarSerie,
    rotuloMes,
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

console.log("contador-milhao: ok")
