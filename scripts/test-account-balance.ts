import assert from "node:assert/strict"

import { getSignedAmount, reverseLancamentosBalance } from "../src/actions/financeiro/shared/account-balance"

// Receita soma, despesa subtrai.
assert.equal(getSignedAmount("RECEITA" as never, 100), 100)
assert.equal(getSignedAmount("DESPESA" as never, 100), -100)

type Delta = { id: number; delta: number }

function fakeTx(registro: Delta[]) {
    return {
        contasBancaria: {
            update: async ({ where, data }: any) => {
                const delta = data.saldo_atual.increment ?? -data.saldo_atual.decrement
                registro.push({ id: where.id, delta })
            },
        },
    } as never
}

const despesa = (id: number, valor: number, banco: number | null) => ({
    id,
    tipo: "DESPESA" as never,
    valor,
    conta_bancaria_id: banco,
})
const receita = (id: number, valor: number, banco: number | null) => ({
    id,
    tipo: "RECEITA" as never,
    valor,
    conta_bancaria_id: banco,
})

async function main() {
    // O bug do caixa: apagar o pagamento tem que devolver a despesa ao saldo.
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [despesa(1, 5622.54, 2)])
        assert.deepEqual(registro, [{ id: 2, delta: 5622.54 }])
    }

    // Apagar um recebimento tira do saldo.
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [receita(1, 300, 2)])
        assert.deepEqual(registro, [{ id: 2, delta: -300 }])
    }

    // Vários lançamentos da mesma conta viram um único update.
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [
            despesa(1, 1000, 2),
            despesa(2, 326, 2),
            receita(3, 26, 2),
        ])
        assert.deepEqual(registro, [{ id: 2, delta: 1300 }])
    }

    // Contas diferentes recebem updates separados.
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [despesa(1, 99.01, 1), despesa(2, 5622.54, 2)])
        assert.deepEqual(registro.sort((a, b) => a.id - b.id), [
            { id: 1, delta: 99.01 },
            { id: 2, delta: 5622.54 },
        ])
    }

    // Lançamento sem conta bancária não gera update.
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [despesa(1, 500, null)])
        assert.deepEqual(registro, [])
    }

    // Efeito líquido zero não toca no saldo (pagamento + estorno já compensados).
    {
        const registro: Delta[] = []
        await reverseLancamentosBalance(fakeTx(registro), [despesa(1, 1326, 2), receita(2, 1326, 2)])
        assert.deepEqual(registro, [])
    }

    // Lista vazia é inofensiva.
    {
        const registro: Delta[] = []
        assert.equal(await reverseLancamentosBalance(fakeTx(registro), []), 0)
        assert.deepEqual(registro, [])
    }

    console.log("account balance reversal: ok")
}

main()
