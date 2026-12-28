type Linha = { descricao: string; quantidade: number; tamanho: string }
type Preco = { fornecedorId: number | null; descricao: string; tipo: string; preco_unitario: number }

export type ComparacaoMadeira = {
    fornecedorId: number
    total: number
    completas: number
}

// Uma única madeireira deve atender ao corte inteiro. A ordem do seletor
// (alfabética) desempata totais iguais em centavos.
export function escolherMadeireira(linhas: Linha[], ids: readonly number[], catalogo: Preco[]) {
    if (!linhas.length) return null
    const tabelas = new Map(ids.map(id => [id, new Map<string, number>()] as const))
    for (const item of catalogo) {
        if (item.fornecedorId == null || item.tipo?.toLowerCase() !== "madeira") continue
        tabelas.get(item.fornecedorId)?.set(item.descricao.trim(), Number(item.preco_unitario))
    }

    let melhor: { fornecedorId: number; total: number; precos: Map<string, number> } | null = null
    let completas = 0
    for (const [fornecedorId, precos] of tabelas) {
        let custo = 0
        for (const linha of linhas) {
            const preco = precos.get(linha.descricao.trim()) ?? 0
            const metros = Number(linha.tamanho.replace(",", "."))
            if (!(preco > 0 && metros > 0 && linha.quantidade > 0)) {
                custo = NaN
                break
            }
            custo += preco * metros * linha.quantidade
        }
        if (!Number.isFinite(custo)) continue
        completas++
        const total = Math.round(custo * 100) / 100
        if (!melhor || total < melhor.total) melhor = { fornecedorId, total, precos }
    }
    return melhor && { ...melhor, completas }
}

type Peca = {
    nome: string
    componente: string
    tamanho?: string | number
    preco: number
    precoManual?: boolean
}

// Recalcular gera novos IDs. Não transfira negociações entre medidas ou usos.
export function manterPrecosNegociados<T extends Peca>(novas: T[], anteriores: Peca[]): T[] {
    const chave = (p: Peca) => JSON.stringify([
        p.nome.trim(), p.componente, Number(String(p.tamanho).replace(",", ".")),
    ])
    const manuais = new Map(anteriores.filter(p => p.precoManual).map(p => [chave(p), p.preco]))
    return novas.map(p => {
        const preco = manuais.get(chave(p))
        return preco == null ? p : { ...p, preco, precoManual: true }
    })
}
