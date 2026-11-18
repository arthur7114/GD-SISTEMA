---
name: lancar-contas
description: Use para lançar ou corrigir contas a pagar e a receber no Grandesign, inclusive parceladas, a partir do que o usuário disser ou de um boleto, nota fiscal ou planilha. Garante categoria, fornecedor/cliente e centro de custo certos antes de gravar.
---

# Lançar e corrigir contas

## Lançar

1. **Tipo:** despesa = `pagar`; receita = `receber`.
2. **Cadastros** com `buscar_cadastro`:
   - `categoria`: use só uma que tenha `serve_conta_pagar` (ou `serve_conta_receber`) verdadeiro. Se o usuário não disser a categoria, sugira a mais provável pelo nome e confirme.
   - `fornecedor` (conta a pagar) ou `cliente` (conta a receber). Fornecedor que não existe se cadastra com `cadastrar_fornecedor` (nome e tipo); veja abaixo.
   - `centro_custo`, quando a despesa é de uma obra. Os centros de custo ligados a obras trazem `obra_id`.
3. **Datas:** `data_emissao` é a do documento (ou hoje). `data_vencimento` é o vencimento; com parcelas, é o da primeira.
4. **Parcelas:** `parcelas: N` divide o **valor total** em N parcelas mensais. Diga na prévia quanto fica cada parcela e as datas.
5. `lancar_conta` com tudo acima, mais `descricao` curta e clara (ex.: "Energia — set/2026") e `observacoes` se houver número de documento ou contexto.
6. Prévia → ok do usuário → confirmação.

### De um documento (boleto, NF, fatura)

Leia beneficiário, CNPJ, valor, vencimento, número do documento e competência. Procure o fornecedor pelo nome e, se não achar, pelo começo do nome. Se o fornecedor não existir, cadastre com `cadastrar_fornecedor`: nome como aparece no documento e o tipo, que é o ramo da empresa (madeira, telha, andaime, material, mão de obra, comissão, serviço, tecnologia, marketing, financeiro ou outro). O tipo não é a categoria financeira; a categoria continua sendo escolhida na conta. Se a prévia trouxer nomes parecidos, confirme com o usuário antes. Cliente novo ainda não se cadastra pelo conector.

Depois de lançar, ofereça anexar o boleto ou a NF com `anexar_arquivo`.

### De uma planilha (várias contas)

Monte a lista, resolva todos os cadastros antes e mostre uma tabela com descrição, fornecedor, categoria, valor e vencimento. Peça um ok único e então confirme uma a uma, avisando o progresso. Se alguma falhar, siga com as outras e liste as que falharam no fim.

## Antes de lançar, evite duplicata

`listar_contas` com o mesmo fornecedor/cliente e vencimento próximo. Se já existir uma conta com o mesmo valor, pergunte antes de criar outra.

## Corrigir

- `editar_conta` com `tipo`, `id` e **só os campos que mudam**. Para tirar um fornecedor, cliente, centro de custo ou observação, mande `null`.
- Para acrescentar uma observação sem apagar a que já existe, leia a atual com `detalhar_conta` e mande o texto completo.
- Mudar o valor de conta que já tem baixa pode deixá-la paga a mais ou a menos. Mostre isso na prévia.
- Conta paga por engano: use `estornar_baixa`, não `editar_conta`.

## Conta gerada por pedido de compra

Conta que nasceu de um pedido de compra deve ser corrigida pelo pedido (veja `pedidos-de-compra`), não aqui. Se não, o pedido e a conta ficam diferentes.
