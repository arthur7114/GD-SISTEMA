# SPEC: Estúdio de orçamento

Rascunho de 13/11/2026. Nada disso está construído.

## Objetivo

Montar o orçamento com o desenho da coberta no centro.
O desenho e a lista de materiais saem do mesmo conjunto de medidas, então um nunca contradiz o outro.
O mesmo desenho depois entra na proposta e na ordem de serviço.

## Decisões de base

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde mora a verdade | um `projeto` (medidas e parâmetros) salvo no orçamento | desenho e lista são calculados dele, nenhum é digitado |
| Motor de cálculo | motor novo, por parâmetros, ao lado do atual | o atual decide pelo nome do tipo de obra e não tem geometria |
| Tipos de obra atuais | viram predefinições | a equipe continua começando pelo que já conhece |
| Segurança de preço | teste de paridade obrigatório | com os padrões, o motor novo tem que dar a mesma lista que o atual |
| Tela | rota nova, `/orcamento/estudio` | o orçamento atual segue intacto até a equipe aprovar |
| Desenho | SVG gerado pelo sistema, sem biblioteca de desenho | é leve, imprime bem e entra no PDF |
| Edição à mão da lista | continua existindo, marcada com selo | hoje a equipe ajusta linha a linha; isso não pode sumir |

## Tela

```
┌───────────────────────────────────────────────┬────────────────┐
│ Cliente · título                     ⚠ 2      │ BANDEJA        │
│ ┌───────────────────────────────────────────┐ │ Predefinição   │
│ │ Vista: aérea | frontal | lateral          │ │ Largura        │
│ │ Telha em vista: [Colonial ▾]              │ │ Comprimento    │
│ │                                           │ │ Espessura      │
│ │               DESENHO                     │ │ Apoio traseiro │
│ │                                           │ │ Apoio          │
│ └───────────────────────────────────────────┘ │ ▸ Avançado     │
│ Madeira | Materiais | Telhas e valores        │                │
│ (tabelas, como hoje)                          │                │
└───────────────────────────────────────────────┴────────────────┘
```

- Mexeu na bandeja, o desenho e as tabelas recalculam na hora.
- Clicar numa peça do desenho destaca a linha dela na tabela, e o contrário.
- No celular e no tablet a bandeja vira gaveta que sobe de baixo.
- O ícone de atenção mostra quantos alertas existem e abre o modal.

## Parâmetros

Sempre visíveis na bandeja:

| Parâmetro | Valores | Observação |
|---|---|---|
| Predefinição | os tipos de obra atuais | preenche todos os outros |
| Largura e comprimento | metros | como hoje |
| Espessura | 15 cm · 11,5 cm | como hoje, no nome do tipo |
| Apoio traseiro | linha na parede · pranchão | a linha na parede substitui um pranchão |
| Apoio dos pranchões | coluna · pontalete | coluna nas duas pontas de cada pranchão |
| Fornecedor da madeira, cor do stain | como hoje | |

Recolhidos em "Avançado". O padrão é a regra que o motor atual já aplica:

| Parâmetro | Padrão de hoje |
|---|---|
| Pranchões | 2; ganha mais 1 a partir de 6 m de comprimento |
| Colunas por pranchão | 2, uma em cada ponta; cada coluna usa 2 linhas |
| Peça da coluna | traseira 4,5 m · frontal 3,5 m |
| Peça do pontalete | 2,5 m, 2 por pranchão |
| Terças | 1 por metro de largura, mais 1; comprimento + 0,5 m |
| Bitola da terça | 11,5 cm até 4,5 m; 15 cm acima; 11,5 cm entre 6 e 7 m |
| Caibros | a cada 32 cm; tamanho da largura |
| Beiral | 1 peça no tamanho da largura |
| Arredondamento | peças em múltiplos de 0,5 m |
| Telhas por m² | Romana 17 · Super Romana 12 · Americana 12 · Colonial 33 · Maxxi 8; mais 10 peças |
| Ferragens | francês: 3 por coluna + 3 · sextavado: 3 por pontalete + 1 por metro de linha na parede + 2 |

Mudou um padrão avançado, o campo fica marcado e tem "voltar ao padrão".

## Predefinições da primeira entrega

Quatro estruturas, cada uma em 15 e 11,5 cm.
Cobrem 1.002 dos 1.194 orçamentos dos últimos 180 dias (84%).

| Predefinição | Apoio traseiro | Apoio | Orçamentos em 180 dias |
|---|---|---|---|
| Coluna | pranchão | coluna | 282 |
| Pontalete | pranchão | pontalete | 266 |
| Linha na Parede + Coluna | linha na parede | coluna | 231 |
| Linha na Parede | linha na parede | pontalete | 223 |

Ficam para depois, na tela atual: Coberta em L (56), Caramanchão (54), Pergolado (29), Mão Francesa (21), Caibro e ripa (19), Corredores (13).

## Desenho

| Vista | Mostra |
|---|---|
| Aérea | parede, linha na parede, pranchões, terças, caibros, colunas, beiral, cotas de largura e comprimento |
| Frontal | colunas ou pontaletes, pranchão da frente, pontas das terças, altura |
| Lateral | parede, caimento, pranchões em corte, terça inclinada, beiral, inclinação da telha em vista |

Leitura da estrutura tirada do motor atual, a confirmar com a equipe:
pranchões paralelos à parede, terças da parede para a frente, caibros paralelos à parede por cima das terças.

## Inclinação e telha

Hoje o sistema não conhece inclinação: as colunas têm tamanho fixo e a telha é contada pela área plana.
Conferido no código em 13/11/2026: não há regra de inclinação no `calcularMateriais` nem em outro lugar.
Na ordem de serviço, "Queda (%)" e "Altura" saem em branco e a equipe preenche à mão na obra.
Com o estúdio, esses dois campos passam a sair preenchidos.

Decidido com o Arthur em 13/11/2026: a madeira é uma só, não muda por telha de cerâmica.
A exceção é a telha em chapa (PVC, policarbonato, sanduíche): nela a estrutura e o desenho mudam.

- Cada telha ganha no cadastro uma família (cerâmica ou chapa) e uma inclinação.
- A vista lateral tem um seletor "telha em vista" que troca a inclinação do desenho.
- Entre telhas de cerâmica, o seletor muda só a inclinação. A madeira fica igual.
- Trocar para telha em chapa muda a estrutura: outro espaçamento de apoio e outro caimento.
- Na primeira entrega a inclinação muda só o desenho e os alertas. A lista continua igual à de hoje, para manter a paridade.
- Numa fase seguinte a inclinação passa a mexer na altura da coluna, no tamanho da terça e na quantidade de telha.

O motor atual não tem regra para telha em chapa: PVC e policarbonato entram como item solto, à mão.
A regra de estrutura para chapa precisa vir da equipe antes de entrar no estúdio.

Inclinação mínima pesquisada em 13/11/2026. É o padrão proposto, e a equipe pode trocar no cadastro:

| Telha | Família | Inclinação mínima | Fonte | Confiança |
|---|---|---|---|---|
| Maxxi | cerâmica | 30% | ficha da Tegofort: 7,5 por m², galga 40,5 cm | alta, é o fabricante |
| Romana | cerâmica | 30% | Telhanorte; calculadoras citam 25% | média |
| Super Romana | cerâmica | 30% | só lojas; 12 por m², peça de 43,5 × 27,5 cm | baixa |
| Americana | cerâmica | 30% | FAD 018; Cláudio Vogel pede 36% | média |
| Colonial | cerâmica | 30% | Arthur em 13/11/2026 e apostila da USP; CEHOP Sergipe cita 25% | média |
| PVC colonial | chapa | 15% | manual da Afort: apoio a cada 66 cm no máximo, balanço de até 10 cm | alta, é o fabricante |
| Policarbonato | chapa | não encontrada | depende do fabricante e da espessura | — |
| Sanduíche térmica | chapa | não encontrada | depende do perfil | — |

Achado da pesquisa: a galga da Maxxi é 40,5 cm, e o motor põe caibro a cada 32 cm para toda telha.
Vale perguntar à equipe para qual telha os 32 cm foram pensados.

Fontes: [Tegofort Maxxi](https://tegofort.com.br/produtos/maxxi/), [Telhanorte](https://www.telhanorte.com.br/tudo-sobre-telhas), [Império das Telhas CE](https://imperiodastelhasce.com.br/produto/telha-romana-marfim-mesclada/), [FAD 018 do PBQP-H](https://pbqp-h.mdr.gov.br/wp-content/uploads/2021/09/FAD-018.pdf), [Cláudio Vogel no AECweb](https://www.aecweb.com.br/produto/telha-americana-claudio-vogel/3529), [CEHOP Sergipe](https://orse.cehop.se.gov.br/esp/ES00072.pdf), [manual Afort](https://product-hub-prd.madeiramadeira.com.br/845861/documents/cd4497af-c164-4259-b74b-cde4b0e613761301415manualdatelha2023.pdf).

## Alertas

O alerta avisa, não bloqueia.
No modal cada alerta tem "corrigir" (aplica o valor calculado) e "ignorar" (grava quem ignorou e quando).

| Alerta | Dispara quando | Depende de |
|---|---|---|
| Vão do pranchão | largura acima do limite com só 2 colunas | limite da equipe |
| Peça maior que a comercial | tamanho acima do que o fornecedor entrega | tamanho máximo por bitola |
| Inclinação abaixo do mínimo | telha em vista pede mais caimento | inclinação por telha |
| Lista diferente do desenho | linha editada à mão em quantidade ou tamanho | nada |
| Item sem preço | material sem preço no fornecedor | já existe hoje, só passa a aparecer aqui |

## Motor e dados

```
projeto (medidas + parâmetros) ─▶ motor ─┬─▶ peças com posição ─▶ desenho (3 vistas)
                                         ├─▶ lista de madeira, materiais e telhas ─▶ preços ─▶ tabelas
                                         └─▶ alertas
ajustes à mão ─▶ ficam por cima da lista, com selo e "voltar ao calculado"
```

- Motor: função pura, sem banco. O preço entra depois, como hoje.
- Banco: uma coluna nova, `orcamento.projeto` (JSON com versão, parâmetros, ajustes à mão e alertas ignorados).
- Orçamento antigo, sem `projeto`, abre na tela atual.
- Em produção a migração é passo manual; o deploy não migra.

## Teste de paridade

`scripts/test-estudio-paridade.ts`, dentro do `npm test`.
Para as 8 predefinições, em larguras e comprimentos de 1,5 a 12 m de 0,25 em 0,25, nas bordas das regras (4,5, 6 e 7 m) e em medidas quebradas, com e sem stain:
o motor novo, com os padrões, devolve a mesma madeira, os mesmos materiais e as mesmas telhas que o `calcularMateriais` atual.
São 46.656 casos. O preço fica de fora: o teste compara peças, quantidades e tamanhos.
A parte com preço compara o resultado final (receitas fixas, preço, fornecedor da telha) em mais 80 casos.

## Fases

| Fase | Entrega | Onde |
|---|---|---|
| 1 | Motor por parâmetros + paridade (`src/lib/estudio/motor.ts`), feito em 13/11/2026 | código, sem tela |
| 2 | Estúdio em `/orcamento/estudio`: desenho, bandeja, tabelas, salvar. Feito em 13/11/2026, ver abaixo | homologação |
| 3 | Alertas com corrigir e ignorar | homologação |
| 4 | Equipe testa e ajusta | homologação |
| 5 | Inclinação mexendo na lista; desenho na proposta e na OS | produção, por etapa |
| 6 | Demais tipos de obra; arrastar coluna; plano de corte no pedido de compra | depois |

## Como a fase 2 foi feita

O estúdio é um modo da tela de orçamento que já existe, não uma tela paralela.
Cliente, tabelas, totais, valores de telha, salvar e gerar proposta são os mesmos de hoje.
Muda só a Etapa 2: no lugar de "tipo de obra, largura e comprimento" entram o desenho e a bandeja.

| Item | Como ficou |
|---|---|
| Endereço | `/orcamento/estudio`, sem link no menu por enquanto |
| Desenho | 3 vistas em abas; a legenda destaca cada tipo de peça |
| Bandeja | estrutura, medidas, apoio traseiro, apoio, espessura e o Avançado recolhido |
| Lista | sai do motor ao clicar em Calcular, com receitas fixas e preço do fornecedor como hoje |
| Aviso | "O desenho mudou" quando a lista na tela é de outro desenho |
| O que grava | tipo de obra equivalente, medidas e a lista, como qualquer orçamento |
| Rascunho | guarda desenho e parâmetros no navegador, separado do rascunho da tela atual |
| Celular | bandeja abaixo do desenho; o desenho rola de lado |

### Apoios e mão francesa (13/11/2026)

Pedido do Arthur depois do primeiro teste: a coberta real mistura apoios.

| Item | Como ficou |
|---|---|
| Apoios | lista de trás para a frente; cada apoio é um pranchão com as suas peças |
| Peças do apoio | coluna e pontalete podem se misturar no mesmo pranchão (pontalete, coluna, pontalete) |
| Linha na parede | só no apoio traseiro; faz o papel do pranchão, como no cálculo de hoje |
| Regra atual | vira o ponto de partida; mexeu nos apoios, vale a lista montada ("Voltar à regra" desfaz) |
| Coluna fora do apoio traseiro | usa a peça frontal (3,5 m), como a regra de hoje já faz com o pranchão do meio |
| Tipo de obra gravado | o mais próximo: tem linha na parede ou não, tem coluna ou não |
| Mão francesa | estrutura própria, sozinha: triângulos na parede e barrotes, com a regra do cálculo atual |

A paridade cobre os 8 tipos de coberta e a mão francesa. O desenho da mão francesa é esquema: o encaixe da diagonal é suposição, a confirmar com a equipe.

### Desenho gravado no orçamento (13/11/2026)

| Item | Como ficou |
|---|---|
| Onde | coluna `orcamento.projeto` (JSON), nula em todo orçamento da tela comum |
| O que grava | medidas, estrutura, apoios e parâmetros avançados fora do padrão |
| Quando | em todo salvamento feito no estúdio: rascunho, proposta e cópia |
| Reabrir | orçamento que tem desenho abre no estúdio, com o desenho e a lista salvos |
| Segurança | o servidor confere o formato e guarda só os campos conhecidos; fora do formato, grava nulo |
| Mínimo | dois apoios; a tela não deixa remover abaixo disso |

Migração `20261113180000_orcamento_projeto`: uma coluna nova, sem mexer em dado existente. O deploy não migra: rodar `npx prisma migrate deploy` no banco antes de publicar.

Ficou para a próxima etapa:

- Clicar numa peça e destacar a linha dela na tabela.
- Telha em chapa e seletor de telha em vista. Toda cerâmica usa 30%, então o caimento ficou como campo do Avançado.
- Pontalete: o desenho mostra um apoio existente a 0,90 m abaixo do pranchão. É suposição, a confirmar com a equipe.

## Homologação

Organizada em 13/11/2026. Os detalhes estão em `docs/deploy-gd.md`.

- Endereço: https://dev.grandesignce.com.br
- Serviço `sistema-gd-hml`, puxando de `arthur7114/GD-SISTEMA`, branch `hml`.
- Banco próprio (`gd`), cópia da produção de 13/11/2026, com notificações por e-mail desligadas.
- Gerar proposta e subir arquivo na homologação ainda usam o fluxo e o bucket de produção.

## Fora do escopo agora

- Editor de desenho livre.
- Vista 3D.
- Trocar o motor da tela atual de orçamento.

## Perguntas para a equipe

1. As inclinações da tabela batem com o que vocês praticam?
2. Até quantos metros o pranchão vai com 2 colunas, sem coluna no meio?
3. Qual o maior tamanho de peça que o fornecedor entrega, por bitola?
4. Na telha em chapa (PVC, policarbonato, sanduíche), o que muda na estrutura: quais peças, que espaçamento, que caimento?
5. O caibro a cada 32 cm vale para toda telha de cerâmica, inclusive a Maxxi?
6. As peças de 4,5 m, 3,5 m e 2,5 m: quanto fica enterrado ou chumbado, e qual o pé-direito padrão?
7. A leitura da estrutura na seção "Desenho" está certa?

## Ordem da página e lista automática (13/11/2026)

Saiu da crítica da página (21/40). Vale só no estúdio; a tela Gerar Orçamento segue como estava.

| Antes | Agora |
|---|---|
| Cliente, Materiais, Resumo, Proposta ("Etapa 1 a 4") | Projeto, Lista de materiais, Preço e margem, Cliente, Proposta |
| Fornecedor e stain numa linha abaixo do desenho | Na bandeja, junto dos parâmetros |
| Total só no fim da página | Total geral e margem ao lado do desenho |
| Botão Calcular; lista velha parecia válida | Lista recalcula sozinha (350 ms depois do último ajuste) |
| Barra de progresso | Removida |

Regras do recálculo:

- A chave do cálculo é desenho + fornecedor + cor do stain. Mudou a chave, recalcula.
- Preço de madeira digitado à mão fica na peça que continuou na lista (mesma descrição, componente e tamanho).
- Edição manual em Materiais Gerais não sobrevive a um recálculo.
- Com a lista desatualizada, sem fornecedor ou com erro, "Gerar proposta" e "Salvar rascunho" não saem.
- Erro de cálculo não entra em laço: fica o aviso com "Tentar de novo".
- Orçamento salvo reabre sem recalcular (a chave é remontada com o fornecedor e o stain gravados).

Fica para depois: copy e visual das tabelas da lista, e o desenho cortado na largura do celular.

## O comprimento vai até a ponta da coberta (13/11/2026)

Regra do Arthur: o comprimento informado é da parede até a ponta da última telha, não até a coluna.

- O apoio da frente fica em `comprimento − beiral` (nunca antes da metade). Os apoios do meio se distribuem até ele.
- Terça, beiral e telha acabam no comprimento.
- A altura da frente é medida no apoio da frente.
- O desenho mostra o trecho apoiado e o beiral, e o comprimento total à esquerda. Na mão francesa, o beiral é da ponta da mão francesa até a ponta da coberta.
- A lista não mudou: a terça segue comprada com `comprimento + beiral`, como no cálculo de hoje. Se a peça também deve seguir a regra nova, é decisão à parte, porque muda a paridade.
