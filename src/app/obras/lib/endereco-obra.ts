/**
 * `obras.endereco_obra` é um campo de texto único e vinha gravando só o logradouro.
 * O bairro e a cidade ficavam apenas na tela, vindos do cadastro do cliente, e por
 * isso sumiam ao copiar os dados do cliente para o pedido de compra — o entregador
 * recebia rua e número sem bairro. Reportado pelo Édson em 24/07 e 21/08.
 *
 * A composição é feita na gravação e desfeita na leitura, sem quebrar os endereços
 * antigos: quem já está salvo só com o logradouro continua sendo lido como tal.
 */

function clean(value: string | null | undefined) {
    return String(value ?? "").trim().replace(/\s+/g, " ")
}

function equalsLoose(a: string, b: string) {
    return (
        a.localeCompare(b, "pt-BR", { sensitivity: "base", ignorePunctuation: true }) === 0
    )
}

/** Junta logradouro, bairro e cidade em uma linha, sem repetir o que já está escrito. */
export function composeEnderecoObra(input: {
    logradouro: string | null | undefined
    bairro?: string | null
    cidade?: string | null
}) {
    const logradouro = clean(input.logradouro)
    if (!logradouro) return ""

    const jaEscritas = logradouro.split(",").map(clean).filter(Boolean)
    const partes = [logradouro]

    for (const parte of [clean(input.bairro), clean(input.cidade)]) {
        if (!parte) continue
        if (jaEscritas.some((escrita) => equalsLoose(escrita, parte))) continue
        jaEscritas.push(parte)
        partes.push(parte)
    }

    return partes.join(", ")
}

/**
 * Devolve só o logradouro para edição, removendo o sufixo de bairro/cidade que a
 * gravação acrescentou. Endereços antigos (sem sufixo) voltam inalterados, e vírgulas
 * legítimas do logradouro ("Rua X, 123") são preservadas.
 */
export function extractLogradouro(
    enderecoObra: string | null | undefined,
    referencia: { bairro?: string | null; cidade?: string | null },
) {
    let partes = clean(enderecoObra).split(",").map(clean).filter(Boolean)
    if (partes.length <= 1) return clean(enderecoObra)

    for (const parte of [clean(referencia.cidade), clean(referencia.bairro)]) {
        if (!parte) continue
        if (partes.length <= 1) break
        if (equalsLoose(partes[partes.length - 1], parte)) partes = partes.slice(0, -1)
    }

    return partes.join(", ")
}
