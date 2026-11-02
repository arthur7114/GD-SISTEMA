import type { MesFaturamento } from "./contador-milhao"

/** A GD começou em jul/2024: o contador do milhão conta daí. */
export const INICIO_GD = "2024-07"

/**
 * Primeiro mês com todas as obras cadastradas no sistema. Antes dele o banco
 * tem só parte delas (jan–set/2026: 90 obras no banco contra 122 na planilha),
 * então esses meses vêm do histórico abaixo.
 */
export const INICIO_CADASTRO_COMPLETO = "2026-07"

/**
 * Faturamento de jul/2024 a jun/2026, da aba "Clientes" da planilha financeira
 * de 2026: a coluna "Preço da obra" somada pela coluna "Mês", como o "Valor
 * vendido" da aba de lucratividade, com duas diferenças:
 *
 * - linha repetida (mesmo cliente com o mesmo valor no mesmo mês) conta uma
 *   vez: a planilha tem o Dhyego 4× R$ 9.100 em abr/2026, que no sistema é uma
 *   obra só. Saem R$ 34.860 de nov/2024, R$ 95.367 de abr/2026 e R$ 6.600 de
 *   jun/2026. Linhas do mesmo cliente com valores diferentes ficam;
 * - a linha de R$ 6.577,32 de mai/2026 está digitada como texto e a planilha
 *   deixa de fora; aqui ela entra.
 *
 * O lucro fica null: a planilha só tem o resultado de jan–abr/2026, e lucro
 * pela metade daria um "desde" enganoso. O lucro da Home vem do sistema.
 */
export const HISTORICO_FATURAMENTO: MesFaturamento[] = [
    { mes: "2024-07", faturamento: 8_000, lucro: null },
    { mes: "2024-08", faturamento: 19_950, lucro: null },
    { mes: "2024-09", faturamento: 122_778, lucro: null },
    { mes: "2024-10", faturamento: 119_120, lucro: null },
    { mes: "2024-11", faturamento: 227_685.14, lucro: null },
    { mes: "2024-12", faturamento: 197_690.06, lucro: null },
    { mes: "2025-01", faturamento: 126_016.72, lucro: null },
    { mes: "2025-02", faturamento: 70_180, lucro: null },
    { mes: "2025-03", faturamento: 144_366, lucro: null },
    { mes: "2025-04", faturamento: 124_145.26, lucro: null },
    { mes: "2025-05", faturamento: 140_581, lucro: null },
    { mes: "2025-06", faturamento: 160_635.06, lucro: null },
    { mes: "2025-07", faturamento: 153_797, lucro: null },
    { mes: "2025-08", faturamento: 145_345.38, lucro: null },
    { mes: "2025-09", faturamento: 174_831, lucro: null },
    { mes: "2025-10", faturamento: 158_566.36, lucro: null },
    { mes: "2025-11", faturamento: 177_379.8, lucro: null },
    { mes: "2025-12", faturamento: 84_137, lucro: null },
    { mes: "2026-01", faturamento: 205_978.18, lucro: null },
    { mes: "2026-02", faturamento: 51_731, lucro: null },
    { mes: "2026-03", faturamento: 138_350, lucro: null },
    { mes: "2026-04", faturamento: 164_385, lucro: null },
    { mes: "2026-05", faturamento: 235_121.32, lucro: null },
    { mes: "2026-06", faturamento: 108_176, lucro: null },
]
