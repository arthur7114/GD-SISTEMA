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
 * Faturamento e lucro de jul/2024 a jun/2026, da planilha do Édson: uma linha
 * por mês, somando as obras pelo mês em que fecharam.
 *
 * - faturamento: preço de contrato das obras do mês (o `valor_obra`);
 * - lucro: o que sobrou dessas obras (recebido menos os custos delas), ou
 *   null em todos os meses se a planilha não tiver esse número.
 *
 * Exemplo: { mes: "2024-07", faturamento: 98_500, lucro: 21_300 }
 *
 * Enquanto faltar mês, a Home conta só do cadastro completo em diante e avisa
 * que falta a planilha.
 */
export const HISTORICO_FATURAMENTO: MesFaturamento[] = []
