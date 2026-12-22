// Teste de integração da retirada de lucro. Roda SÓ no banco de teste local
// (127.0.0.1:55432/gd_teste): apaga e recria os dados que usa.
//   DATABASE_URL=postgresql://postgres@127.0.0.1:55432/gd_teste npx tsx scripts/test-retirada-integracao.ts
import assert from "node:assert/strict"

const url = process.env.DATABASE_URL ?? ""
if (!/@127\.0\.0\.1:55432\/gd_teste/.test(url)) {
  console.error("Recusado: este teste só roda no banco de teste local (127.0.0.1:55432/gd_teste).")
  process.exit(1)
}
process.env.RESEND_API_KEY = ""

async function main() {
  const { prisma, withAuditUser } = await import("../src/lib/prisma")
  const { getTodayDateOnly, shiftDateOnly } = await import("../src/lib/date-only")
  const { lerPainel, lerNumerosObras, lerDinheiroDaGd, lerResumoMes, lerHistorico } = await import("../src/lib/retiradas/dados")
  const { calcularSaldoObra } = await import("../src/lib/retiradas/calculo")
  const ops = await import("../src/lib/retiradas/operacoes")
  const { updatePayable } = await import("../src/actions/financeiro/payables/update")

  const hoje = getTodayDateOnly()
  const ontem = shiftDateOnly(hoje, -1)
  const ts = (ymd: string) => new Date(`${ymd}T10:00:00.000Z`)
  const dia = (ymd: string) => new Date(`${ymd}T12:00:00.000Z`)

  // ── Limpa e semeia ────────────────────────────────────────────────────────
  await prisma.$executeRawUnsafe(`
    TRUNCATE retirada_itens, retiradas, obra_fechamentos, lancamentos, contas_pagar, contas_receber,
      centros_custo, obras, cliente, contas_bancarias, categorias RESTART IDENTITY CASCADE
  `)
  const user = await prisma.user.upsert({
    where: { email: "teste-retirada@local" },
    create: { name: "Teste", email: "teste-retirada@local", password_hash: "x" },
    update: {},
  })

  // A migração grava a data de corte do dia em que rodou; o teste conta com o corte em hoje.
  await prisma.fluxoCaixaParametro.updateMany({ data: { retirada_data_corte: dia(hoje) } })

  await withAuditUser(user.id, async () => {
    const dist = await prisma.categoria.create({ data: { nome: "Distribuição de Lucros", tipo: "DESPESA" } })
    await prisma.categoria.create({ data: { nome: "Retirada de Lucro", tipo: "DESPESA", categoria_pai_id: dist.id } })
    const custoPai = await prisma.categoria.create({ data: { nome: "Custos diretos", tipo: "CUSTO" } })
    const custo = await prisma.categoria.create({ data: { nome: "Madeiras", tipo: "CUSTO", categoria_pai_id: custoPai.id } })
    const recPai = await prisma.categoria.create({ data: { nome: "Receitas", tipo: "RECEITA" } })
    const rec = await prisma.categoria.create({ data: { nome: "Receita de obra", tipo: "RECEITA", categoria_pai_id: recPai.id } })
    const banco = await prisma.contasBancaria.create({ data: { nome: "Banco", saldo_inicial: 0, saldo_atual: 30000 } })
    const cliente = await prisma.cliente.create({ data: { nome: "Cliente Teste" } as never })

    const novaObra = async (titulo: string, conclusao: string | null, status: "FINALIZADO" | "EXECUCAO" = "FINALIZADO") => {
      const obra = await prisma.obras.create({
        data: {
          titulo,
          cliente_id: cliente.id,
          endereco_obra: "Rua",
          maps_url: "",
          tipo_obra: "Telhado",
          largura: 1,
          comprimento: 1,
          telha_escolhida: "x",
          valor_obra: 10000,
          valor_mao_de_obra: 1000,
          status,
          data_conclusao: conclusao ? ts(conclusao) : null,
        },
      })
      const cc = await prisma.centroCusto.create({ data: { nome: titulo, obra_id: obra.id } })
      return { obra, cc }
    }
    const lanc = (tipo: "RECEITA" | "DESPESA", valor: number, ccId: number) =>
      prisma.lancamento.create({
        data: {
          tipo,
          descricao: `${tipo} teste`,
          valor,
          data_lancamento: dia(hoje),
          data_competencia: dia(hoje),
          categoria_id: tipo === "RECEITA" ? rec.id : custo.id,
          centro_custo_id: ccId,
          conta_bancaria_id: banco.id,
        },
      })

    // A: recebeu 10.000, pagou 6.000, deve 1.000 → lucro 3.000 liberado.
    const A = await novaObra("Obra A", hoje)
    await lanc("RECEITA", 10000, A.cc.id)
    await lanc("DESPESA", 6000, A.cc.id)
    await prisma.contaPagar.create({
      data: {
        descricao: "Mão de obra A",
        valor_total: 1000,
        data_emissao: dia(hoje),
        data_vencimento: dia(shiftDateOnly(hoje, 60)),
        categoria_id: custo.id,
        obra_id: A.obra.id,
        centro_custo_id: A.cc.id,
      },
    })
    // B: concluída ontem (antes do corte), lucro 2.000.
    const B = await novaObra("Obra B", ontem)
    await lanc("RECEITA", 5000, B.cc.id)
    await lanc("DESPESA", 3000, B.cc.id)
    // C: recebeu 7.000, falta receber 3.000, pagou 6.000 → lucro 4.000, travado 3.000, liberado 1.000.
    const C = await novaObra("Obra C", hoje)
    await lanc("RECEITA", 7000, C.cc.id)
    await lanc("DESPESA", 6000, C.cc.id)
    await prisma.contaReceber.create({
      data: {
        descricao: "Quitação C",
        valor_total: 3000,
        data_emissao: dia(hoje),
        data_vencimento: dia(shiftDateOnly(hoje, 60)),
        categoria_id: rec.id,
        obra_id: C.obra.id,
        centro_custo_id: C.cc.id,
      } as never,
    })
    // D: prejuízo.
    const D = await novaObra("Obra D", hoje)
    await lanc("RECEITA", 1000, D.cc.id)
    await lanc("DESPESA", 3000, D.cc.id)
    // E: em execução, não aparece.
    await novaObra("Obra E", null, "EXECUCAO")

    return { A: A.obra.id, B: B.obra.id, C: C.obra.id, D: D.obra.id, custoId: custo.id }
  }).then(async (ids) => {
    const { A, B, C, D } = ids
    const u = user.id
    const as = <T>(fn: () => Promise<T>) => withAuditUser(u, fn)
    const erroDe = async (p: Promise<unknown>) => {
      try {
        await p
        return null
      } catch (e) {
        const z = e as { codigo?: string; message: string; issues?: { message: string }[] }
        return z.codigo ?? z.issues?.[0]?.message ?? z.message
      }
    }

    // 1. Painel antes de fechar: B fica de fora (antes do corte); E não é finalizada.
    let painel = await lerPainel()
    assert.deepEqual(painel.semFechamento.map((o) => o.titulo).sort(), ["Obra A", "Obra C", "Obra D"])
    assert.equal(painel.liberadas.length, 0)
    assert.equal(painel.teto.podeRetirarC, 0)

    // 2. Saldos.
    const n = await lerNumerosObras([A, C, D])
    const sA = calcularSaldoObra({ ...n.get(A)!, ajustesC: 0 })
    assert.equal(sA.lucroC, 300000)
    assert.equal(sA.disponivelC, 300000)
    const sC = calcularSaldoObra({ ...n.get(C)!, ajustesC: 0 })
    assert.equal(sC.travadoC, 300000)
    assert.equal(sC.disponivelC, 100000)

    // 3. Fechar: B exige inclusão; A não fecha duas vezes; D fecha com liberado 0.
    assert.equal(await erroDe(as(() => ops.fecharObra(u, { obraId: B }))), "ANTES_DO_CORTE")
    await as(() => ops.incluirObra(u, B))
    assert.equal((await as(() => ops.fecharObra(u, { obraId: B }))).liberadoC, 200000)
    assert.equal(
      await erroDe(as(() => ops.fecharObra(u, { obraId: A, reserva: 100 }))),
      "Diga o motivo da reserva ou do imposto."
    )
    assert.equal((await as(() => ops.fecharObra(u, { obraId: A, reserva: 500, motivo: "garantia" }))).liberadoC, 250000)
    assert.equal(await erroDe(as(() => ops.fecharObra(u, { obraId: A }))), "JA_FECHADA")
    // Dois fechamentos ao mesmo tempo: um só passa.
    const duplos = await Promise.allSettled([
      as(() => ops.fecharObra(u, { obraId: C })),
      as(() => ops.fecharObra(u, { obraId: C })),
    ])
    assert.equal(duplos.filter((r) => r.status === "fulfilled").length, 1)
    assert.equal((await as(() => ops.fecharObra(u, { obraId: D }))).liberadoC, 0)

    painel = await lerPainel()
    assert.deepEqual(painel.liberadas.map((o) => o.titulo), ["Obra B", "Obra A", "Obra C"])
    assert.equal(painel.semSaldo.map((o) => o.titulo).join(), "Obra D")
    assert.equal(painel.teto.disponivelObrasC, 550000)
    // Caixa 30.000 − conta aberta de A (vence em 60 dias, mas já lançada) = 29.000.
    assert.equal(painel.teto.tetoC, 2900000)
    assert.equal(painel.teto.podeRetirarC, 550000)

    // 4. Acima do liberado.
    const base = { vencimento: hoje }
    assert.equal(
      await erroDe(as(() => ops.retirar(u, { ...base, idempotencyKey: "k-acima-001", itens: [{ obraId: A, valor: 2500.01 }] }))),
      "LIBERADO_MUDOU"
    )
    assert.equal(
      await erroDe(as(() => ops.retirar(u, { ...base, idempotencyKey: "k-passado-1", vencimento: shiftDateOnly(hoje, -1), itens: [{ obraId: A, valor: 1 }] }))),
      "O vencimento não pode ser no passado."
    )
    assert.equal(
      await erroDe(as(() => ops.retirar(u, { ...base, idempotencyKey: "k-centavo1", itens: [{ obraId: A, valor: 1.005 }] }))),
      "Valor inválido: use até 2 casas decimais e nada negativo."
    )

    // 5. Duas retiradas ao mesmo tempo da mesma obra: só uma cabe.
    const corrida = await Promise.allSettled([
      as(() => ops.retirar(u, { ...base, idempotencyKey: "k-corrida-1", itens: [{ obraId: A, valor: 1500 }] })),
      as(() => ops.retirar(u, { ...base, idempotencyKey: "k-corrida-2", itens: [{ obraId: A, valor: 1500 }] })),
    ])
    const ok = corrida.filter((r) => r.status === "fulfilled")
    const falhou = corrida.filter((r) => r.status === "rejected") as PromiseRejectedResult[]
    assert.equal(ok.length, 1)
    assert.equal((falhou[0].reason as { codigo?: string }).codigo, "LIBERADO_MUDOU")
    const primeira = (ok[0] as PromiseFulfilledResult<{ retiradaId: number; contaPagarId: number }>).value
    // Qualquer uma das duas pode ganhar a corrida: repete com a chave da vencedora.
    const chaveVencedora = corrida[0].status === "fulfilled" ? "k-corrida-1" : "k-corrida-2"

    // 6. Idempotência: mesma chave devolve a mesma retirada, em série e em paralelo.
    const repetida = await as(() => ops.retirar(u, { ...base, idempotencyKey: chaveVencedora, itens: [{ obraId: A, valor: 1500 }] }))
    assert.equal(repetida.retiradaId, primeira.retiradaId)
    const paralelas = await Promise.all([
      as(() => ops.retirar(u, { ...base, idempotencyKey: "k-paralela", itens: [{ obraId: B, valor: 100 }] })),
      as(() => ops.retirar(u, { ...base, idempotencyKey: "k-paralela", itens: [{ obraId: B, valor: 100 }] })),
    ])
    assert.equal(paralelas[0].retiradaId, paralelas[1].retiradaId)
    assert.equal(await prisma.retirada.count(), 2)

    // 7. A conta da retirada não entra no "a pagar" da obra, mas sai do dinheiro da GD.
    const conta = await prisma.contaPagar.findUniqueOrThrow({ where: { id: primeira.contaPagarId } })
    assert.equal(Number(conta.valor_total), 1500)
    assert.equal(conta.obra_id, null)
    assert.match(conta.descricao, /^Retirada de lucro #\d+ — 1 obra$/)
    const nA = (await lerNumerosObras([A])).get(A)!
    assert.equal(nA.aPagarAbertoC, 100000)
    assert.equal(nA.retiradoC, 150000)
    const caixa = await lerDinheiroDaGd()
    assert.equal(caixa.outrasContasC, 260000) // mão de obra de A (1.000) + as duas retiradas
    assert.equal(caixa.retiradasAPagarC, 160000) // 1.500 + 100

    // 8. Teto: caixa curto pede confirmação.
    await as(() => prisma.contasBancaria.updateMany({ data: { saldo_atual: 1000 } }))
    assert.equal(
      await erroDe(as(() => ops.retirar(u, { ...base, idempotencyKey: "k-teto-001", itens: [{ obraId: B, valor: 1900 }] }))),
      "ACIMA_DO_TETO"
    )
    const comConfirmacao = await as(() =>
      ops.retirar(u, { ...base, idempotencyKey: "k-teto-001", confirmarAcimaDoTeto: true, itens: [{ obraId: B, valor: 1900 }] })
    )
    assert.ok(comConfirmacao.retiradaId > 0)
    painel = await lerPainel()
    assert.ok(painel.teto.tetoC < 0)
    assert.equal(painel.teto.podeRetirarC, 0)

    // 9. Editar valor da conta de retirada é bloqueado; descrição pode.
    const editar = (valor: number, categoria_id = conta.categoria_id) =>
      as(() =>
        updatePayable(conta.id, {
          descricao: "Outra descrição",
          valor,
          data_emissao: conta.data_emissao,
          data_vencimento: conta.data_vencimento,
          categoria_id,
        })
      )
    assert.match(String(await erroDe(editar(999))), /valor e categoria não mudam/)
    assert.match(String(await erroDe(editar(1500, ids.custoId))), /valor e categoria não mudam/)
    await editar(1500)

    // 10. Cancelar a conta devolve o saldo à obra.
    await as(() => prisma.contaPagar.update({ where: { id: conta.id }, data: { status: "CANCELADO" } }))
    assert.equal((await lerNumerosObras([A])).get(A)!.retiradoC, 0)

    // 11. Entrou custo depois da retirada: aparece "retirado acima".
    await as(() => ops.retirar(u, { ...base, idempotencyKey: "k-c-total", confirmarAcimaDoTeto: true, itens: [{ obraId: C, valor: 1000 }] }))
    const cc = await prisma.centroCusto.findFirstOrThrow({ where: { obra_id: C } })
    await as(() =>
      prisma.lancamento.create({
        data: {
          tipo: "DESPESA",
          descricao: "custo atrasado",
          valor: 1500,
          data_lancamento: dia(hoje),
          data_competencia: dia(hoje),
          categoria_id: ids.custoId,
          centro_custo_id: cc.id,
        },
      })
    )
    painel = await lerPainel()
    const acima = painel.retiradoAcima.find((o) => o.obraId === C)
    assert.ok(acima, "C deveria aparecer como retirado acima")

    // 12. Reabrir tira a obra do liberado e bloqueia retirada nova.
    await as(() => ops.reabrirObra(u, { obraId: A, motivo: "faltou nota" }))
    painel = await lerPainel()
    assert.ok(!painel.liberadas.some((o) => o.obraId === A))
    assert.ok(painel.semFechamento.some((o) => o.obraId === A))
    assert.equal(
      await erroDe(as(() => ops.retirar(u, { ...base, idempotencyKey: "k-reaberta", itens: [{ obraId: A, valor: 1 }] }))),
      "NAO_FECHADA"
    )
    // Fechar de novo volta ao normal.
    await as(() => ops.fecharObra(u, { obraId: A }))

    // 13. Obra que sai de Finalizado vai para "atenção".
    await as(() => prisma.obras.update({ where: { id: B }, data: { status: "PENDENCIA" } }))
    painel = await lerPainel()
    assert.ok(painel.atencao.some((o) => o.obraId === B))
    assert.ok(!painel.liberadas.some((o) => o.obraId === B))

    // 13b. Dinheiro da GD: obra em andamento reserva o que recebeu, e pagar conta lançada não muda o teto.
    await as(() => prisma.obras.update({ where: { id: B }, data: { status: "FINALIZADO" } }))
    await as(() => prisma.contasBancaria.updateMany({ data: { saldo_atual: 50000 } }))
    const tetoAgora = async () => (await lerPainel()).teto.tetoC
    const tetoSemObra = await tetoAgora()
    const andamento = await prisma.obras.findFirstOrThrow({ where: { titulo: "Obra E" } })
    const ccE = (await prisma.centroCusto.findFirstOrThrow({ where: { obra_id: andamento.id } })).id
    const catReceita = await prisma.categoria.findFirstOrThrow({ where: { nome: "Receita de obra" } })
    const banco1 = await prisma.contasBancaria.findFirstOrThrow()
    const movimentar = (tipo: "RECEITA" | "DESPESA", valor: number, contaPagarId?: number) =>
      as(async () => {
        await prisma.lancamento.create({
          data: {
            tipo,
            descricao: `${tipo} E`,
            valor,
            data_lancamento: dia(hoje),
            data_competencia: dia(hoje),
            categoria_id: tipo === "RECEITA" ? catReceita.id : ids.custoId,
            centro_custo_id: ccE,
            conta_bancaria_id: banco1.id,
            conta_pagar_id: contaPagarId,
          },
        })
        await prisma.contasBancaria.update({
          where: { id: banco1.id },
          data: { saldo_atual: { increment: tipo === "RECEITA" ? valor : -valor } },
        })
      })
    const contaE = (descricao: string, valor: number, vencimento: string) =>
      as(() =>
        prisma.contaPagar.create({
          data: {
            descricao,
            valor_total: valor,
            data_emissao: dia(hoje),
            data_vencimento: dia(vencimento),
            categoria_id: ids.custoId,
            obra_id: andamento.id,
            centro_custo_id: ccE,
          },
        })
      )
    // Entrada do cliente: o caixa sobe e o dinheiro da GD não.
    await as(() =>
      prisma.contaReceber.create({
        data: {
          descricao: "Quitação E",
          valor_total: 4000,
          data_emissao: dia(hoje),
          data_vencimento: dia(hoje),
          categoria_id: catReceita.id,
          obra_id: andamento.id,
          centro_custo_id: ccE,
        } as never,
      })
    )
    await movimentar("RECEITA", 6000)
    assert.equal(await tetoAgora(), tetoSemObra)
    painel = await lerPainel()
    assert.deepEqual(painel.emAndamento.map((o) => [o.titulo, o.reservaC]), [["Obra E", 600000]])
    // Conta de outro mês: lançar não muda, pagar não muda.
    const madeira = await contaE("Madeira E", 2000, shiftDateOnly(hoje, 45))
    assert.equal(await tetoAgora(), tetoSemObra)
    await movimentar("DESPESA", 2000, madeira.id)
    await as(() => prisma.contaPagar.update({ where: { id: madeira.id }, data: { valor_pago: 2000, status: "PAGO" } }))
    assert.equal(await tetoAgora(), tetoSemObra)
    // Custo lançado acima do que a obra vai render: o prejuízo sai do dinheiro da GD.
    const cara = await contaE("Custo alto E", 8500, shiftDateOnly(hoje, 45))
    assert.equal(await tetoAgora(), tetoSemObra - 50000)
    await as(() => prisma.contaPagar.delete({ where: { id: cara.id } }))
    // Retirada com vencimento em outro mês também desconta na hora.
    const longe = await as(() =>
      ops.retirar(u, {
        idempotencyKey: "k-outro-mes",
        vencimento: shiftDateOnly(hoje, 45),
        confirmarAcimaDoTeto: true,
        itens: [{ obraId: A, valor: 200 }],
      })
    )
    assert.equal(await tetoAgora(), tetoSemObra - 20000)
    await as(() => prisma.contaPagar.update({ where: { id: longe.contaPagarId }, data: { status: "CANCELADO" } }))
    await as(() => prisma.obras.update({ where: { id: B }, data: { status: "PENDENCIA" } }))

    // ── Retirada já paga, lançada direto em contas a pagar ──────────────────
    const catRetirada = await prisma.categoria.findFirstOrThrow({ where: { nome: "Retirada de Lucro" } })
    const bancoId = (await prisma.contasBancaria.findFirstOrThrow()).id
    const contaPaga = (valor: number, pagaEm: string, extra: Record<string, unknown> = {}) =>
      as(async () => {
        const c = await prisma.contaPagar.create({
          data: {
            descricao: "Retirada Lucro",
            valor_total: valor,
            valor_pago: valor,
            data_emissao: dia(pagaEm),
            data_vencimento: dia(pagaEm),
            data_pagamento: dia(pagaEm),
            status: "PAGO",
            categoria_id: catRetirada.id,
            ...extra,
          } as never,
        })
        await prisma.lancamento.create({
          data: {
            tipo: "DESPESA",
            descricao: "Pagamento: Retirada Lucro",
            valor,
            data_lancamento: dia(pagaEm),
            data_competencia: dia(pagaEm),
            categoria_id: c.categoria_id,
            conta_pagar_id: c.id,
            conta_bancaria_id: bancoId,
          },
        })
        return c.id
      })
    const obraFechada = (titulo: string, lucro: number, conclusao = hoje) =>
      as(async () => {
        const modelo = await prisma.obras.findUniqueOrThrow({ where: { id: A } })
        const o = await prisma.obras.create({
          data: {
            titulo,
            cliente_id: modelo.cliente_id,
            endereco_obra: "Rua",
            maps_url: "",
            tipo_obra: "Telhado",
            largura: 1,
            comprimento: 1,
            telha_escolhida: "x",
            valor_obra: 10000,
            valor_mao_de_obra: 1000,
            status: "FINALIZADO",
            data_conclusao: dia(conclusao),
          },
        })
        const centro = await prisma.centroCusto.create({ data: { nome: titulo, obra_id: o.id } })
        const receita = await prisma.categoria.findFirstOrThrow({ where: { nome: "Receita de obra" } })
        await prisma.lancamento.create({
          data: {
            tipo: "RECEITA",
            descricao: "receita",
            valor: lucro,
            data_lancamento: dia(conclusao),
            data_competencia: dia(conclusao),
            categoria_id: receita.id,
            centro_custo_id: centro.id,
          },
        })
        if (conclusao >= hoje) await ops.fecharObra(u, { obraId: o.id })
        return o.id
      })
    // Foto de tudo que ligar NÃO pode mudar.
    const foto = async () =>
      JSON.stringify({
        contas: await prisma.contaPagar.findMany({ orderBy: { id: "asc" } }),
        lancamentos: await prisma.lancamento.findMany({ orderBy: { id: "asc" } }),
        bancos: await prisma.contasBancaria.findMany({ orderBy: { id: "asc" } }),
        caixa: await lerDinheiroDaGd(),
      })
    const ligar = (contaPagarId: number, chave: string, itens: { obraId: number; valor: number }[]) =>
      as(() => ops.vincularRetiradaPaga(u, { contaPagarId, idempotencyKey: chave, itens }))

    const F = await obraFechada("Obra F", 1230.59)
    const G = await obraFechada("Obra G", 2049.81)
    const paga1 = await contaPaga(1741.79, hoje)
    const paga2 = await contaPaga(1167, hoje)
    const antiga = await contaPaga(300, ontem) // antes do corte: não vira aviso

    // 14. Aviso: só as pagas desde o corte e sem obra.
    painel = await lerPainel()
    assert.deepEqual(painel.pagasSemObra.map((c) => c.contaPagarId), [paga1, paga2])
    assert.equal(painel.pagasSemObra[0].valorC, 174179)
    assert.equal(painel.pagasSemObra[0].pagaEm, hoje)

    // 15. Recusas: nada é gravado.
    const antes = await foto()
    const nRetiradas = await prisma.retirada.count()
    assert.equal(await erroDe(ligar(paga1, "v-falta-001", [{ obraId: F, valor: 1230.59 }])), "SOMA_DIFERENTE")
    assert.equal(
      await erroDe(ligar(paga1, "v-sobra-001", [{ obraId: F, valor: 1230.59 }, { obraId: G, valor: 511.21 }])),
      "SOMA_DIFERENTE"
    )
    assert.equal(await erroDe(ligar(paga1, "v-acima-001", [{ obraId: F, valor: 1741.79 }])), "LIBERADO_MUDOU")
    assert.equal(
      await erroDe(ligar(paga1, "v-repete-01", [{ obraId: F, valor: 1 }, { obraId: F, valor: 1740.79 }])),
      "Obra repetida na retirada."
    )
    assert.equal(await erroDe(ligar(paga1, "v-exec-0001", [{ obraId: B, valor: 1741.79 }])), "NAO_FECHADA")
    assert.equal(await erroDe(ligar(999999, "v-inexiste1", [{ obraId: F, valor: 1 }])), "Conta a pagar não encontrada.")
    assert.equal(await prisma.retirada.count(), nRetiradas)
    assert.equal(await foto(), antes)

    const aberta = await as(() =>
      prisma.contaPagar.create({
        data: {
          descricao: "Retirada em parte",
          valor_total: 100,
          valor_pago: 50,
          data_emissao: dia(hoje),
          data_vencimento: dia(hoje),
          status: "PARCIAL",
          categoria_id: catRetirada.id,
        },
      })
    )
    assert.equal(await erroDe(ligar(aberta.id, "v-parcial-1", [{ obraId: F, valor: 100 }])), "NAO_PAGA")
    const outraCat = await contaPaga(10, hoje, { categoria_id: ids.custoId })
    assert.equal(await erroDe(ligar(outraCat, "v-outracat1", [{ obraId: F, valor: 10 }])), "OUTRA_CATEGORIA")

    // 16. Clique duplo: mesma chave em paralelo e em série dá uma retirada só; conta e caixa intactos.
    const antesDeLigar = await foto()
    const itens1 = [{ obraId: G, valor: 511.2 }, { obraId: F, valor: 1230.59 }]
    const cliques = await Promise.all([ligar(paga1, "v-duplo-001", itens1), ligar(paga1, "v-duplo-001", itens1)])
    assert.equal(cliques[0].retiradaId, cliques[1].retiradaId)
    assert.equal((await ligar(paga1, "v-duplo-001", itens1)).retiradaId, cliques[0].retiradaId)
    assert.equal(cliques[0].totalC, 174179)
    assert.equal(await prisma.retirada.count({ where: { conta_pagar_id: paga1 } }), 1)
    assert.equal(await foto(), antesDeLigar, "ligar não pode mexer em conta, lançamento ou caixa")
    const nFG = await lerNumerosObras([F, G])
    assert.equal(nFG.get(F)!.retiradoC, 123059)
    assert.equal(nFG.get(G)!.retiradoC, 51120)

    // 17. Já ligada: outra chave é recusada, em série e em corrida com obras diferentes.
    assert.equal(await erroDe(ligar(paga1, "v-denovo-01", [{ obraId: G, valor: 1741.79 }])), "JA_VINCULADA")
    const H = await obraFechada("Obra H", 1167)
    const disputa = await Promise.allSettled([
      ligar(paga2, "v-disputa-1", [{ obraId: G, valor: 1167 }]),
      ligar(paga2, "v-disputa-2", [{ obraId: H, valor: 1167 }]),
    ])
    assert.equal(disputa.filter((r) => r.status === "fulfilled").length, 1)
    const perdeu = disputa.find((r) => r.status === "rejected") as PromiseRejectedResult
    assert.equal((perdeu.reason as { codigo?: string }).codigo, "JA_VINCULADA")
    assert.equal((await lerPainel()).pagasSemObra.length, 0)

    // 18. Ligar e retirar ao mesmo tempo o mesmo saldo: só um cabe.
    const I = await obraFechada("Obra I", 1000)
    const paga3 = await contaPaga(1000, hoje)
    const contra = await Promise.allSettled([
      ligar(paga3, "v-contra-01", [{ obraId: I, valor: 1000 }]),
      as(() =>
        ops.retirar(u, { ...base, idempotencyKey: "k-contra-01", confirmarAcimaDoTeto: true, itens: [{ obraId: I, valor: 1000 }] })
      ),
    ])
    assert.equal(contra.filter((r) => r.status === "fulfilled").length, 1)
    const semVez = contra.find((r) => r.status === "rejected") as PromiseRejectedResult
    assert.equal((semVez.reason as { codigo?: string }).codigo, "LIBERADO_MUDOU")

    // 19. Histórico separa a ligada da criada no painel; desfazer devolve o saldo sem tocar na conta.
    const hist = await lerHistorico()
    assert.equal(hist.find((r) => r.contaPagarId === paga1)?.vinculada, true)
    assert.equal(hist.find((r) => r.contaPagarId === paga1)?.pagaEm, hoje)
    assert.equal(hist.find((r) => r.contaPagarId === paga1)?.criadoEm, getTodayDateOnly())
    assert.equal(hist.find((r) => r.contaPagarId === comConfirmacao.contaPagarId)?.vinculada, false)
    const antesDeDesfazer = await foto()
    await as(() => ops.desvincularRetirada(cliques[0].retiradaId))
    assert.equal(await foto(), antesDeDesfazer)
    assert.equal((await lerNumerosObras([F])).get(F)!.retiradoC, 0)
    assert.match(String(await erroDe(as(() => ops.desvincularRetirada(comConfirmacao.retiradaId)))), /criada no painel/)

    // 20. Resumo do mês, num mês fechado do passado, com as bordas dentro e fora.
    await obraFechada("Mês: primeiro dia", 2000, "2025-03-01")
    const ultima = await obraFechada("Mês: último dia", 500.5, "2025-03-31")
    await obraFechada("Mês: véspera", 9999, "2025-02-28")
    await obraFechada("Mês: seguinte", 9999, "2025-04-01")
    const r1 = await contaPaga(700, "2025-03-01")
    await contaPaga(300.25, "2025-03-31")
    await contaPaga(8888, "2025-02-28")
    await contaPaga(8888, "2025-04-01")
    await contaPaga(77, "2025-03-15", { categoria_id: ids.custoId }) // outra categoria
    const marco = await lerResumoMes("2025-03")
    assert.deepEqual(marco.obras.map((o) => o.titulo), ["Mês: primeiro dia", "Mês: último dia"])
    assert.equal(marco.obras[1].obraId, ultima)
    assert.deepEqual(marco.retiradas.map((r) => [r.data, r.valorC]), [["2025-03-01", 70000], ["2025-03-31", 30025]])
    assert.deepEqual(marco.totais, { lucroC: 250050, retiradoC: 100025, diferencaC: 150025 })
    assert.equal(marco.retiradas[0].semObra?.contaPagarId, r1)

    // Ligar não muda o total do mês: só mostra a obra.
    const mesAtual = hoje.slice(0, 7)
    const antesMes = await lerResumoMes(mesAtual)
    await ligar(paga1, "v-religar-1", itens1)
    const depoisMes = await lerResumoMes(mesAtual)
    assert.deepEqual(depoisMes.totais, antesMes.totais)
    const linha = depoisMes.retiradas.find((r) => r.contaPagarId === paga1)!
    assert.deepEqual(linha.obras.map((o) => o.obraId).sort(), [F, G].sort())
    assert.equal(linha.semObra, null)
    // Retirada a pagar (sem baixa) não conta como retirada do mês.
    assert.ok(!depoisMes.retiradas.some((r) => r.contaPagarId === comConfirmacao.contaPagarId))
    // Obra em prejuízo entra descontando.
    assert.ok(depoisMes.obras.some((o) => o.obraId === D && o.lucroC === -200000))
    const mesVazio = await lerResumoMes("2024-01")
    assert.deepEqual(mesVazio.totais, { lucroC: 0, retiradoC: 0, diferencaC: 0 })
    assert.ok(antiga > 0)

    console.log("test-retirada-integracao: ok")
  })
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
