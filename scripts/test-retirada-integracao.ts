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
  const { lerPainel, lerNumerosObras, lerCaixaEContasDoMes } = await import("../src/lib/retiradas/dados")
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
    // Caixa 30.000 − contas do mês (a de A vence em 60 dias: fora) = 30.000.
    assert.equal(painel.teto.tetoC, 3000000)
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

    // 7. A conta da retirada não entra no "a pagar" da obra, mas entra nas contas do mês.
    const conta = await prisma.contaPagar.findUniqueOrThrow({ where: { id: primeira.contaPagarId } })
    assert.equal(Number(conta.valor_total), 1500)
    assert.equal(conta.obra_id, null)
    assert.match(conta.descricao, /^Retirada de lucro #\d+ — 1 obra$/)
    const nA = (await lerNumerosObras([A])).get(A)!
    assert.equal(nA.aPagarAbertoC, 100000)
    assert.equal(nA.retiradoC, 150000)
    const caixa = await lerCaixaEContasDoMes()
    assert.equal(caixa.aPagarMesC, 160000)
    assert.equal(caixa.retiradasAPagarMesC, 160000) // as duas retiradas (1.500 + 100) vencem no mês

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

    console.log("test-retirada-integracao: ok")
  })
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
