/**
 * Itens do orçamento que ficaram sem preço.
 *
 * Quando o fornecedor escolhido não tem o item cadastrado (ex.: "Linha 11,5cm"
 * na EPAU Massaranduba), o cálculo põe R$ 0 e o orçamento sai mais barato sem
 * ninguém perceber. Linha vazia, ainda sem nome, não conta: é o usuário montando
 * o item à mão.
 */
export function itensSemPreco(itens: Array<{ nome?: string | null; preco?: number | string | null }>): string[] {
    const nomes = itens
        .map((item) => ({ nome: (item.nome ?? "").trim(), preco: Number(item.preco) }))
        .filter((item) => item.nome !== "" && !(item.preco > 0))
        .map((item) => item.nome)
    return Array.from(new Set(nomes))
}
