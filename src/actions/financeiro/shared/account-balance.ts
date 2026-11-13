import { Prisma, TipoLancamento } from "@prisma/client"

type Tx = Prisma.TransactionClient

/** Receita soma ao saldo, despesa subtrai. */
export function getSignedAmount(tipo: TipoLancamento, value: Prisma.Decimal | number) {
    const amount = Number(value)
    return tipo === TipoLancamento.RECEITA ? amount : -amount
}

export async function applyAccountDelta(tx: Tx, contaBancariaId: number | null, delta: number) {
    if (delta === 0 || !contaBancariaId) return

    await tx.contasBancaria.update({
        where: { id: contaBancariaId },
        data: delta > 0
            ? { saldo_atual: { increment: delta } }
            : { saldo_atual: { decrement: Math.abs(delta) } },
    })
}

type LancamentoParaReverter = {
    id: number
    tipo: TipoLancamento
    valor: Prisma.Decimal | number
    conta_bancaria_id: number | null
}

/**
 * Devolve ao saldo o efeito de lançamentos que estão sendo apagados em lote.
 *
 * As exclusões forçadas (conta a pagar e pedido de compra) apagavam os lançamentos
 * direto com `deleteMany`, sem desfazer o impacto no saldo da conta bancária: a
 * despesa já tinha saído do saldo e o lançamento sumia sem devolvê-la. O saldo ficava
 * menor que a soma dos lançamentos, e a conferência da Renata nunca fechava contra o
 * extrato. Sem rastro, porque esse caminho também não gravava auditoria.
 */
export async function reverseLancamentosBalance(tx: Tx, lancamentos: LancamentoParaReverter[]) {
    const porConta = new Map<number, number>()

    for (const lancamento of lancamentos) {
        if (!lancamento.conta_bancaria_id) continue
        const delta = -getSignedAmount(lancamento.tipo, lancamento.valor)
        porConta.set(lancamento.conta_bancaria_id, (porConta.get(lancamento.conta_bancaria_id) ?? 0) + delta)
    }

    for (const [contaBancariaId, delta] of porConta) {
        await applyAccountDelta(tx, contaBancariaId, delta)
    }

    return lancamentos.length
}
