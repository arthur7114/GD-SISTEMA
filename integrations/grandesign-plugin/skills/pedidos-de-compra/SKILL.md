---
name: pedidos-de-compra
description: Use para criar, consultar, alterar ou andar com pedidos de compra (PC-0000) das obras no Grandesign, a partir de orçamento de fornecedor, lista de materiais ou mensagem. Cuida de itens, valor fechado, frete, entrega e da conta a pagar que o pedido gera.
---

# Pedidos de compra

Pedido aparece na tela como `PC-0359`; nas ferramentas use só `359`.

## Consultar

- `listar_pedidos` filtra por obra, fornecedor, status, categoria e texto. Traz o valor e a situação da conta a pagar ligada a cada pedido.
- `detalhar_pedido` mostra os itens, os valores (orçado, itens, fechado, realizado), a entrega e a conta a pagar vinculada.

## Criar

1. **Obra:** `buscar_cadastro` com `tipo: "obra"`, pelo cliente, título ou endereço. **Fornecedor:** `tipo: "fornecedor"`.
2. **Categoria:** `TELHA`, `MADEIRA`, `MATERIAIS` ou `ANDAIMES`. Itens de categorias diferentes vão em pedidos separados.
3. **Itens:** `{ descricao, quantidade, preco_unitario }`. Em **MADEIRA**, informe também `tamanho` (comprimento), porque o total do item é quantidade × preço × tamanho. Não mande `total`: o sistema calcula como na tela.
4. **Valor fechado:** se o fornecedor fechou um valor negociado, mande `valor_fechado`. Ele substitui a soma dos itens mais o frete. Sem isso, o valor é itens + `frete`.
5. **Entrega:** `data_entrega`, `endereco_entrega`, `nome_receptor`, `telefone_receptor`, `link_maps`.
6. **Fora do orçamento da obra?** Use `nao_previsto: true` com `motivo_extra`.
7. `criar_pedido` nasce como `RASCUNHO`, a não ser que o usuário peça outro status inicial. Prévia → ok → confirmação.

Lendo um orçamento de fornecedor (PDF ou print): confira se a soma dos itens bate com o total do documento. Se houver desconto ou valor final negociado, use `valor_fechado` e cite isso na prévia.

## Andar com o status

Ordem: `RASCUNHO → PENDENTE → APROVADO → EM_COMPRA → AGUARDANDO_PAGAMENTO → AGUARDANDO_ENTREGA → ENTREGUE` (ou `CANCELADO`).

- A partir de `APROVADO`, o pedido precisa ter fornecedor e valor.
- Ao chegar em **`AGUARDANDO_PAGAMENTO`** (ou depois) sem integração, o sistema **cria a conta a pagar**. `mudar_status_pedido` precisa então de `data_emissao` e `data_vencimento`, e aceita `numero_documento` e `observacoes_financeiro`. Avise o usuário na prévia que uma conta a pagar vai nascer, com o valor e o vencimento dela.
- O pagamento dessa conta se faz com `baixar_conta`. Veja `baixa-com-comprovante`.

## Alterar

- `editar_pedido` com `id` e só o que muda. Mandar `itens` substitui a lista inteira, então mande a lista completa.
- Mexer no valor de um pedido já integrado atualiza a conta a pagar dele.
- Pedido integrado **com pagamento feito** fica travado para edição. Para mexer nele é preciso antes desfazer a integração.

## Desfazer a integração financeira

`estornar_integracao_pedido` cancela a conta a pagar criada pelo pedido e volta o pedido para "não integrado". Com pagamento já feito, só administrador consegue. É destrutivo: na prévia, diga qual conta será cancelada e quanto já foi pago.
