/**
 * Taxa da maquininha da GD por número de parcelas, em % do valor passado no cartão.
 *
 * Medida nas taxas reais lançadas até 05/11/2026 (mediana por parcelamento):
 * 5x 6,31 · 8x 8,60 · 10x 9,96 · 12x 11,32 · 15x 13,36 · 18x 15,40 · 21x 17,44.
 * De 8x a 21x a taxa sobe exatos 0,68 ponto por parcela, então 9x, 11x, 13x, 14x,
 * 16x, 17x, 19x e 20x saem dessa reta. De 1x a 4x e em 6x e 7x ainda não há taxa
 * real lançada: usam a próxima taxa medida acima (5x e 8x), para o lucro previsto
 * não sair maior do que o real.
 *
 * Não confundir com `fatorCartao` (orçamento): aquele é o acréscimo de preço que
 * a GD cobra do cliente no 10x e no 18x, não a taxa que a maquininha desconta.
 */
export const TAXA_CARTAO_POR_PARCELAS: Readonly<Record<number, number>> = {
    1: 6.31,
    2: 6.31,
    3: 6.31,
    4: 6.31,
    5: 6.31,
    6: 8.6,
    7: 8.6,
    8: 8.6,
    9: 9.28,
    10: 9.96,
    11: 10.64,
    12: 11.32,
    13: 12.0,
    14: 12.68,
    15: 13.36,
    16: 14.04,
    17: 14.72,
    18: 15.4,
    19: 16.08,
    20: 16.76,
    21: 17.44,
}

/** Número de parcelas de uma forma de pagamento ("12x" → 12). Pix e vazio → null. */
export function parcelasDoCartao(forma: string | null | undefined): number | null {
    const match = /^\s*(\d{1,2})\s*x\s*$/i.exec(String(forma ?? ""))
    if (!match) return null
    const parcelas = Number(match[1])
    return parcelas >= 1 ? parcelas : null
}

/** Percentual da maquininha para a forma de pagamento; 0 para Pix ou forma desconhecida. */
export function percentualTaxaCartao(forma: string | null | undefined): number {
    const parcelas = parcelasDoCartao(forma)
    if (parcelas == null) return 0
    return TAXA_CARTAO_POR_PARCELAS[Math.min(parcelas, 21)] ?? 0
}

/** Taxa prevista, em reais, de um pagamento no cartão. O valor é o que o cliente passa no cartão. */
export function taxaCartaoPrevista(valor: number, forma: string | null | undefined): number {
    if (!Number.isFinite(valor) || valor <= 0) return 0
    const percentual = percentualTaxaCartao(forma)
    if (percentual <= 0) return 0
    return Math.round(valor * percentual) / 100
}
