/**
 * Itens do orçamento que ficaram sem preço.
 *
 * Quando o fornecedor escolhido não tem o item cadastrado (ex.: "Linha 11,5cm"
 * na EPAU Massaranduba), o cálculo põe R$ 0 e o orçamento sai mais barato sem
 * ninguém perceber. Linha vazia, ainda sem nome, não conta: é o usuário montando
 * o item à mão.
 *
 * A conta é por LINHA, não por nome: a mesma madeira na Travessa e na Pérgola
 * são duas linhas, e digitar o preço de uma não pode apagar o aviso da outra.
 */

export type LinhaPrecificavel = {
    nome?: string | null
    preco?: number | string | null
    componente?: string | null
    /** telhas: só a linha marcada para a proposta entra no valor */
    proposta?: boolean
}

/** Preço que vale para o orçamento: positivo, aceitando "4,18" vindo de input. */
export function temPreco(preco: LinhaPrecificavel["preco"]): boolean {
    const n = typeof preco === "number" ? preco : Number(String(preco ?? "").trim().replace(",", "."))
    return Number.isFinite(n) && n > 0
}

export function linhaSemPreco(item: LinhaPrecificavel): boolean {
    return (item.nome ?? "").trim() !== "" && item.proposta !== false && !temPreco(item.preco)
}

export function linhasSemPreco<T extends LinhaPrecificavel>(itens: T[]): T[] {
    return itens.filter(linhaSemPreco)
}

/**
 * Texto do aviso: agrupa por madeira e cita o componente de cada linha, ex.:
 * "Linha 11,5cm (Travessa, Pérgola)". Componente repetido vira "×2"; sem
 * componente (materiais e telhas) fica só o nome. Passando de `max` grupos,
 * corta em "e mais N" (as linhas continuam marcadas na tabela).
 */
export function resumoSemPreco(itens: LinhaPrecificavel[], max = 8): string {
    const grupos = new Map<string, Map<string, number>>()
    for (const item of linhasSemPreco(itens)) {
        const nome = (item.nome ?? "").trim()
        const componente = (item.componente ?? "").trim()
        const componentes = grupos.get(nome) ?? new Map<string, number>()
        if (componente) componentes.set(componente, (componentes.get(componente) ?? 0) + 1)
        grupos.set(nome, componentes)
    }

    const partes = Array.from(grupos.entries()).map(([nome, componentes]) => {
        if (componentes.size === 0) return nome
        const lista = Array.from(componentes.entries()).map(([c, n]) => (n > 1 ? `${c} ×${n}` : c))
        return `${nome} (${lista.join(", ")})`
    })

    const resto = partes.length - max
    return partes.slice(0, max).join("; ") + (resto > 0 ? ` e mais ${resto}` : "")
}

/** "1 item" / "4 itens" */
export function contarItens(n: number): string {
    return n === 1 ? "1 item" : `${n} itens`
}
