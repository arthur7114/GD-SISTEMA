import assert from "node:assert/strict"

import { gravarEvento } from "../src/services/leads/lead-eventos-repo"

// Banco de mentira com o que gravarEvento usa.
function txFalso(status: string) {
  const motivos = [
    { id: 1, nome: "Acima do que esperava", ativo: true },
    { id: 9, nome: "Motivo aposentado", ativo: false },
  ]
  const atualizado: Record<string, unknown>[] = []
  const tx = {
    lead_evento: { createMany: async () => ({ count: 1 }) },
    lead: {
      findUnique: async () => ({ status }),
      update: async ({ data }: { data: Record<string, unknown> }) => atualizado.push(data),
    },
    motivo_perda: {
      findFirst: async ({ where }: { where: { nome: string; ativo: boolean } }) =>
        motivos.find((m) => m.nome === where.nome && m.ativo === where.ativo) ?? null,
    },
  }
  return { tx: tx as never, atualizado }
}

const quando = new Date(Date.UTC(2026, 10, 16, 15))
const perda = (dados: Record<string, unknown> | null) => ({
  lead_id: 1,
  tipo: "PERDIDO" as const,
  origem: "gd" as const,
  ocorrido_em: quando,
  dados,
})

async function main() {
  // Motivo pelo nome e detalhe livre.
  let t = txFalso("ORCAMENTO")
  await gravarEvento(t.tx, perda({ motivo: " Acima do que esperava ", detalhe: "achou caro" }))
  assert.deepEqual(t.atualizado, [
    { status: "PERDIDO", perdido_em: quando, motivo_perda_id: 1, motivo_perda_detalhe: "achou caro" },
  ])

  // Sem motivo, ou motivo fora da lista ativa: perde sem motivo.
  for (const dados of [null, { motivo: "Não existe" }, { motivo: "Motivo aposentado" }]) {
    t = txFalso("ORCAMENTO")
    await gravarEvento(t.tx, perda(dados))
    assert.deepEqual(t.atualizado, [{ status: "PERDIDO", perdido_em: quando }])
  }

  // Lead já ganho não vira perdido.
  t = txFalso("GANHO")
  await gravarEvento(t.tx, perda({ motivo: "Acima do que esperava" }))
  assert.deepEqual(t.atualizado, [])

  console.log("perda: ok")
}

main()
