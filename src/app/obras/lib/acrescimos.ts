/**
 * Acréscimo na obra: valor que o cliente paga além do contrato, combinado no
 * meio da obra (ex.: madeira a mais). Cada acréscimo vira uma conta a receber
 * própria, ligada à obra, e soma no valor da obra. Entrada e quitação continuam
 * sendo as do contrato.
 *
 * A conta usa origem_obra_tipo "ACRESCIMO-<n>". A tabela tem índice único em
 * (obra, origem, parcela), então cada acréscimo precisa de uma origem própria.
 */

export const ACRESCIMO_ORIGEM_PREFIXO = "ACRESCIMO"

export type AcrescimoVM = {
    contaId: number
    descricao: string
    valor: number
    forma: string | null
    status: string
    valorRecebido: number
    vencimento: string | null
}

export function isOrigemAcrescimo(origem: string | null | undefined): boolean {
    return typeof origem === "string" && origem.startsWith(`${ACRESCIMO_ORIGEM_PREFIXO}-`)
}

/** Próxima origem livre. Conta também as canceladas, que seguem ocupando o índice. */
export function proximaOrigemAcrescimo(origens: Array<string | null | undefined>): string {
    const maior = origens.reduce<number>((max, origem) => {
        if (!isOrigemAcrescimo(origem)) return max
        const n = Number(String(origem).slice(ACRESCIMO_ORIGEM_PREFIXO.length + 1))
        return Number.isInteger(n) && n > max ? n : max
    }, 0)
    return `${ACRESCIMO_ORIGEM_PREFIXO}-${maior + 1}`
}

function arredondar(valor: number) {
    return Math.round(valor * 100) / 100
}

export function totalAcrescimos(acrescimos: Array<{ valor: number }> | null | undefined): number {
    return arredondar(
        (acrescimos ?? []).reduce((soma, item) => {
            const valor = Number(item.valor)
            return soma + (Number.isFinite(valor) ? valor : 0)
        }, 0),
    )
}

/** Valor do contrato: o valor da obra sem os acréscimos. Entrada e quitação fecham sobre ele. */
export function valorContrato(valorObra: number, acrescimos: Array<{ valor: number }> | null | undefined): number {
    return arredondar(Number(valorObra || 0) - totalAcrescimos(acrescimos))
}

/** Desfazer pela obra só vale para acréscimo sem nenhum recebimento lançado. */
export function podeDesfazerAcrescimo(acrescimo: Pick<AcrescimoVM, "status" | "valorRecebido">): boolean {
    const status = String(acrescimo.status ?? "").toUpperCase()
    return (status === "PENDENTE" || status === "ATRASADO") && !(Number(acrescimo.valorRecebido) > 0)
}

export function descricaoContaAcrescimo(descricao: string, tituloObra: string): string {
    return `Acréscimo - ${descricao.trim()} - ${tituloObra}`.slice(0, 200)
}
