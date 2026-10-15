---
name: baixa-com-comprovante
description: Use quando o usuário mandar um comprovante de pagamento ou recebimento (PIX, TED, boleto pago, recibo) ou disser que pagou ou recebeu algo. Acha a conta certa, dá a baixa no valor e na data do comprovante, anexa o arquivo e registra a observação.
---

# Baixa a partir do comprovante

## 1. Leia o comprovante

Tire do arquivo:
- valor efetivamente pago ou recebido;
- data (a do pagamento, não a do vencimento);
- quem recebeu ou quem pagou (nome, CPF/CNPJ);
- banco de origem e, se houver, número do documento ou linha digitável.

Se algo estiver ilegível, pergunte. Não chute valor nem data.

## 2. Ache a conta

- É pagamento (saiu dinheiro)? `tipo: "pagar"`. É recebimento? `tipo: "receber"`.
- `buscar_cadastro` com o nome do favorecido (`fornecedor`) ou do pagador (`cliente`).
- `listar_contas` com `status: ["PENDENTE", "PARCIAL", "ATRASADO"]`, o `fornecedor_id` ou `cliente_id`, e uma janela de vencimento de uns 30 dias em volta da data do comprovante.
- Escolha pelo valor e pelo vencimento mais próximo. Se houver mais de uma candidata, mostre as opções e deixe o usuário escolher.
- Se nenhuma conta existir, ofereça lançar uma (`lancar-contas`) e dar a baixa em seguida.

## 3. Ache a conta bancária

`buscar_cadastro` com `tipo: "conta_bancaria"`, pelo banco do comprovante. Na dúvida, pergunte.

## 4. Monte a baixa

`baixar_conta` com:
- `tipo` e `id` da conta;
- `conta_bancaria_id`;
- `valor`: o que saiu ou entrou no banco;
- `data`: a do comprovante;
- `juros` / `descontos`: quando o valor pago diferir do valor da conta por causa disso;
- `ajustar_valor_total: true`: só em conta a pagar, quando o fornecedor aceitou fechar por menos e a conta deve ser quitada assim mesmo;
- `observacao`: curta, o que aconteceu (ex.: "PIX para Madeireira X, comprovante anexo");
- `comprovante`: o arquivo, com `nome_arquivo` com extensão e `conteudo_base64` (ou `url` https pública). Aceita PDF, imagem, txt, csv, OFX e XML até 15 MB.

Valor menor que o aberto, sem `ajustar_valor_total`, vira **baixa parcial**: a conta fica PARCIAL com o saldo em aberto. Diga isso na prévia.

## 5. Prévia e confirmação

Mostre a prévia assim: conta (descrição, fornecedor/cliente, vencimento), valor da baixa, data, banco, juros/descontos, situação depois da baixa (PAGO ou PARCIAL e quanto resta) e que o comprovante vai anexado. Com o ok, chame de novo com o código em `confirmacao`.

A confirmação é à prova de repetição: chamar duas vezes com o mesmo código não paga duas vezes.

## Casos comuns

- **Só anexar** (a baixa já existe): `anexar_arquivo`, que não mexe em valores e não pede confirmação.
- **Baixa errada:** `detalhar_conta` mostra os lançamentos da conta. `estornar_baixa` com o id do lançamento desfaz a baixa, e aí se baixa de novo.
- **Um comprovante pagando várias contas:** faça uma baixa por conta, dividindo o valor, e anexe o mesmo comprovante em todas. Mostre a divisão na prévia.
- **Vários comprovantes de uma vez:** monte a lista de baixas, mostre todas as prévias numa tabela e peça um ok único. Depois confirme uma por uma.
