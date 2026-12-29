# Fluxos do n8n

Inventário de 13/11/2026. Coluna "Alvo" diz o que muda no desenho de [README.md](README.md).
Visão de conjunto em [../CONTEXTO.md](../CONTEXTO.md).

Fluxos `[Igreen]`: detalhe e regras no repo [arthur7114/igreen](https://github.com/arthur7114/igreen), em `docs/CONTEXTO.md`.

Fluxos marcados com ⚠ avisam erro pelo `[GD] Alerta de fluxo com erro` (`m8GjtrbICTfYWfLv`). Todos os fluxos ativos têm, menos os da pasta Legado e os dois ainda fora do padrão (Gerar OS e Reinicia instâncias). Fluxo novo: ligar em Configurações → Fluxo de erro.

## Pastas

Tudo da GD fica na pasta **Grand Design**, numa subpasta por frente. Nome sempre começa com `[GD]`; todo fluxo tem descrição.

| Subpasta | Guarda |
|---|---|
| Atendimento | IA Edson, registro de anúncios, harness |
| Proposta e contrato | gerar proposta, pós-orçamento, gerar contrato, ordem de serviço |
| Follow-ups | medidas, fechamento e equipe, aviso de orçamento atrasado |
| Alertas e manutenção | conexão do WhatsApp, fluxo com erro, saldo do OpenRouter, reinício da Evolution |
| Prospecção | IA e disparo dos condomínios |
| Relatórios | leituras `[TMP]` do relatório de campanha, só execução manual |
| Legado | fluxos que só ficam para consulta; desligados |

Fluxo criado fora do conector do n8n nasce sem "Available in MCP". Ligar em Configurações para o Claude conseguir mover, renomear e arquivar.

## No ar

| Fluxo | Id | Pasta | Gatilho | Faz | Guarda estado em | Alvo |
|---|---|---|---|---|---|---|
| [GD] IA Edson: pré-atendimento ⚠ | `OecPlRL3BqSG604K` | Atendimento | webhook do Chatwoot; a IA só responde das 18h às 8h nos dias úteis e no fim de semana inteiro (no ar desde 22/12/2026) | IA de atendimento; cria e atualiza o lead; nota, áudio, kanban; pausa com `ia_offline` | Redis `gd_lead_*`, `n8n_chat_histories`, GD | emite `CONVERSA_ABERTA`, `DADOS_COLETADOS`, `IA_PAUSADA`, `CLIENTE_RESPONDEU` |
| [GD] LP confirma leads na Meta | `cS0ESFGwh0PWcPrz` | Atendimento | 5 min | Pedido confirmado com sinal de navegador | Lead com o mesmo event_id do pixel | Conferir recibo |
| [GD] Gasto do Meta por anúncio | `d6wmOeRHduV37Umu` | Relatórios | 6h10 de Fortaleza | 7 dias fechados das duas contas GD, com filtro de campanha na Conta 01 | GD (`meta_gasto_dia`) | lotes de até 500, com repetição e alerta de falha |
| [GD] Registro de anúncios (Evolution) ⚠ | `4Cuk6qdJ8a4Au5IJ` | Atendimento | webhook da Evolution | grava id do anúncio e clique no lead | GD (`lead.meta_ad_id`), tabela `gd_anuncios_evolution` | emite `ANUNCIO_CLICADO`; aposentar a tabela do n8n |
| [GD] Gerar proposta ⚠ | `kfu9NF0Ginghy4v1` | Proposta e contrato | webhook do GD | monta a proposta | Drive | sem mudança |
| [GD] Pós-orçamento: envio da proposta ⚠ | `pEaf96N9ii0eoIDM` | Proposta e contrato | macro do Chatwoot | manda a sequência da proposta pela Evolution; cada envio tenta até 5 vezes, com 5 s de intervalo (desde 22/12/2026) | nenhum | emite `PROPOSTA_ENVIADA` |
| [GD] Pós-orçamento: áudios da proposta ⚠ | `MdsPjZYWn0GZ8Sh4` | Proposta e contrato | macro do Chatwoot | áudios depois da proposta | nenhum | juntar ao envio da proposta |
| [GD] Gerar contrato ⚠ | `qR381fD84LDmyC9EPZbl3` | Proposta e contrato | webhook do GD | lê o orçamento em `GET /api/Orcamentos/<id>` (com a credencial Header Auth account 2) e gera o contrato via Apps Script | Drive | sem mudança |
| Gerar OS (Apps Script) | `UUl6nKpTirB8giHSxY-VK` | raiz, falta mover | webhook | ordem de serviço | Drive | renomear `[GD]`, ligar alerta de erro |
| [GD] Follow-up das medidas ⚠ | `ytJLKEhIvprbHTj5` | Follow-ups | 5 vezes por hora em minutos quebrados (:04, :17, :29, :42, :54), até 2 por rodada, pausa aleatória de 30 s a 5 min; seg-sex 8h-19h, sábado 8h-12h | até 3 lembretes por IA (3, 18 e 72 h) para quem parou antes de mandar medida e foto | Redis, tabela `gd_followup` | fila vem do GD; emite `LEMBRETE_ENVIADO`; nós do Chatwoot com chave escrita viram credencial |
| [GD] Follow-ups de fechamento e da equipe ⚠ | `K878l6lnEK2T1CQv` | Follow-ups | 5 vezes por hora em minutos quebrados (:09, :21, :34, :46, :58), até 3 por rodada, pausa aleatória de 30 s a 5 min; seg-sex 8h-19h, sábado 8h-12h | fechamento 2, 5 e 10 dias depois da proposta; equipe 1 e 3 dias depois da pausa; IA escreve, pula ou espera | GD (`/followups`) | emite `LEMBRETE_ENVIADO` e `FOLLOWUP_PULADO` |
| [GD] Aviso de orçamento atrasado ⚠ | `Skyd6akX2efFdB6l` | Follow-ups | a cada 30 min, 8h às 20h | avisa o Arthur de quem passou os dados há 12 h sem orçamento | GD | emite `AVISO_EQUIPE` |
| [GD] Alerta de conexão do WhatsApp ⚠ | `kQtONRPjftBKqOyO` | Alertas e manutenção | a cada 5 min | avisa quando um número cai ou volta | nenhum | sem mudança |
| [GD] Alerta de fluxo com erro | `m8GjtrbICTfYWfLv` | Alertas e manutenção | erro em fluxo ligado | avisa o Arthur no WhatsApp se houver número conectado, senão por e-mail; mesmo erro só a cada 2 h | n8n (dados estáticos) | sem mudança |
| [GD] Alerta de saldo do OpenRouter ⚠ | `2ocOhTuaX7ZfVboQ` | Alertas e manutenção | de hora em hora | avisa o Arthur quando o saldo das IAs fica em US$ 1,00 ou menos | nenhum | repete 1 vez por dia até recarregar |
| Reinicia instâncias do EvoAPI | `HRlP8QHCpKu2Pjax` | raiz, falta mover | agendado | reinicia instâncias da Evolution | nenhum | rever se ainda é preciso |
| [Igreen] LP: recebe lead | `s9mczMhPBJmjC50X` | a conferir no n8n | webhook `igreen-lp-lead` | autentica a requisição, grava em `igreen_leads_lp` e manda a 1ª mensagem pelo 5576 | tabela `igreen_leads_lp` | cliente da LP, fora do funil de leads do GD |
| [Igreen] IA da LP (5576) | `CbiMBRawe8Imw3LS` | a conferir no n8n | eventos do bot da caixa 12, pela rota `/api/chatwoot` da LP (assinatura validada) | IA na voz do Edson; abre PDF com senha (webhook `tool-igreen-pdf-senha`); para quando o Edson responde pelo celular | tabela de leads da LP, `ia_offline` no Chatwoot | religada em 10/12/2026 |
| iGreen LP: follow-up | `NEyOK0pk0amBxVs2` | a conferir no n8n | a cada 30 min, em horário comercial | até 2 lembretes sem IA (2 h e 20 h de silêncio), no máximo 5 por rodada; larga a conversa após 72 h | tabela de leads da LP | ligado desde 10/12/2026 |
| [Igreen] Áudios do Edson | `qpImtTR3RSks0mQ7` | ligado desde 16/12/2026 | webhook `igreen-audio` (com chave) | manda texto opcional + áudio do Edson como bot na conversa do Chatwoot (abertura do lead por período e resposta sobre taxa) | criado em 16/12/2026 |
| [Igreen] Conta enviada → Meta | `os89B3oEAaLQ0jED` | ligado desde 15/12/2026 | a cada 15 min | lead da LP mandou PDF ou imagem na caixa 12 → `SubmitApplication` na Conversions API do pixel `40921141440834987` → etiqueta `conta_enviada`; só medição | criado em 15/12/2026 |
| [Igreen] Cadastro concluído → Meta | `wsigFEBu4q97yKdh` | ligado desde 15/12/2026 (credencial "Meta CAPI iGreen") | a cada 15 min | conversa da caixa 12 com etiqueta `cadastrado` → `CompleteRegistration` na Conversions API do pixel `40921141440834987` → lead `cadastrado` na tabela | criado em 15/12/2026 |
| [GD] Prospecção condomínios: IA ⚠ | `riQhk18pIAxO4tDv` | Prospecção | webhook do Chatwoot (caixa 12) | IA da prospecção | Redis, `n8n_chat_histories` | fora do funil de leads por enquanto |
| [GD] Prospecção condomínios: disparo ⚠ | `Kpw0d5XWrh8eDZsx` | Prospecção | a cada hora, seg-sex | 1 condomínio por hora | tabela `prospeccao_condominios` | fora do funil de leads por enquanto |
| [GD] Formulário de nova obra | `sBjNpTeTo4nqfrsQ` | Grand Design, falta ir para Legado | formulário | dados da obra para o contrato | Drive | legado (Arthur, 13/11); desligar |
| [GD] Botão power BI | `ReI1hTLrQ6wkpd6p` | Grand Design, falta ir para Legado | webhook | botão antigo | nenhum | legado (Arthur, 13/11); desligar |

## Fora do ar

| Fluxo | Id | Situação |
|---|---|---|
| logs | `nlPyOX4G5PIGF7NJ` | desativado em 22/12/2026: falhava em toda execução e a tabela "Logs" nunca guardou dado. O app ainda chama o webhook (`NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO`) e ignora o erro |
| [GD] Harness de teste do Edson | `BDezsssSO9vlSD69` | ferramenta de teste do prompt, na pasta Atendimento; manter |
| [TMP] Relatório: conversas, Meta, anúncios | `kfCdjrVCMLv4YSpu`, `3pKmTtsqxFH00Fu1`, `w3dPLaJ3YuthXcX3` | pasta Relatórios; leitura para o relatório de campanha; somem quando o schema `dados` existir |
| [Igreen] Pré-atendimento whatsapp | `PO8iO6Pj4OT9WeHa` | outro cliente, na pasta Igreen; tirar deste n8n |
| My workflow 8, 9, 10, 10 copy | `SxFLgjyRgnwWqHMRNq_FI`, `ZRaVwRAfMb7i7syTS0MPz`, `GwthlPm6AcINTaE6`, `FBaSSP73mZGgPCbC` | rascunhos; arquivar |
| [GD] Whisper | `RZ5BLr6wPXzTM88B` | arquivado em 13/11 |

## Fluxos novos do desenho

| Fluxo | Gatilho | Faz |
|---|---|---|
| Enviar ao cliente (subfluxo) | chamado pelos outros | envia pelo Chatwoot e grava o evento |
| Avaliação diária da IA | 1 vez por dia | nota as conversas encerradas e grava `AVALIACAO_IA` |
| Origem e etapa na conversa `uyTCjUs7WuaO4RHX` (ligado em 28/12/2026) | a cada 10 min | lê `/leads/funil` e grava canal, anúncio, código do pedido e etapa nos atributos da conversa do Chatwoot (só caixa 11). Quem pediu na página ganha a etiqueta `site`, sem mexer nas outras |
| Primeira mensagem da página `PnTmChV3D0eAVUOn` (ligado em 28/12/2026) | a cada 3 min, 8h às 20h | chama quem pediu na página há mais de 5 min e nunca conversou no 3078: áudio do Edson, ficha e confirmação das medidas. Se o áudio falhar, sai um cumprimento em texto. Quem já tem conversa vai para `gd_deve_resposta`. Põe a pessoa na fila do follow-up das medidas e grava `LEMBRETE_ENVIADO` com motivo `primeira_mensagem` |

### Comercial · 28/12/2026

- U63dyF7fDnNu9u0O — captura independente do 3078. Lê caixa 11 e usa POST /api/integracoes/leads/espelho a cada três minutos. O GET audita vínculos e orçamentos às 7h17. Sem envio.
- OSWN89RUbKTa5RRC — onze etapas do GD, mais Visita Edson manual. Preserva visitas e separa orçamento pronto de envio.
- pEaf96N9ii0eoIDM — o PDF recente da equipe identifica o envio. A macro sozinha gera pendência para revisão.
- ytJLKEhIvprbHTj5 e K878l6lnEK2T1CQv — após esperar, consultam a permissão comercial em /api/integracoes/leads/followups?conversa=… e releem as mensagens. Sem autorização positiva, não enviam.
