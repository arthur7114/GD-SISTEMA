import assert from "node:assert/strict"

import {
  calcularReservaObra,
  calcularSaldoObra,
  calcularTeto,
  calcularTotaisMes,
  dividirAutomatico,
  faltaDistribuir,
  fimDoMes,
  nomeDoMes,
  normalizarMes,
  reaisParaCentavos,
  somarMeses,
} from "../src/lib/retiradas/calculo"

const base = { recebidoC: 0, pagoC: 0, aPagarAbertoC: 0, aReceberAbertoC: 0, ajustesC: 0, retiradoC: 0 }

// Obra quitada e paga: todo o lucro liberado.
{
  const s = calcularSaldoObra({ ...base, recebidoC: 765000, pagoC: 584933 })
  assert.equal(s.lucroC, 180067)
  assert.equal(s.travadoC, 0)
  assert.equal(s.liberadoC, 180067)
  assert.equal(s.disponivelC, 180067)
}

// Conta a pagar aberta sai do lucro na hora; não trava nada a mais.
{
  const s = calcularSaldoObra({ ...base, recebidoC: 1000000, pagoC: 600000, aPagarAbertoC: 100000 })
  assert.equal(s.lucroC, 300000)
  assert.equal(s.travadoC, 0)
  assert.equal(s.liberadoC, 300000)
}

// Conta a receber aberta: entra no lucro, mas fica travada.
{
  const s = calcularSaldoObra({ ...base, recebidoC: 700000, aReceberAbertoC: 300000, pagoC: 600000 })
  assert.equal(s.lucroC, 400000)
  assert.equal(s.travadoC, 300000)
  assert.equal(s.liberadoC, 100000)
}

// As duas abertas + ajustes + retirada parcial.
{
  const s = calcularSaldoObra({
    recebidoC: 700000,
    aReceberAbertoC: 300000,
    pagoC: 500000,
    aPagarAbertoC: 50000,
    ajustesC: 20000,
    retiradoC: 30000,
  })
  assert.equal(s.lucroC, 430000)
  assert.equal(s.travadoC, 300000)
  assert.equal(s.liberadoC, 100000)
}

// Travado nunca passa do lucro (obra apertada com conta a receber grande).
{
  const s = calcularSaldoObra({ ...base, recebidoC: 100000, aReceberAbertoC: 300000, pagoC: 350000 })
  assert.equal(s.lucroC, 50000)
  assert.equal(s.travadoC, 50000)
  assert.equal(s.liberadoC, 0)
}

// Prejuízo: nada travado, nada disponível.
{
  const s = calcularSaldoObra({ ...base, recebidoC: 100000, aReceberAbertoC: 50000, pagoC: 300000 })
  assert.equal(s.lucroC, -150000)
  assert.equal(s.travadoC, 0)
  assert.equal(s.disponivelC, 0)
  assert.equal(s.retiradoAcimaC, 0)
}

// Entrou custo depois da retirada: aponta quanto saiu acima.
{
  const s = calcularSaldoObra({ ...base, recebidoC: 1000000, pagoC: 900000, retiradoC: 150000 })
  assert.equal(s.liberadoC, -50000)
  assert.equal(s.disponivelC, 0)
  assert.equal(s.retiradoAcimaC, 50000)
}

// Teto: menor entre obras e dinheiro da GD; nunca negativo.
const teto = (caixaC: number, reservaObrasC: number, outrasContasC: number, disponivelObrasC: number) =>
  calcularTeto({ caixaC, reservaObrasC, outrasContasC, disponivelObrasC })
assert.equal(teto(5000000, 2000000, 1000000, 4000000).podeRetirarC, 2000000)
assert.equal(teto(5000000, 1000000, 0, 1500000).podeRetirarC, 1500000)
{
  const t = teto(1000000, 1200000, 300000, 800000)
  assert.equal(t.tetoC, -500000)
  assert.equal(t.podeRetirarC, 0)
}
// Adiantamento da GD em obra não vira dinheiro a mais no caixa.
assert.equal(teto(1000000, -400000, 0, 9000000).podeRetirarC, 1000000)

// Reserva da obra em andamento: o que entrou e ainda não foi gasto.
{
  const obra = { recebidoC: 480000, pagoC: 40000, aReceberAbertoC: 320000, aPagarAbertoC: 507516, retiradoC: 0 }
  assert.equal(calcularReservaObra(obra), 440000)
  // Pagar conta já lançada baixa caixa e reserva no mesmo valor, inclusive quando a GD passa a adiantar.
  for (const pagamentoC of [1, 327516, 507516]) {
    const depois = { ...obra, pagoC: obra.pagoC + pagamentoC, aPagarAbertoC: obra.aPagarAbertoC - pagamentoC }
    assert.equal(calcularReservaObra(obra) - calcularReservaObra(depois), pagamentoC)
    const outra = 1000000
    assert.equal(
      teto(2000000, outra + calcularReservaObra(obra), 0, 0).tetoC,
      teto(2000000 - pagamentoC, outra + calcularReservaObra(depois), 0, 0).tetoC
    )
  }
  // Cliente pagar também não muda: só a obra pronta vira lucro.
  const quitada = { ...obra, recebidoC: 800000, aReceberAbertoC: 0 }
  assert.equal(calcularReservaObra(quitada) - calcularReservaObra(obra), 320000)
}
// Obra a caminho do prejuízo guarda também o prejuízo.
assert.equal(
  calcularReservaObra({ recebidoC: 500000, pagoC: 100000, aReceberAbertoC: 0, aPagarAbertoC: 450000, retiradoC: 0 }),
  450000
)
// Obra que voltou de Finalizado: o que já foi retirado não é reservado de novo.
assert.equal(
  calcularReservaObra({ recebidoC: 500000, pagoC: 300000, aReceberAbertoC: 0, aPagarAbertoC: 0, retiradoC: 150000 }),
  50000
)

// Divisão automática: mais antigas inteiras, última parcial.
const obras = [
  { obraId: 3, disponivelC: 300000, dataConclusao: "2026-11-20" },
  { obraId: 1, disponivelC: 500000, dataConclusao: "2026-11-01" },
  { obraId: 2, disponivelC: 200000, dataConclusao: "2026-11-01" },
  { obraId: 4, disponivelC: 0, dataConclusao: "2026-10-01" },
  { obraId: 5, disponivelC: 100000, dataConclusao: null },
]
{
  const d = dividirAutomatico(obras, 850000)
  assert.deepEqual(d.itens, [
    { obraId: 1, valorC: 500000, parcial: false },
    { obraId: 2, valorC: 200000, parcial: false },
    { obraId: 3, valorC: 150000, parcial: true },
  ])
  assert.equal(d.totalC, 850000)
  assert.equal(d.ajustado, false)
}
// Valor exato de uma obra: nenhuma parcial.
assert.deepEqual(dividirAutomatico(obras, 500000).itens, [{ obraId: 1, valorC: 500000, parcial: false }])
// Centavos.
assert.deepEqual(dividirAutomatico(obras, 500001).itens.at(-1), { obraId: 2, valorC: 1, parcial: true })
// Acima do liberado: pega tudo e avisa.
{
  const d = dividirAutomatico(obras, 99999999)
  assert.equal(d.totalC, 1100000)
  assert.equal(d.ajustado, true)
  assert.equal(d.itens.at(-1)?.obraId, 5)
}
// Zero e negativo não geram itens.
assert.equal(dividirAutomatico(obras, 0).itens.length, 0)
assert.equal(dividirAutomatico(obras, -10).itens.length, 0)

// Reais → centavos.
assert.equal(reaisParaCentavos(12400.5), 1240050)
assert.equal(reaisParaCentavos(0.1 + 0.2), 30)
assert.equal(reaisParaCentavos(1.005), null)
assert.equal(reaisParaCentavos(-1), null)
assert.equal(reaisParaCentavos(Number.NaN), null)

// Fim do mês.
assert.equal(fimDoMes("2026-11-24"), "2026-11-30")
assert.equal(fimDoMes("2028-02-10"), "2028-02-29")
assert.equal(fimDoMes("2026-12-01"), "2026-12-31")

// Ligar retirada já paga: tem que fechar no centavo.
assert.equal(faltaDistribuir(350879, [123059, 204981, 22839]), 0)
assert.equal(faltaDistribuir(350879, [123059]), 227820)
assert.equal(faltaDistribuir(100, [101]), -1)
assert.equal(faltaDistribuir(100, []), 100)

// Mês pedido na URL: só "YYYY-MM" válido e nunca no futuro.
assert.equal(normalizarMes("2026-11", "2026-12-21"), "2026-11")
assert.equal(normalizarMes("2027-01", "2026-12-21"), "2026-12")
for (const ruim of [undefined, null, "", "2026-13", "2026-1", "2026-11-01", "1999-01", ["2026-11"], "x' OR 1=1"]) {
  assert.equal(normalizarMes(ruim, "2026-12-21"), "2026-12")
}
assert.equal(somarMeses("2026-12", 1), "2027-01")
assert.equal(somarMeses("2026-01", -1), "2025-12")
assert.equal(nomeDoMes("2026-12"), "dezembro de 2026")

// Totais do mês: prejuízo desconta do lucro; diferença pode ficar negativa.
assert.deepEqual(calcularTotaisMes([1169826], [834803]), { lucroC: 1169826, retiradoC: 834803, diferencaC: 335023 })
assert.deepEqual(calcularTotaisMes([300000, -200000], [150000]), { lucroC: 100000, retiradoC: 150000, diferencaC: -50000 })
assert.deepEqual(calcularTotaisMes([], []), { lucroC: 0, retiradoC: 0, diferencaC: 0 })

console.log("test-retirada-calculo: ok")
