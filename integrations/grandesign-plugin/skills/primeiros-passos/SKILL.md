---
name: primeiros-passos
description: Use na primeira vez que o usuário falar do Grandesign ou perguntar o que dá para fazer com o sistema. Explica o que o conector faz, como funcionam as gravações com confirmação e por onde começar.
---

# Primeiros passos com o Grandesign

O Grandesign é o sistema de gestão da Grand Design (obras de pergolado, telhado e estrutura de madeira). O conector age **em nome de quem conectou**: só enxerga os módulos que essa pessoa já acessa no sistema e tudo o que grava fica registrado no nome dela.

## O que dá para fazer

| Pedido do usuário | Skill |
|---|---|
| "Confere o extrato de setembro do Itaú" | `conciliar-extrato` |
| "Paguei esse boleto, dá baixa" (com o comprovante) | `baixa-com-comprovante` |
| "Lança a conta de luz de R$ 480 pra dia 10" | `lancar-contas` |
| "Cria um pedido de madeira pra obra do Fulano" | `pedidos-de-compra` |
| "O que vence essa semana?" / "Como está o caixa?" | `agenda-financeira` |
| "Fecha setembro" / "Como foi o mês?" | `relatorio-gerencial` |
| "Quanto sobrou?" / "Para onde foi o dinheiro?" | `relatorio-de-caixa` |
| "Quanto deu essa obra?" | `margem-por-obra` |
| "Quantas obras fechamos?" / "Como está o funil?" | `relatorio-gerencial` (`listar_obras`, `funil_orcamentos`) |
| "Quanto gastamos em anúncio?" | `investimento-em-anuncio` |

## Regras que valem para tudo

1. **Ache os ids antes.** Fornecedor, cliente, categoria, centro de custo, conta bancária e obra saem de `buscar_cadastro`. Nunca invente um id. Fornecedor que não existe se cadastra com `cadastrar_fornecedor`. Se vier mais de um resultado parecido, pergunte qual é.
2. **Gravação em duas etapas.** Toda ferramenta que grava (menos `anexar_arquivo`) responde primeiro com `status: "PREVIA"` e um código em `confirmacao`.
   - Mostre a prévia ao usuário em linguagem simples (valor em R$, data em DD/MM/AAAA, nomes em vez de ids).
   - Só depois do "pode" do usuário chame de novo com **exatamente os mesmos argumentos** e o código em `confirmacao`. A resposta vem com `status: "GRAVADO"`.
   - Se mudar qualquer argumento, o código não vale: sai uma nova prévia. O código expira em 15 minutos.
   - Nunca confirme por conta própria, nem quando o usuário pediu "faz tudo". Para lotes, mostre a lista de prévias e peça um ok único para a lista.
3. **Datas no formato AAAA-MM-DD** nas ferramentas; para o usuário, DD/MM/AAAA.
4. **Pedido de compra** aparece na tela como `PC-0359`: nas ferramentas use só o número (`359`).
5. **Sem acesso?** Se a ferramenta disser que o usuário não tem o módulo, explique isso. Não tente contornar: quem libera é um administrador do sistema.

## Para começar

Se o usuário não disse o que quer, ofereça três atalhos:
- "Ver o que vence nesta semana"
- "Conferir um extrato bancário"
- "Dar baixa num pagamento com o comprovante"
