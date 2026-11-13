/**
 * Estresse do snapshot de orçamento (previsto) da obra e das contas a pagar que saem dele.
 *
 * Só roda contra a sandbox local (cópia do banco em 127.0.0.1:55433/gd_sandbox).
 * Uso:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:55433/gd_sandbox RESEND_API_KEY= npx tsx scripts/stress-budget-snapshot.ts
 */
import { prisma, withAuditUser } from "@/lib/prisma"
import { criarObraComHeadPedidoCompra } from "@/actions/obras/create-obra-db"
import { updateObraDB } from "@/actions/obras/update-obra-db"
import { BudgetSnapshotService } from "@/services/budget-snapshot.service"

const URL = process.env.DATABASE_URL ?? ""
if (!/127\.0\.0\.1:55433\/gd_sandbox/.test(URL)) {
    console.error("Recusado: este estresse só roda na sandbox local (127.0.0.1:55433/gd_sandbox).")
    process.exit(1)
}

const ARTHUR = 3
const ORCAMENTOS_LIVRES = [3942, 3941, 3940, 3939, 3938, 3937, 3936, 3935, 3934, 3933]
const OBRA_COMISSAO_MANUAL_PAGA = 136 // Renata lançou e pagou a comissão à mão (conta 897)
const OBRA_ANTIGA_COM_COMISSAO = 100 // julho/2026, antes da comissão automática

type Resultado = { nome: string; ok: boolean; detalhe: string }
const resultados: Resultado[] = []

async function cenario(nome: string, fn: () => Promise<string>) {
    const t0 = Date.now()
    try {
        const detalhe = await fn()
        resultados.push({ nome, ok: true, detalhe: `${detalhe} (${Date.now() - t0} ms)` })
    } catch (err) {
        resultados.push({ nome, ok: false, detalhe: err instanceof Error ? err.message : String(err) })
    }
}

function falhou(cond: boolean, msg: string) {
    if (cond) throw new Error(msg)
}

async function emParalelo<T>(n: number, fn: (i: number) => Promise<T>) {
    const r = await Promise.allSettled(Array.from({ length: n }, (_, i) => fn(i)))
    const erros = r.filter((x): x is PromiseRejectedResult => x.status === "rejected")
    const okCount = r.length - erros.length
    return { okCount, erros: erros.map((e) => (e.reason instanceof Error ? e.reason.message.split("\n").slice(-1)[0] : String(e.reason))) }
}

async function comissoesAtivas(obraId: number) {
    return prisma.contaPagar.findMany({
        where: { obra_id: obraId, origem_obra_tipo: "COMISSAO", status: { not: "CANCELADO" } },
        select: { id: true, valor_total: true, status: true },
    })
}

async function snapshot(obraId: number) {
    return prisma.obra_budget_snapshot.findUnique({ where: { obra_id: obraId } })
}

/** Payload igual ao que a tela manda ao salvar: sempre com o bloco financeiro. */
async function payloadDeSalvar(obraId: number) {
    const o = await prisma.obras.findUniqueOrThrow({ where: { id: obraId } })
    return {
        obra: { titulo: o.titulo ?? undefined, telha_escolhida: o.telha_escolhida ?? "" },
        financeiro: {
            valor_obra: Number(o.valor_obra ?? 0),
            valor_mao_de_obra: Number(o.valor_mao_de_obra ?? 0),
            pagamento_entrada: Number(o.pagamento_entrada ?? 0),
            forma_pagamento_entrada: o.forma_pagamento_entrada ?? undefined,
            pagamento_quitacao: Number(o.pagamento_quitacao ?? 0),
            forma_pagamento_quitacao: o.forma_pagamento_quitacao ?? undefined,
        },
    }
}

async function salvarObra(obraId: number) {
    const r = await updateObraDB(obraId, await payloadDeSalvar(obraId), ARTHUR)
    if (!r.ok) throw new Error(`${r.code}: ${r.message}`)
}

async function criarObra(orcamentoId: number) {
    const orc = await prisma.orcamento.findUniqueOrThrow({ where: { id: orcamentoId } })
    const valor = Number(orc.totais_comissao_preco) * 20 + 10000
    return criarObraComHeadPedidoCompra({
        orcamentoId,
        titulo: `Estresse ${orcamentoId}`,
        endereco_obra: "Rua Teste, 1",
        maps_url: "",
        tipo_obra: "Pergolado",
        largura: 3,
        comprimento: 4,
        telha_escolhida: "",
        valor_obra: valor,
        valor_mao_de_obra: 1500,
        actorUserId: ARTHUR,
        pagamento_entrada: valor / 2,
        forma_pagamento_entrada: "Pix",
        pagamento_quitacao: valor / 2,
        forma_pagamento_quitacao: "10x",
    })
}

async function main() {
    const novas: number[] = []

    await cenario("1. Criar 10 obras em paralelo: cada uma nasce com previsto e comissão", async () => {
        const r = await Promise.allSettled(ORCAMENTOS_LIVRES.map((id) => criarObra(id)))
        const erros = r.filter((x) => x.status === "rejected")
        for (const x of r) if (x.status === "fulfilled") novas.push(x.value.obraId)
        falhou(erros.length > 0, `${erros.length} criações falharam: ${(erros[0] as PromiseRejectedResult | undefined)?.reason}`)
        const semSnap: number[] = []
        const semComissao: number[] = []
        for (const id of novas) {
            if (!(await snapshot(id))) semSnap.push(id)
            if ((await comissoesAtivas(id)).length !== 1) semComissao.push(id)
        }
        falhou(semSnap.length + semComissao.length > 0, `sem previsto: [${semSnap}] · sem comissão: [${semComissao}] de ${novas.length}`)
        return `${novas.length} obras, todas com previsto e comissão de R$ 300`
    })

    await cenario("2. Abrir o previsto 25x ao mesmo tempo em cada obra sem previsto", async () => {
        const alvos = (await prisma.obras.findMany({
            where: { budget_snapshot: null },
            select: { id: true },
        })).map((o) => o.id)
        falhou(alvos.length === 0, "nenhuma obra sem previsto para testar")
        let erros = 0
        let exemplo = ""
        for (const id of alvos) {
            const r = await emParalelo(25, () => BudgetSnapshotService.getOrGenerateBaseline(id))
            erros += r.erros.length
            if (!exemplo && r.erros[0]) exemplo = r.erros[0]
        }
        const linhas = await prisma.obra_budget_snapshot.groupBy({ by: ["obra_id"], where: { obra_id: { in: alvos } }, _count: true })
        const duplicadas = linhas.filter((l) => l._count > 1).length
        falhou(erros > 0 || duplicadas > 0, `${erros} de ${alvos.length * 25} aberturas deram erro (${exemplo}) · ${duplicadas} duplicadas`)
        return `${alvos.length} obras × 25 aberturas, zero erro, um previsto por obra`
    })

    const alvo = novas[0] ?? (await prisma.obras.findFirstOrThrow({ orderBy: { id: "desc" } })).id

    await cenario("3. Comissão editada à mão sobrevive ao salvar a obra e chega na conta a pagar", async () => {
        const atual = await BudgetSnapshotService.getOrGenerateBaseline(alvo)
        await BudgetSnapshotService.updateManualValues(alvo, { ...atual, comissao_previsto: 450 }, ARTHUR)
        const aposEdicao = (await comissoesAtivas(alvo)).map((c) => Number(c.valor_total))
        await salvarObra(alvo)
        const snap = await snapshot(alvo)
        const aposSalvar = (await comissoesAtivas(alvo)).map((c) => Number(c.valor_total))
        falhou(
            Number(snap?.comissao_previsto) !== 450 || aposSalvar.join() !== "450" || aposEdicao.join() !== "450",
            `conta após editar: [${aposEdicao}] · previsto após salvar: ${snap?.comissao_previsto} · conta após salvar: [${aposSalvar}]`,
        )
        return "previsto 450 e conta 450 depois de editar e de salvar"
    })

    await cenario("4. Comissão zerada à mão continua zero ao reabrir e cancela a conta", async () => {
        const atual = await BudgetSnapshotService.getOrGenerateBaseline(alvo)
        await BudgetSnapshotService.updateManualValues(alvo, { ...atual, comissao_previsto: 0 }, ARTHUR)
        const reaberto = await BudgetSnapshotService.getOrGenerateBaseline(alvo)
        const contas = await comissoesAtivas(alvo)
        falhou(
            Number(reaberto.comissao_previsto) !== 0 || contas.length !== 0,
            `previsto ao reabrir: ${reaberto.comissao_previsto} · contas de comissão ativas: ${contas.length}`,
        )
        return "previsto 0 ao reabrir, conta cancelada"
    })

    await cenario("5. Recalcular pelo orçamento desfaz a edição e volta a conta", async () => {
        await BudgetSnapshotService.regenerateBaseline(alvo, ARTHUR)
        const snap = await snapshot(alvo)
        const contas = (await comissoesAtivas(alvo)).map((c) => Number(c.valor_total))
        falhou(Number(snap?.comissao_previsto) !== 300 || contas.join() !== "300", `previsto ${snap?.comissao_previsto} · contas [${contas}]`)
        return "previsto 300 e conta 300"
    })

    await cenario("6. 15 salvamentos + 5 edições do previsto ao mesmo tempo na mesma obra", async () => {
        const obra = novas[1] ?? alvo
        const base = await BudgetSnapshotService.getOrGenerateBaseline(obra)
        const r = await Promise.allSettled([
            ...Array.from({ length: 15 }, () => salvarObra(obra)),
            ...[310, 320, 330, 340, 350].map((v) =>
                BudgetSnapshotService.updateManualValues(obra, { ...base, comissao_previsto: v }, ARTHUR)),
        ])
        const erros = r.filter((x): x is PromiseRejectedResult => x.status === "rejected")
            .map((e) => (e.reason instanceof Error ? e.reason.message.split("\n").slice(-1)[0] : String(e.reason)))
        const snap = await snapshot(obra)
        const contas = await comissoesAtivas(obra)
        const coerente = contas.length === 1 && Number(contas[0].valor_total) === Number(snap?.comissao_previsto)
        const manual = [310, 320, 330, 340, 350].includes(Number(snap?.comissao_previsto))
        falhou(
            erros.length > 0 || !coerente || !manual,
            `${erros.length}/20 falharam (${erros[0] ?? "-"}) · previsto ${snap?.comissao_previsto} · contas [${contas.map((c) => c.valor_total)}]`,
        )
        return `20/20 ok · previsto ${snap?.comissao_previsto} = conta ${contas[0].valor_total}`
    })

    await cenario("7. Obra com comissão já lançada à mão (136) não ganha uma segunda", async () => {
        await salvarObra(OBRA_COMISSAO_MANUAL_PAGA)
        const auto = await comissoesAtivas(OBRA_COMISSAO_MANUAL_PAGA)
        falhou(auto.length > 0, `gerou ${auto.length} comissão automática além da conta 897 já paga`)
        return "só a conta 897"
    })

    await cenario("8. Obra de antes da comissão automática (100, julho) não ganha comissão ao salvar", async () => {
        await salvarObra(OBRA_ANTIGA_COM_COMISSAO)
        const auto = await comissoesAtivas(OBRA_ANTIGA_COM_COMISSAO)
        falhou(auto.length > 0, `gerou comissão retroativa de R$ ${auto[0]?.valor_total}`)
        return "nenhuma comissão retroativa"
    })

    await cenario("9. 40 aberturas do previsto + 10 salvamentos em 5 obras ao mesmo tempo", async () => {
        const obras = novas.slice(2, 7)
        falhou(obras.length < 5, "faltam obras novas")
        const r = await Promise.allSettled(obras.flatMap((id) => [
            ...Array.from({ length: 8 }, () => BudgetSnapshotService.getOrGenerateBaseline(id)),
            ...Array.from({ length: 2 }, () => salvarObra(id)),
        ]))
        const erros = r.filter((x): x is PromiseRejectedResult => x.status === "rejected")
        let incoerentes = 0
        for (const id of obras) {
            const snap = await snapshot(id)
            const contas = await comissoesAtivas(id)
            if (contas.length !== 1 || Number(contas[0].valor_total) !== Number(snap?.comissao_previsto)) incoerentes++
        }
        falhou(erros.length + incoerentes > 0, `${erros.length}/50 falharam · ${incoerentes} obras com conta ≠ previsto`)
        return "50/50 ok, conta = previsto nas 5 obras"
    })

    await cenario("10. Comissão cancelada à mão continua cancelada ao salvar a obra", async () => {
        const obra = novas[7]
        falhou(obra == null, "falta obra nova")
        const [conta] = await comissoesAtivas(obra)
        falhou(!conta, "obra sem comissão para cancelar")
        await prisma.contaPagar.update({
            where: { id: conta.id },
            data: { status: "CANCELADO", cancelamento_tipo: "DUPLICADO", cancelado_em: new Date(), cancelado_por: ARTHUR },
        })
        await salvarObra(obra)
        await BudgetSnapshotService.regenerateBaseline(obra, ARTHUR)
        const ativas = await comissoesAtivas(obra)
        falhou(ativas.length > 0, "o sync ressuscitou uma comissão cancelada à mão")
        return "segue cancelada depois de salvar e de recalcular"
    })

    await cenario("11. Carga mista: 200 operações em 10 obras ao mesmo tempo", async () => {
        const obras = novas.slice(0, 10)
        const ops: Array<() => Promise<unknown>> = []
        for (let i = 0; i < 200; i++) {
            const id = obras[i % obras.length]
            const tipo = i % 10
            if (tipo < 4) ops.push(() => BudgetSnapshotService.getOrGenerateBaseline(id))
            else if (tipo < 7) ops.push(() => salvarObra(id))
            else if (tipo < 9) ops.push(async () => {
                const atual = await BudgetSnapshotService.getOrGenerateBaseline(id)
                return BudgetSnapshotService.updateManualValues(id, { ...atual, comissao_previsto: 300 + (i % 5) * 10 }, ARTHUR)
            })
            else ops.push(() => BudgetSnapshotService.regenerateBaseline(id, ARTHUR))
        }
        const t0 = Date.now()
        const r = await Promise.allSettled(ops.map((op) => op()))
        const ms = Date.now() - t0
        const erros = r.filter((x): x is PromiseRejectedResult => x.status === "rejected")
            .map((e) => (e.reason instanceof Error ? e.reason.message.split("\n").slice(-1)[0] : String(e.reason)))
        let incoerentes = 0
        for (const id of obras.filter((o) => o !== novas[7])) {
            const snap = await snapshot(id)
            const contas = await comissoesAtivas(id)
            const esperado = Number(snap?.comissao_previsto) > 0 ? 1 : 0
            if (contas.length !== esperado || (esperado && Number(contas[0].valor_total) !== Number(snap?.comissao_previsto))) incoerentes++
        }
        const contasPorObra = await prisma.obra_budget_snapshot.groupBy({ by: ["obra_id"], where: { obra_id: { in: obras } }, _count: true })
        falhou(
            erros.length > 0 || incoerentes > 0 || contasPorObra.some((c) => c._count > 1),
            `${erros.length}/200 falharam (${erros[0] ?? "-"}) · ${incoerentes} obras com conta ≠ previsto`,
        )
        return `200/200 ok em ${ms} ms, conta = previsto em todas`
    })

    console.log("")
    for (const r of resultados) console.log(`${r.ok ? "PASSOU" : "FALHOU"}  ${r.nome}\n        ${r.detalhe}`)
    const falhas = resultados.filter((r) => !r.ok).length
    console.log(`\n${resultados.length - falhas}/${resultados.length} cenários passaram`)
}

withAuditUser(ARTHUR, main)
    .catch((err) => {
        console.error(err)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
