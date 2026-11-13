# Fluxos do n8n

Inventário de 13/11/2026. Coluna "Alvo" diz o que muda no desenho de [README.md](README.md).
Visão de conjunto em [../CONTEXTO.md](../CONTEXTO.md).

Fluxos marcados com ⚠ avisam erro pelo `[GD] Alerta de fluxo com erro` (`m8GjtrbICTfYWfLv`). Todos os fluxos ativos têm, menos os legados (formulário de nova obra e botão do Power BI). Fluxo novo: ligar em Configurações → Fluxo de erro.

## No ar

| Fluxo | Id | Gatilho | Faz | Guarda estado em | Alvo |
|---|---|---|---|---|---|
| [GD] Pré-atendimento whatsapp (IA Edson) ⚠ | `OecPlRL3BqSG604K` | webhook do Chatwoot | IA de atendimento; cria e atualiza o lead; nota, áudio, kanban; pausa com `ia_offline` | Redis `gd_lead_*`, `n8n_chat_histories`, GD | emite `CONVERSA_ABERTA`, `DADOS_COLETADOS`, `IA_PAUSADA`, `CLIENTE_RESPONDEU` |
| [GD] Registro de anúncios (Evolution) ⚠ | `4Cuk6qdJ8a4Au5IJ` | webhook da Evolution | grava id do anúncio e clique no lead | GD (`lead.meta_ad_id`), tabela `gd_anuncios_evolution` | emite `ANUNCIO_CLICADO`; aposentar a tabela do n8n |
| [GD] Follow-up das medidas ⚠ | `ytJLKEhIvprbHTj5` | a cada 30 min, seg-sex 8h-19h, sábado 8h-12h | até 3 lembretes por IA (3, 18 e 72 h) para quem parou antes de mandar medida e foto | Redis, tabela `gd_followup` | fila vem do GD; emite `LEMBRETE_ENVIADO`; nós do Chatwoot com chave escrita viram credencial |
| [GD] Pós orçamento ordenado ⚠ | `pEaf96N9ii0eoIDM` | macro do Chatwoot | manda a sequência da proposta pela Evolution | nenhum | emite `PROPOSTA_ENVIADA` |
| Macro: áudios proposta enviada | `MdsPjZYWn0GZ8Sh4` | macro do Chatwoot | áudios depois da proposta | nenhum | juntar ao pós-orçamento |
| [GD] Gerar proposta ⚠ | `kfu9NF0Ginghy4v1` | webhook do GD | monta a proposta | Drive | sem mudança |
| [GD] webhook gerar contrato ⚠ | `qR381fD84LDmyC9EPZbl3` | webhook do GD | contrato via Apps Script | Drive | sem mudança |
| [GD] Aviso de orçamento atrasado ⚠ | `Skyd6akX2efFdB6l` | a cada 30 min, 8h às 20h | avisa o Arthur de quem passou os dados há 12 h sem orçamento | GD | emite `AVISO_EQUIPE` |
| [GD] Follow-ups de fechamento e da equipe ⚠ | `K878l6lnEK2T1CQv` | a cada 30 min, seg-sex 8h-19h, sábado 8h-12h | fechamento 2, 5 e 10 dias depois da proposta; equipe 1 e 3 dias depois da pausa; IA escreve, pula ou espera | GD (`/followups`) | emite `LEMBRETE_ENVIADO` e `FOLLOWUP_PULADO` |
| [GD] Alerta de fluxo com erro | `m8GjtrbICTfYWfLv` | erro em fluxo ligado | avisa o Arthur no WhatsApp se houver número conectado, senão por e-mail; mesmo erro só a cada 2 h | n8n (dados estáticos) | sem mudança |
| [GD] Alerta de saldo do OpenRouter ⚠ | `2ocOhTuaX7ZfVboQ` | de hora em hora | avisa o Arthur quando o saldo das IAs fica em US$ 0,50 ou menos | nenhum | repete 1 vez por dia até recarregar |
| [GD] Formulário de nova obra | `sBjNpTeTo4nqfrsQ` | formulário | dados da obra para o contrato | Drive | legado (Arthur, 13/11); sem alerta de erro |
| Gerar OS (Apps Script) | `UUl6nKpTirB8giHSxY-VK` | webhook | ordem de serviço | Drive | sem mudança |
| [GD] Alerta de conexão do WhatsApp ⚠ | `kQtONRPjftBKqOyO` | a cada 5 min | avisa quando um número cai ou volta | nenhum | sem mudança |
| Reinicia instâncias do EvoAPI | `HRlP8QHCpKu2Pjax` | agendado | reinicia instâncias da Evolution | nenhum | rever se ainda é preciso |
| [GD] Prospecção condomínios: IA ⚠ | `riQhk18pIAxO4tDv` | webhook do Chatwoot (caixa 12) | IA da prospecção | Redis, `n8n_chat_histories` | fora do funil de leads por enquanto |
| [GD] Prospecção condomínios: disparo ⚠ | `Kpw0d5XWrh8eDZsx` | a cada hora, seg-sex | 1 condomínio por hora | tabela `prospeccao_condominios` | fora do funil de leads por enquanto |
| logs | `nlPyOX4G5PIGF7NJ` | webhook | registro antigo | n8n | conferir uso; candidato a arquivar |
| [GD] Botão power BI | `ReI1hTLrQ6wkpd6p` | webhook | botão antigo | nenhum | legado (Arthur, 13/11); candidato a arquivar |

## Fora do ar

| Fluxo | Id | Situação |
|---|---|---|
| [GD] Harness de teste do Edson | `BDezsssSO9vlSD69` | ferramenta de teste do prompt; manter |
| [GD] Whisper | `RZ5BLr6wPXzTM88B` | desligado; arquivar |
| [Igreen] Pré-atendimento whatsapp | `PO8iO6Pj4OT9WeHa` | outro cliente; tirar deste n8n |
| My workflow 8, 9, 10, 10 copy | `SxFLgjyRgnwWqHMRNq_FI`, `ZRaVwRAfMb7i7syTS0MPz`, `GwthlPm6AcINTaE6`, `FBaSSP73mZGgPCbC` | rascunhos; arquivar |
| [TMP] Relatório: conversas, Meta, anúncios | `kfCdjrVCMLv4YSpu`, `3pKmTtsqxFH00Fu1`, `w3dPLaJ3YuthXcX3` | leitura para o relatório de campanha; somem quando o schema `dados` existir |

## Fluxos novos do desenho

| Fluxo | Gatilho | Faz |
|---|---|---|
| Enviar ao cliente (subfluxo) | chamado pelos outros | envia pelo Chatwoot e grava o evento |
| Avaliação diária da IA | 1 vez por dia | nota as conversas encerradas e grava `AVALIACAO_IA` |
| Gasto Meta diário | 1 vez por dia | carrega gasto por anúncio em `meta_gasto_dia` |
