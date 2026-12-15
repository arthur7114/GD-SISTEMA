# Funil de cadastro iGreen

Diagnóstico de 15/12/2026 (Arthur), com dados de 10 a 15/12. A meta é conta de luz **cadastrada** na iGreen; lead e conversa são meio.
Fontes: Meta Ads (conta `775852207244899`), tabela `igreen_leads_lp` e execuções do fluxo `CbiMBRawe8Imw3LS` (n8n, API). Revisado pelo Fable e pelo Astra 6.3.

## O funil em números

| # | Etapa | Número | Passa | Gargalo |
|---|---|---|---|---|
| 1 | Clique no anúncio → visita à LP | 249 → 192 | 77% | — |
| 2 | Visita → formulário | 192 → 33 | 17% | — |
| 3 | Formulário → 1ª mensagem entregue | 33 → 31 | 94% | 2 `erro_envio` |
| 4 | Mensagem → lead respondeu | 14 de 31 | 45% | **follow-up nunca rodou** (filtro `status = novo`) |
| 5 | Respondeu → mandou a conta | 9 de 14 | 64% | leitura da conta (áudio, PDF com senha, PDF escaneado) |
| 6 | Conta → Edson respondeu | 4 de 6 passagens | — | 18 h, 25 h, 1,5 h, 0,4 h; **2 sem resposta há 3 dias** |
| 7 | Edson → cadastro concluído | 1 visível | — | não é medido |

Gasto de R$ 265 no período. Custo por lead R$ 8,81 (mediana dos pares: R$ 32). Custo por cadastro visível: R$ 265.
O topo é barato; o vazamento está do meio para baixo.

## Atritos vistos nas conversas

| Etapa | O que aconteceu | Correção |
|---|---|---|
| 4 | 17 leads nunca responderam e não receberam lembrete | filtro do follow-up `novo` → `mensagem_enviada` (rascunho pronto, falta o OK) |
| 4 | "Depois eu mando, não estou em casa" ficou sem lembrete | mesmo follow-up |
| 5 | Áudio de 2 s virou "Thanks for watching!" no Whisper; a IA pediu para escrever | idioma `pt` na transcrição e descarte de transcrição em inglês ou curta |
| 5 | Foto com kWh ilegível → pediu outra → PDF com senha → pediu senha → sumiu | conta com distribuidora e titular legíveis segue para o Edson; não pedir a conta duas vezes |
| 5 | PDF que era foto do iPhone (sem texto) virou "[arquivo que não é PDF legível]" | mandar PDF sem texto para o modelo de visão |
| 5 | Senha do PDF pedida como "5 primeiros dígitos do CPF" | oferecer antes uma foto nítida da conta (print não serve) |
| 6 | As 2 contas paradas desde 12/12 coincidem com os 3 erros da IA naquele dia (ferramenta de PDF com senha sem autorização no Chatwoot; `passarParaEdson` sem campos obrigatórios). Nenhum erro depois de 12/12 13h06 | conferir que o Edson recebeu a passagem dessas duas |
| 6 | Toda conta legível vai para o Edson; 2 contas (uma acima de R$ 600) esperam desde 12/12 | aviso ao Edson na passagem, repetido em 30 min; combinar prazo de resposta |
| 6 | "Vou conferir e te retorno" seguido de 25 h de silêncio | mesmo aviso; a IA não promete retorno que não controla |
| 7 | Edson explica com 8 áudios e vídeos; o lead ainda pergunta "como funciona o desconto?" | um vídeo curto padrão + uma frase |
| 7 | Não há status de cadastro | etiquetas `conta_recebida`, `link_enviado`, `aguardando_assinatura`, `cadastrado`, `perdido` |

## Plano, por impacto ÷ esforço

| Lote | Mudança | Etapa | Quem decide | Estado |
|---|---|---|---|---|
| Agora | Edson responde as conversas 1755 e 1767 (contas recebidas em 12/12) e resgata 1784, 1793 e 1804 | 5–6 | Edson | pendente |
| 1 | Corrigir o filtro do follow-up | 4 | Arthur | **no ar desde 15/12** |
| 1 | Whisper em `pt` + descarte de alucinação | 5 | Arthur | **no ar desde 15/12** |
| 1 | `passarParaEdson` sem campos obrigatórios além de motivo e resumo | 6 | Arthur | **no ar desde 15/12** |
| 1 | Aviso no WhatsApp do Arthur quando o lead vira `com_edson`, repetido em 30 min sem resposta | 6 | Arthur | **no ar desde 15/12** |
| 1 | Etiquetas de fundo de funil no Chatwoot | 7 | Edson | a fazer |
| 2 | Prompt: não pedir a conta duas vezes; foto antes da senha; PDF sem texto vai para a visão | 5 | Arthur | no ar em 15/12; substituído no mesmo dia por "mandou a conta, entra humano" |
| 2 | Mandou a conta (qualquer foto ou PDF), a IA passa ao Edson na hora | 5–6 | Edson | **no ar desde 15/12** (IA `720c0f6f…`) |
| 2 | Credencial de usuário do Chatwoot nos nós que leem mensagens (follow-up, PDF com senha, 2º aviso) | 4–6 | Arthur | **no ar desde 15/12** |
| 2 | Só PDF ou foto nítida da conta: tela de obrigado da LP e IA recusam print | 5 | Arthur | **no ar desde 15/12** (LP commit `5fc9e40`) |
| 2 | Triagem objetiva (Enel CE, residencial, sem tarifa social, consumo mínimo) e link do licenciado na IA | 6 | Edson | precisa do critério; link do Edson: `?id=29851` |
| 2 | 1ª mensagem com pergunta de um toque ("tá com a conta aí agora ou te lembro mais tarde?"), comparada semana contra semana | 4 | Arthur | **no ar desde 15/12**; comparar com 08–14/12 |
| 3 | Robô de cadastro (branch `energia/followup` do repo da LP) | 7 | Arthur e Edson | standby desde 15/12: robô no Easypanel (`ambient1/robo-cadastro`), fora da IA; o Edson quer humano assim que a conta chega |
| 3 | Evento "cadastrado" para o Meta medir (otimizar só com volume) | 1–2 | Arthur | **no ar desde 15/12** (fluxo `wsigFEBu4q97yKdh`); conversa 1754 marcada; daqui em diante o Edson marca `cadastrado` no Chatwoot |
| 3 | Evento "conta enviada" (`SubmitApplication`) para o Meta medir | 5 | Arthur | **no ar desde 15/12** (fluxo `os89B3oEAaLQ0jED`); etiqueta `conta_enviada` no Chatwoot |

## Como medir

- Semanal: cadastros concluídos, custo por cadastro, % que responde após cada lembrete.
- Por lead: tempo conta → 1ª resposta humana; tempo conta → assinatura; motivo de perda.

## Riscos

- O 5576 usa Evolution (não oficial) e também atende os condomínios: lembrete demais pode bloquear o número.
- LGPD: fatura traz CPF e endereço. O aceite da LP não cobre cadastro feito por terceiro em nome do titular.
- "Até 20%" incide sobre o consumo elegível, não sobre o total da conta. Dizer isso antes da assinatura evita cancelamento.

## Quando otimizar a campanha por um evento do fundo

Decisão do Arthur (15/12/2026): a campanha segue otimizando por Lead. Os eventos `SubmitApplication` (conta enviada) e `CompleteRegistration` (cadastro) só medem por enquanto. Trocar a otimização para um deles só quando a média passar de 5 por dia (cerca de 35 por semana). Em 15/12 eram 13 contas em 6 dias (cerca de 2 por dia) e 1 cadastro.
