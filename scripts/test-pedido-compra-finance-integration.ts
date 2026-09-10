import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import ts from "typescript"

import {
  normalizePedidoCompraFinanceiroInput,
  PedidoCompraFinanceiroError,
} from "../src/actions/pedido_compra/manage-finance-integration"

type FinanceInput = Parameters<typeof normalizePedidoCompraFinanceiroInput>[0]

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8")

const parseSource = (path: string) =>
  ts.createSourceFile(path, readSource(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)

function getFunctionSource(path: string, functionName: string) {
  const sourceFile = parseSource(path)
  let result: string | null = null

  sourceFile.forEachChild((node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === functionName) {
      result = node.getText(sourceFile)
    }
  })

  assert.ok(result, `Função ${functionName} não encontrada em ${path}`)
  return result
}

function assertMatches(source: string, pattern: RegExp, message: string) {
  assert.match(source, pattern, message)
}

const createObraPath = "src/actions/obras/create-obra-db.ts"
const financePath = "src/actions/pedido_compra/manage-finance-integration.ts"
const statusPath = "src/actions/pedido_compra/update-pedido-compra-status-db.ts"

const createObra = readSource(createObraPath)
const createObraAction = getFunctionSource(createObraPath, "criarObraComHeadPedidoCompra")
const finance = readSource(financePath)
const integrateInTransaction = getFunctionSource(financePath, "integrarPedidoCompraAoFinanceiroInTransaction")
const updateStatusInTransaction = getFunctionSource(statusPath, "updatePedidoCompraStatusInTx")
const updateSingleStatus = getFunctionSource(statusPath, "atualizarStatusPedidoCompra")
const updateBulkStatus = getFunctionSource(statusPath, "atualizarStatusPedidosCompra")

// Criar uma obra pode gerar pedidos, mas nunca deve integrá-los ao financeiro.
assertMatches(createObraAction, /tx\.pedido_compra\.create\s*\(/, "A obra deve continuar criando os pedidos de compra")
assert.doesNotMatch(
  createObra,
  /integrarPedidoCompraAoFinanceiro/,
  "A criação da obra não pode importar nem chamar a integração financeira de pedidos",
)
assert.doesNotMatch(
  createObraAction,
  /contaPagar\.(?:create|createMany)|financeiro_integracao_status\s*:/,
  "A criação da obra não pode criar conta a pagar nem marcar pedido como integrado",
)

// O payload é obrigatório e normalizado sem acessar o banco.
const normalized = normalizePedidoCompraFinanceiroInput({
  fornecedorId: "42" as unknown as number,
  dataEmissao: "2026-09-09",
  dataVencimento: "2026-09-30",
  numeroDocumento: "  NF-123  ",
  observacoes: "  mão de obra Brito  ",
})

assert.equal(normalized.fornecedorId, 42)
assert.equal(normalized.dataEmissao.toISOString(), "2026-09-09T12:00:00.000Z")
assert.equal(normalized.dataVencimento.toISOString(), "2026-09-30T12:00:00.000Z")
assert.equal(normalized.numeroDocumento, "NF-123")
assert.equal(normalized.observacoes, "mão de obra Brito")

const normalizedWithoutOptionalFields = normalizePedidoCompraFinanceiroInput({
  fornecedorId: 42,
  dataEmissao: "2026-09-09",
  dataVencimento: "2026-09-30",
} as FinanceInput)
assert.equal(normalizedWithoutOptionalFields.numeroDocumento, null)
assert.equal(normalizedWithoutOptionalFields.observacoes, null)

const normalizedBlankOptionalFields = normalizePedidoCompraFinanceiroInput({
  fornecedorId: 42,
  dataEmissao: "2026-09-09",
  dataVencimento: "2026-09-30",
  numeroDocumento: "   ",
  observacoes: "   ",
})
assert.equal(normalizedBlankOptionalFields.numeroDocumento, null)
assert.equal(normalizedBlankOptionalFields.observacoes, null)

const invalidInputs: unknown[] = [
  undefined,
  {
    fornecedorId: 0,
    dataEmissao: "2026-09-09",
    dataVencimento: "2026-09-30",
    numeroDocumento: "NF-123",
    observacoes: "Mão de obra",
  },
  {
    fornecedorId: 42,
    dataEmissao: "2026-02-30",
    dataVencimento: "2026-09-30",
    numeroDocumento: "NF-123",
    observacoes: "Mão de obra",
  },
  {
    fornecedorId: 42,
    dataEmissao: "2026-09-30",
    dataVencimento: "2026-09-09",
    numeroDocumento: "NF-123",
    observacoes: "Mão de obra",
  },
  {
    fornecedorId: 42,
    dataEmissao: "2026-09-09",
    dataVencimento: "2026-09-30",
    numeroDocumento: "x".repeat(51),
  },
  {
    fornecedorId: 42,
    dataEmissao: "2026-09-09",
    dataVencimento: "2026-09-30",
    numeroDocumento: 123,
  },
]

for (const invalidInput of invalidInputs) {
  assert.throws(
    () => normalizePedidoCompraFinanceiroInput(invalidInput as FinanceInput),
    (error) => error instanceof PedidoCompraFinanceiroError && error.code === "DADOS_INTEGRACAO_INVALIDOS",
  )
}

assertMatches(
  integrateInTransaction,
  /const financeiro\s*=\s*normalizePedidoCompraFinanceiroInput\(input\)[\s\S]*tx\.fornecedores\.findUnique/,
  "O payload deve ser validado antes de consultar o fornecedor ou gravar a integração",
)

// A conta e o pedido devem receber os dados confirmados no popup.
for (const [field, value] of [
  ["data_emissao", "financeiro.dataEmissao"],
  ["data_vencimento", "financeiro.dataVencimento"],
  ["fornecedor_id", "financeiro.fornecedorId"],
  ["numero_documento", "financeiro.numeroDocumento"],
] as const) {
  assertMatches(
    integrateInTransaction,
    new RegExp(`${field}:\\s*${value.replace(".", "\\.")}`),
    `A conta a pagar deve persistir ${field}`,
  )
}
assertMatches(integrateInTransaction, /observacoes,/, "A conta a pagar deve persistir as observações normalizadas")
assertMatches(
  integrateInTransaction,
  /tx\.pedido_compra\.update\([\s\S]*fornecedor_id:\s*financeiro\.fornecedorId/,
  "O fornecedor confirmado também deve ser persistido no pedido",
)

// Alterar para AGUARDANDO_PAGAMENTO deve reutilizar o payload e integrar na mesma transação.
assertMatches(
  readSource(statusPath),
  /PedidoCompraStatus\.AGUARDANDO_PAGAMENTO/,
  "AGUARDANDO_PAGAMENTO deve ser um gatilho de integração",
)
assertMatches(
  updateStatusInTransaction,
  /integrationInput\?\.fornecedorId[\s\S]*assertPedidoPodeSerAprovado\(tx,\s*pedidoCompraId,\s*fornecedorIdOverride\)/,
  "O fornecedor confirmado deve ser aceito ao validar a mudança de status",
)
assertMatches(
  updateStatusInTransaction,
  /tx\.pedido_compra\.update\([\s\S]*maybeAutoIntegrarPedido\(tx,\s*pedidoCompraId,\s*userId,\s*integrationInput\)/,
  "A atualização de status e a integração devem compartilhar o mesmo transaction client e payload",
)
assertMatches(
  updateSingleStatus,
  /prisma\.\$transaction\([\s\S]*updatePedidoCompraStatusInTx\(tx,\s*id,\s*nextStatus,\s*userId,\s*integrationInput\)/,
  "A alteração individual deve ser atômica",
)
assertMatches(
  updateBulkStatus,
  /prisma\.\$transaction\([\s\S]*updatePedidoCompraStatusInTx\(tx,\s*id,\s*nextStatus,\s*userId,\s*integrationInput\)/,
  "A alteração em lote deve ser atômica",
)

const routeContracts = [
  ["src/app/api/pedido_compra/integrar/[id]/route.ts", /integrarPedidoCompraAoFinanceiro\(pedidoId,\s*actorId,\s*input\)/],
  ["src/app/api/pedido_compra/integrar/bulk/route.ts", /integrarPedidosCompraAoFinanceiro\(ids,\s*actorId,\s*body\?\.integracao\)/],
  ["src/app/api/pedido_compra/status/[id]/route.ts", /atualizarStatusPedidoCompra\(id,\s*body\?\.status,\s*actorId,\s*body\?\.integracao\)/],
  ["src/app/api/pedido_compra/status/bulk/route.ts", /atualizarStatusPedidosCompra\(ids,\s*body\?\.status,\s*actorId,\s*body\?\.integracao\)/],
] as const

for (const [path, callPattern] of routeContracts) {
  const route = readSource(path)
  assertMatches(route, callPattern, `${path} deve encaminhar o payload financeiro`)
  assertMatches(route, /DADOS_INTEGRACAO_INVALIDOS:\s*422/, `${path} deve responder 422 para payload financeiro inválido`)
  assertMatches(route, /FORNECEDOR_NAO_ENCONTRADO:\s*422/, `${path} deve responder 422 para fornecedor inexistente`)
}

assertMatches(finance, /input:\s*PedidoCompraFinanceiroInput/, "A integração manual deve exigir payload financeiro tipado")

console.log("pedido compra finance integration contracts: ok")
