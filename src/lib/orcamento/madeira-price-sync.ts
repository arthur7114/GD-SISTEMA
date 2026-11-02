/**
 * Sincronização dos preços de madeira do orçamento com a tabela do fornecedor.
 *
 * Roda toda vez que o fornecedor (ou o catálogo dele) muda — inclusive ao abrir
 * um orçamento salvo, porque o fornecedor vem de `initialData`. Por isso o preço
 * digitado à mão precisa ser respeitado: antes, reabrir o orçamento reescrevia
 * silenciosamente o valor negociado com o fornecedor pelo preço de tabela.
 *
 * Item que o fornecedor novo não vende perde o preço: antes ele ficava com o
 * valor do fornecedor anterior (EPAU → Madeireira Nova → EPAU deixava a Linha
 * 11,5cm a R$ 31,81, preço da Nova, sem aviso nenhum). Zerado, cai no aviso
 * "Sem preço" e na confirmação antes de gerar a proposta, como no cálculo.
 */

export type MadeiraSincronizavel = {
    nome: string
    preco: number
    /** preço digitado à mão pelo usuário; a tabela não manda nele */
    precoManual?: boolean
}

export type SincronizacaoMadeiras<T> = {
    /** lista com os preços atualizados (mesma referência quando nada mudou) */
    itens: T[]
    /** quantos preços foram trocados pelo valor da tabela */
    atualizados: number
    /** quantas linhas perderam o preço porque o fornecedor não vende o item */
    zerados: number
    /** nomes cujo preço manual foi mantido (divergia da tabela ou o item não está nela) */
    preservados: string[]
    /** nomes que não existem no catálogo do fornecedor selecionado (ficam sem preço) */
    ausentes: string[]
}

export function sincronizarPrecosMadeira<T extends MadeiraSincronizavel>(
    itens: T[],
    catalogo: Array<{ nome: string; preco: number }>
): SincronizacaoMadeiras<T> {
    const tabela = new Map(catalogo.map((o) => [(o.nome ?? "").trim(), o.preco]))

    let atualizados = 0
    let zerados = 0
    const preservados: string[] = []
    const ausentes: string[] = []

    const proximos = itens.map((item) => {
        const nome = (item.nome ?? "").trim()
        // linha ainda sem madeira: o usuário está montando, nada a sincronizar
        if (!nome) return item

        const precoTabela = tabela.get(nome)

        if (precoTabela == null) {
            if (item.precoManual) {
                preservados.push(nome)
                return item
            }
            ausentes.push(nome)
            if (Number(item.preco) === 0) return item
            zerados++
            return { ...item, preco: 0 }
        }
        if (Number(precoTabela) === Number(item.preco)) return item

        if (item.precoManual) {
            preservados.push(nome)
            return item
        }

        atualizados++
        return { ...item, preco: precoTabela }
    })

    return {
        itens: atualizados + zerados > 0 ? proximos : itens,
        atualizados,
        zerados,
        preservados: unicos(preservados),
        ausentes: unicos(ausentes),
    }
}

function unicos(nomes: string[]) {
    return Array.from(new Set(nomes.filter(Boolean)))
}
