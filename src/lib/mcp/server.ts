import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"

import type { McpContext } from "@/lib/mcp/context"
import { createToolkit } from "@/lib/mcp/toolkit"
import { registerCadastros } from "@/lib/mcp/tools/cadastros"
import { registerExtrato } from "@/lib/mcp/tools/extrato"
import { registerFinanceiro } from "@/lib/mcp/tools/financeiro"
import { registerGestao } from "@/lib/mcp/tools/gestao"
import { registerGuia } from "@/lib/mcp/tools/guia"
import { registerPedidos } from "@/lib/mcp/tools/pedidos"

const INSTRUCOES = `Sistema de gestão da Grand Design (obras de telhado/estrutura de madeira).
Antes de conciliar extrato, dar baixa, lançar contas, mexer em pedido ou montar relatório, chame a ferramenta guia com o assunto da tarefa e siga o método dela. Uma vez por conversa basta.
Valores em reais; datas em AAAA-MM-DD. Pedidos de compra aparecem na tela como PC-0359: use só o número (359).
Antes de lançar ou filtrar, use buscar_cadastro para achar ids de fornecedor, cliente, categoria, centro de custo, conta bancária ou obra; não invente ids. Fornecedor que não existe: cadastrar_fornecedor.
Toda gravação tem duas etapas: a primeira chamada devolve uma prévia e um código; mostre a prévia ao usuário em linguagem simples, peça o ok e só então chame de novo com o código em confirmacao.
Para conferir extrato: conciliar_extrato (não grava) e depois, se o usuário quiser, marcar_conferidos.
Para dar baixa com comprovante: baixar_conta com o campo comprovante. Para só anexar: anexar_arquivo.
Para relatórios: resumo_financeiro_mensal (caixa e resultado por mês), listar_obras (vendas), funil_orcamentos (orçamentos e conversão), resultado_obras (margem por obra). Prefira esses resumos a somar lançamentos um por um.`

export function createGdMcpServer(ctx: McpContext, origem: string) {
  const server = new McpServer(
    {
      name: "grandesign",
      title: "Grandesign",
      version: "1.0.0",
      websiteUrl: origem,
      icons: [{ src: `${origem}/images/mcp-icon.png`, mimeType: "image/png", sizes: ["256x256"] }],
    },
    { instructions: INSTRUCOES }
  )

  const kit = createToolkit(server, ctx)
  registerCadastros(kit)
  registerFinanceiro(kit)
  registerExtrato(kit)
  registerPedidos(kit)
  registerGestao(kit)
  registerGuia(kit)

  return server
}
