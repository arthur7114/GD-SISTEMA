# Aprendizados dos vídeos da GD

Dezembro de 2026, depois de duas rodadas reprovadas e três vídeos aprovados.
É gosto e direção aprovados pelo Arthur. **Resultado em campanha ainda não existe:** nenhum dos três rodou até 28/12/2026.
Este é o lugar oficial. Quando um vídeo rodar, anote aqui qual gancho e qual formato venceram, sem gasto nem custo: o repositório é público, e os números ficam em `~/Documents/Dev/Tráfego/GD/Campanhas/`.

## Os três aprovados

| Vídeo | Duração | Tipo | Gancho | Ideia que segura |
|---|---|---|---|---|
| 1. Duas casas | 38 s | 3D com voz | "Duas casas na mesma rua" | Uma custa em torno de R$ 7 mil, a outra R$ 12 mil. Por quê? |
| 2. Casa de praia | 35 s | Depoimento real | A reação do filho do casal à coberta | Quem fala é o cliente, na casa dele |
| 3. Três da tarde | 46 s | 3D e obra real | "O seu carro está dentro da garagem. E está no sol." | A mesma hora, antes e depois da sombra |

O vídeo 1 foi aprovado dizendo 6 x 8 m e corrigido em 28/12/2026 para **6 x 6 m**. Falta o ok do Arthur nessa versão.

## O que foi reprovado e o que virou regra

| O que ele disse | O que estava errado | Regra |
|---|---|---|
| "Fica sem nexo, perde o racional" | Frases soltas, cada uma vendendo uma coisa | Cada frase responde à anterior |
| "Tá saindo do vídeo do nada e dizendo toca aqui" | O pedido chegava sem ponte | Antes do botão, a pergunta: "E na sua casa, quanto ficaria?" |
| "Não precisa mostrar a simulação em todos" | Tela do celular nos três vídeos | A simulação fica na página. No vídeo, no máximo um preço |
| "A trilha sonora tá péssima" | Música genérica por baixo da voz | Trilha feita para o vídeo, com efeito em cada coisa que aparece |
| "A voz ficou nada a ver", "desanimada" | Voz e emoção erradas | Voz Isabela, Eleven v4, sem tag de emoção. A `[excited]` ele achou ruim |
| "Parece tão IA" | Copy de anúncio, com frase de efeito | Frase curta, falada, com um fato em cada uma |
| "Passa a largura e o comprimento" (reprovou essa frase) | Verbo que ninguém usa | "Coloque a largura e o comprimento" |
| "Dá pra polir a hora das obras 2026" | Parede de fotos parada, repetida e com vazio | Número grande precisa ser mostrado: contador sobe, câmera abre |

## O roteiro que funcionou

1. Uma cena que a pessoa reconhece: a rua, o carro no sol, a reação do filho.
2. Uma tensão: por que essa diferença? Por que ferve, se está na garagem?
3. A explicação, mostrada e falada ao mesmo tempo.
4. Quem faz: Grand Design, região de Fortaleza, massaranduba.
5. A prova: obra real ou número.
6. A ponte: "E na sua casa, quanto ficaria?"
7. O fecho, sempre igual: "Quer solicitar seu orçamento? Clique no botão e faça sua simulação."

## Direção e ritmo

- **A cada 1 ou 2 segundos entra algo novo:** um objeto, uma palavra, um corte.
- **A coisa aparece quando é falada.** "Pilares" e o pilar sobe.
- **A câmera viaja.** Uma cena leva à outra por movimento, na batida da música.
- **Obra real entra depois do 3D.** O desenho explica, a foto prova.
- **O começo e o fim conversam.** No vídeo 3, são três da tarde duas vezes.
- **O botão fica na tela até o fim,** com a pergunta escrita em cima.

## Número e preço: conferir antes de renderizar

- Preço e quantidade de obras saem do sistema GD, só leitura ([acesso ao banco](../../../docs/operacao/acesso-banco-gd-via-ssh.md)).
- Comparar com obras do **mesmo tamanho**, não com uma faixa larga. O 6 x 8 m por R$ 12 mil saiu de uma faixa de 30 a 50 m²; obra perto desse tamanho fica em torno de R$ 14 mil.
- Usar a mediana (p50) e a metade central (p25 a p75) das obras do ano. Em 28/12/2026: 10 a 15 m², mediana de R$ 6.600; 35 a 39 m² (caso do 6 x 6), R$ 12.110. A consulta:

```sql
select count(*), percentile_cont(array[.25,.5,.75]) within group (order by b.valor_obra)
from obras b join orcamento o on o.id = b.orcamento_id
where b.data_criacao >= '2026-01-01' and o.largura * o.comprimento between 35 and 39.99;
```

- O vídeo, a página e o texto do anúncio dizem o mesmo número. Mudou um, muda os três.
- "Mais de 110 obras" vale para 2026 (conferido em 28/12/2026). **O vídeo 3 fala "este ano": em janeiro de 2027 a frase fica errada.** Trocar a voz para "em 2026" antes de rodar. Em vídeo novo, dizer o ano, nunca "este ano".
- Depoimento só vira anúncio com autorização da pessoa. A do vídeo 2 estava pendente em 28/12/2026.

## A referência que ele aprovou

Dois vídeos do Meu Licenciado (iGreen), em `~/Documents/Dev/Tráfego/GD/Criativos/2026-12/referencias/`. Ele apontou roteiro, direção, ritmo e trilha.

| Vídeo | Duração | O que copiar |
|---|---|---|
| Anúncio | 43 s | Roteiro encadeado, chicote de câmera na batida, número gigante com pontos virando gente, cartão final com botão |
| Explicação | 68 s | Processo em passos, com a tela real do produto em cada um |

## Ainda sem resposta

- Qual gancho segura mais gente nos 3 primeiros segundos.
- Se mostrar preço no vídeo 1 afasta curioso ou afasta cliente.
- Se depoimento traz pedido mais qualificado que o 3D.
