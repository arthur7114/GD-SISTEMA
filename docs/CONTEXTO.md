# Contexto do sistema GD

Leia antes de mexer em lead, campanha, IA, follow-up ou fluxo do n8n. Estado de 24/11/2026.
Desenho e decisões em [arquitetura/README.md](arquitetura/README.md); ids de todos os fluxos em [arquitetura/fluxos-n8n.md](arquitetura/fluxos-n8n.md).
Mapa visual e interativo: [arquitetura/mapa-do-sistema.html](arquitetura/mapa-do-sistema.html) (abrir no navegador).

## Em uma tela

```
CAMPANHAS            MOTOR DE ATENDIMENTO          FOLLOW-UPS E AVISOS             SISTEMA GD
Meta Ads ─▶ WhatsApp ─▶ Evolution ─▶ Chatwoot ─▶ IA Edson (n8n)
   │                     │                         │ conversa, dados, pausa
   │                     └─▶ registro de anúncio ──┼──────────────────────────▶ lead + lead_evento
   │                                               │                                   │
   │                                               ├─▶ follow-up das medidas ◀─ Redis  │
   │                                               │                                   ├─▶ orçamento
   │            aviso de orçamento atrasado ◀──────┼────────── fila: /orcamentos-atrasados
   │            follow-ups fechamento e equipe ◀───┼────────── fila: /followups        ├─▶ obra
   │            macro "proposta" ─▶ pós-orçamento ─┘                                   │
   └──────────── gasto do Meta (n8n, todo dia 6h10)   ◀─────────── leads, orçamentos, obras
```

Toda seta que entra no GD vira uma linha em `lead_evento`. O n8n executa; o GD guarda.

## As quatro frentes

### 1. Campanhas

| Peça | Onde | Observação |
|---|---|---|
| Conta do Meta Ads | `439936412696278` | validar por conta e por dia. Incluir campanhas GD da Conta 01 no histórico de novembro |
| Métrica que vale | conversas iniciadas (`messaging_conversation_started_7d`) | "Meta leads" não serve: mistura formulário, Messenger e chat |
| Anúncio de clique para WhatsApp | cai no número 3078 (`gd-zapwoot`), caixa 11 do Chatwoot | |
| Registro do clique | Evolution manda cada mensagem ao fluxo `4Cuk6qdJ8a4Au5IJ`, que chama `POST /api/integracoes/leads/anuncio` | grava `lead.meta_ad_id`, `ctwa_clid` e o evento `ANUNCIO_CLICADO` |
| Página de orçamento (no ar desde 28/12/2026 em `orcamento.grandesignce.com.br`, serviço `ambient1/lp-orcamento`, campanha de cobertas JAN27) | pasta `lp/`, com servidor próprio e fora do build do sistema ([README](../lp/README.md)); o formulário chama `POST /api/integracoes/leads/formulario` | cria ou completa o lead e grava `FORMULARIO_ENVIADO` com medida, cidade, prazo, faixa vista e anúncio. Cada passo da visita vai para `pagina_evento` por `POST /api/integracoes/pagina`. Quem não abre conversa recebe a primeira mensagem pelo fluxo `PnTmChV3D0eAVUOn` |
| Gasto por anúncio e dia | tabela `meta_gasto_dia`, por `POST /api/integracoes/meta/gasto` | fluxo `d6wmOeRHduV37Umu`, todo dia às 6h10, relê 7 dias nas duas contas com a credencial Facebook Graph account |
| Origem de cada conversa | fluxo `uyTCjUs7WuaO4RHX`, a cada 10 min, a partir de `GET /api/integracoes/leads/funil` | etiqueta `site` para quem pediu na página; atributo `gd_canal` na conversa: Página, Anúncio do WhatsApp ou Direto no WhatsApp |
| Relatório mensal | gerado fora do repo, em `_privado/relatorios/` | gasto do Meta × leads × orçamentos × obras do banco |
| Prospecção de condomínios | número 5576 (`gdcomercial`), caixa 12; IA `riQhk18pIAxO4tDv` e disparo `Kpw0d5XWrh8eDZsx` (desligados em 16/11/2026 a pedido do Edson; seguem parados, confirmado em 03/12/2026) | abordagem fria, fora do funil de leads; a empresa se apresenta como GD Multisserviços |

### iGreen — captação pelo site

Em produção desde 05/12/2026: LP em `igreen.edsongirao.com.br`, WhatsApp 5576 (caixa 12) e fluxos `[Igreen]` neste n8n. A documentação mora no repo [arthur7114/igreen](https://github.com/arthur7114/igreen), em `docs/CONTEXTO.md` (como funciona, fluxos, funil e roteiros). Mudou fluxo, IA ou evento do iGreen: atualiza lá. Criativos seguem em `_privado/criativos/2026-12/energia/`.

### 2. Motor de atendimento

| Peça | Onde | Observação |
|---|---|---|
| IA Edson | n8n `OecPlRL3BqSG604K`; prompt no nó "Pré-vendedor GD" | atende a caixa 11; coleta nome, bairro, medidas e foto. Desde 30/11/2026 (versão `ced86f8b…`, volta para `d4c74f58…`) o campo `fotoUrl` das ferramentas de finalizar traz "foto: descrição" ou "vídeo: descrição" (a IA nunca recebe a URL da imagem, só a descrição); é ele que alimenta `DADOS_COLETADOS.tem_foto` e a linha Foto da nota da equipe. Antes disso `tem_foto` saía sempre falso |
| Harness de teste do prompt | n8n `BDezsssSO9vlSD69` | testar mudança de prompt antes de publicar |
| Estado da conversa | Redis `gd_lead_*`, memória em `n8n_chat_histories` | só estado curto; o fato de negócio vai para o GD |
| Lead | `POST` e `PATCH /api/integracoes/leads` | um lead por telefone, venha da IA ou da Evolution |
| Passagem para a equipe | etiqueta `ia_offline` pausa o Edson; nota interna com o resumo | rede de segurança: se a IA falha, a conversa vai para a equipe |
| Horário da IA | das 18h às 8h de segunda a sexta e o fim de semana inteiro (Fortaleza); de 8h às 18h nos dias úteis a conversa abre para a equipe e a IA fica calada, salvo se ela respondeu nessa conversa há menos de 2 h (termina o que começou) ou se é o número de teste | nó "IA no horário?", a pedido do Edson (versão `ad71490d…`, salva em 17/12/2026 e publicada só em 22/12/2026, às 21h20; de 17/12 às 13h39 até lá o fluxo ficou fora do ar e a IA não respondeu ninguém; volta para `8119da46…`); feriado conta como dia útil |
| Lista de serviços na abertura | telhados e caramanchões, placa solar, energia mais barata, carregador e eletroposto, ar-condicionado; vai só na primeira resposta | texto do Arthur, no prompt do nó "Pré-vendedor GD", desde 22/12/2026 (versão `9ad1953a…`, volta para `ad71490d…`) |
| Quando a IA fica calada | cliente só confirma ("ok", 👍) sem responder pergunta: a IA devolve `[SEM_RESPOSTA]` e o nó Code não envia nada; "te mando depois" ganha um único "fico no aguardo" | quem cobra depois é o follow-up das medidas, não a IA (16/11/2026) |
| Eventos que a IA grava | `CONVERSA_ABERTA`, `CLIENTE_RESPONDEU`, `DADOS_COLETADOS`, `IA_PAUSADA` | |

### 3. Follow-ups e avisos

| Fluxo | Id | Quando | Para quem | Fila vem de | Grava |
|---|---|---|---|---|---|
| Follow-up das medidas | `ytJLKEhIvprbHTj5` | 3, 18 e 72 h de silêncio, antes dos dados | cliente | Redis `gd_lead_*` | `LEMBRETE_ENVIADO` motivo `medidas` |
| Follow-ups de fechamento e da equipe | `K878l6lnEK2T1CQv` | fechamento: 2, 5 e 10 dias depois da proposta; equipe: 1 e 3 dias de silêncio depois da pausa | cliente; quando a IA diz `ESPERAR`, o Arthur, pelo 5576 | `GET /api/integracoes/leads/followups` | `LEMBRETE_ENVIADO` ou `FOLLOWUP_PULADO` |
| Pós-orçamento | `pEaf96N9ii0eoIDM` | macro do Chatwoot | cliente | macro | `PROPOSTA_ENVIADA` |
| Aviso de orçamento atrasado | `Skyd6akX2efFdB6l` | desligado em 16/11/2026: virou o 1º bloco do resumo do dia | | `GET /api/integracoes/leads/orcamentos-atrasados` | |
| Primeira mensagem da página | `PnTmChV3D0eAVUOn` | a cada 3 min, das 8h às 20h; 5 min depois do pedido | quem pediu na página e nunca conversou no 3078; os outros vão para a lista da equipe | `GET /api/integracoes/leads/formulario` | `LEMBRETE_ENVIADO` motivo `primeira_mensagem` |
| Funil no kanban | `OSWN89RUbKTa5RRC` | a cada 10 min (minutos 3, 13, 23...); manual = carga dos últimos 120 dias | kanban do Chatwoot | `GET /api/integracoes/leads/funil` | nada; só move o card |
| Aviso de conta esperando o Edson (**pausado em 22/12/2026**, vai ser refeito) | `CbiMBRawe8Imw3LS` (ramo da passagem) | IA passa a conversa iGreen ao Edson; repete em 30 min se ninguém respondeu | Arthur, WhatsApp pelo 5576 | Chatwoot (mensagens da conversa) | nada |
| Alerta de conexão do WhatsApp | `kQtONRPjftBKqOyO` | número desconectado ou parado | Arthur, WhatsApp e e-mail | Evolution | nada |
| Alerta de fluxo com erro | `m8GjtrbICTfYWfLv` | qualquer fluxo ligado a ele falha | Arthur, WhatsApp se houver número conectado, senão e-mail | gatilho de erro do n8n | nada |
| Alerta de saldo do OpenRouter | `2ocOhTuaX7ZfVboQ` | de hora em hora; avisa uma vez ao cruzar US$ 3, US$ 2 e US$ 1 (desde 10/12/2026); abaixo de US$ 1 repete 1 vez por dia até recarregar | Arthur, WhatsApp se houver número conectado, senão e-mail | API de créditos do OpenRouter | nada |

Regras comuns aos follow-ups ao cliente:

- Só de segunda a sexta, das 8h às 19h, e no sábado, das 8h às 12h (Fortaleza); domingo não sai nada. Nunca em hora cheia: os fluxos rodam 5 vezes por hora em minutos quebrados, mandam poucos por rodada e esperam de 30 s a 5 min antes de cada envio. Execução manual no n8n é ensaio: escreve o texto, não manda nem grava.
- A IA lê a conversa antes de mandar e pode responder `PULAR` (encerra o motivo), `ESPERAR` (cliente avisou que responde depois; segura 48 h) ou `GD_DEVE` (a próxima ação é da GD; segura 48 h e entra na lista `gd_deve_resposta`). Nota interna no Chatwoot não serve: ninguém lê.
- **Resumo do dia** (desde 16/11/2026, no mesmo fluxo `K878l6lnEK2T1CQv`): o único aviso de clientes, pro Arthur e (desde 16/11/2026) também pro 3078, onde a equipe vê na caixa 11; às 11h52 e 17h52 seg-sex e 11h52 no sábado, pelo 5576. Três blocos, com nome e telefone e sem link: aguardando orçamento (rota de atrasados, desde 1 h), com proposta e a GD deve resposta (`GD_DEVE` de fechamento) e dúvida antes da medida (`GD_DEVE` de equipe). Grava `AVISO_EQUIPE` dos atrasados. Execução manual = ensaio e não vai pro 3078. O 5576 está na blocklist do Edson (Redis `gd_block_+558594115576` e `gd_block_+5585994115576`), então a IA não responde o resumo nem cria lead.
- **Áudio do cliente transcrito no follow-up** (desde 30/11/2026, versão `8d6cbdc5…`, volta para `3868091e…`): antes de montar o histórico, o fluxo baixa e transcreve (OpenAI, mesma credencial do Edson) até 3 áudios do cliente por conversa entre as últimas 20 mensagens; no histórico vira `[áudio: "…"]`. Falha de download ou transcrição volta a ser `[áudio]`. Motivo: na quinzena 16–29/11, 22 clientes caíram em `GD_DEVE` por "áudio sem resposta" sem a IA saber o que o áudio dizia.
- **Fechamento sem pressão de preço** (desde 17/11/2026, versão `3868091e…`, volta para `cfcdfabf…`): elogio à proposta ("está legal", "gostei") vira `GD_DEVE: aprovou a proposta` e cai no resumo, porque lead quente fica com o vendedor. A etapa 1 não pergunta de novo o que o cliente achou se ele já disse. A IA não oferece mudar preço nem pagamento e não promete ação da equipe (ligar, visitar, retornar); nesses casos responde `GD_DEVE`. Origem: conversa 1051, que recebeu "o que achou?" depois de o cliente dizer que estava legal e, 3 dias depois, oferta de ajustar o pagamento e ligar.
- Texto que não termina em pontuação é tratado como cortado e não sai.
- Conversa resolvida, adiada ou com etiqueta `sem_interesse` ou `nao_contatar` não recebe follow-up.

### 4. Sistema GD

| Módulo | O que guarda | Liga com |
|---|---|---|
| Leads | `lead` (status `NOVO`, `EM_ATENDIMENTO`, `ORCAMENTO`, `GANHO`, `PERDIDO`) e `lead_evento` | Chatwoot pelo `chatwoot_conversation_id`; cliente pelo telefone |
| Orçamentos | `orcamento` com `lead_id` (desde 13/11; os anteriores a 29/10 não têm lead) | proposta pelo fluxo `kfu9NF0Ginghy4v1` → Apps Script |
| Obras | obra, contrato, OS, financeiro | contrato pelo Apps Script; OS é PDF do próprio sistema |
| Retiradas | `obra_fechamento`, `retirada`, `retirada_item`; tela `/retiradas`, só Admin | cada retirada vira uma conta a pagar (categoria Retirada de Lucro, `RET-<id>`). Retirada paga lançada direto em contas a pagar gera aviso e pode ser ligada às obras, sem mexer na conta nem no caixa. O "pode retirar" é o menor entre o lucro liberado e o dinheiro da GD: caixa menos o que as obras em andamento receberam e ainda não gastaram, menos as contas abertas fora delas, de qualquer vencimento (regra de 22/12/2026). A aba "Por mês" compara o lucro das obras concluídas com o que foi retirado; spec em `docs/SPEC-retirada-de-lucro.md` |
| Integrações | rotas em `src/app/api/integracoes/leads/` | todas exigem o token `LEADS_API_TOKEN`, menos o `POST` do formulário e o dos passos da visita (`/api/integracoes/pagina`), que usam o `LP_API_TOKEN` da página e só gravam; o mesmo `LEADS_API_TOKEN` lê `GET /api/Orcamentos/<id>` (Gerar contrato). O resto da API exige login |

Código da retirada de lucro: cálculo em `src/lib/retiradas/calculo.ts`, leitura em `dados.ts`, escrita em `operacoes.ts`, ações em `src/actions/retiradas/`.

Código da linha do tempo: catálogo em `src/services/leads/lead-eventos.ts`, gravação em `lead-eventos-repo.ts`, regra dos follow-ups em `followups.ts`, fila do aviso em `orcamentos-atrasados.ts`, etapa do funil em `funil.ts`.

## Linha do tempo do lead

| Evento | Quem grava | Efeito |
|---|---|---|
| `ANUNCIO_CLICADO` | GD, na rota de anúncio | atribuição da campanha |
| `FORMULARIO_ENVIADO` | GD, na rota do formulário da página | guarda o pedido em `dados`; não muda o status. `dados.qualificado`: cidade de foco e prazo de até 3 meses |
| `CONVERSA_ABERTA` | IA | início do funil |
| `CLIENTE_RESPONDEU` | IA | mede efeito dos lembretes |
| `DADOS_COLETADOS` | IA | lead pronto para orçar; começa o relógio de 12 h |
| `IA_PAUSADA` | IA | equipe assumiu; começa o follow-up da equipe |
| `AVISO_EQUIPE` | resumo do dia (bloco aguardando orçamento) | marca que o Arthur foi avisado |
| `ORCAMENTO_CRIADO` | GD, ao salvar orçamento | para o relógio de 12 h; status vira `ORCAMENTO` |
| `PROPOSTA_ENVIADA` | pós-orçamento | começa o follow-up de fechamento |
| `LEMBRETE_ENVIADO` | follow-ups | `dados.motivo`: `medidas`, `fechamento` ou `equipe` |
| `FOLLOWUP_PULADO` | follow-ups | `dados.decisao`: `pular` ou `esperar` |
| `OBRA_FECHADA` | GD, ao lançar obra | status vira `GANHO` |
| `PERDIDO` | equipe no Comercial | status vira `PERDIDO`; `dados.motivo` = nome do motivo, `dados.detalhe` = texto livre |
| `AVALIACAO_IA` | ainda sem emissor | previsto no desenho |

`chave_externa` torna o envio idempotente: o mesmo evento mandado duas vezes grava uma linha. `ORCAMENTO_CRIADO`, `OBRA_FECHADA` e `FORMULARIO_ENVIADO` só o GD grava.

**Pedido da página e conversa:** o lead do formulário se liga à conversa pelo telefone, até 30 dias depois, ou pelo código "Pedido XXXX" da mensagem pronta, se a pessoa escrever de outro número. Se a conversa já tinha lead, o pedido passa para ele e o lead avulso sai. `GET /api/integracoes/leads/formulario?minutos=5&horas=24` lista quem pediu e não abriu conversa. Regras em `src/services/leads/formulario.ts`.

## Onde ler o funil

Views no schema `dados` do banco do GD, só leitura. Nenhuma guarda dado: tudo sai de `lead_evento`, `pagina_evento` e `meta_gasto_dia`.

| Pergunta | View |
|---|---|
| Onde a pessoa para na página? | `dados.pagina_visita`: uma linha por visita, com cada passo, o anúncio, o aparelho e o lead |
| Em que etapa cada lead está e quando chegou nela? | `dados.funil_lead`: canal (`pagina`, `anuncio_whatsapp` ou a origem), anúncio, etapas, motivo de perda e valor da obra |
| Qual follow-up funciona melhor? | `dados.followup_resumo`: por motivo e etapa, quantos responderam em até 24 h, orçaram e fecharam. `dados.followup` tem um a um, com o texto e a hora |
| Qual criativo funciona melhor? | `dados.criativo`: gasto, visitas, leads, orçados, obras e o custo de cada um, por anúncio |

- Os passos da visita são anônimos: um número sorteado por aba. Ele só se liga à pessoa quando ela faz o pedido (`dados.visita_id` do `FORMULARIO_ENVIADO`). Catálogo em `src/services/leads/pagina.ts`.
- Quem já tinha clicado num anúncio do WhatsApp e depois pede na página conta para o anúncio do pedido, com os orçamentos e obras de depois dele. `lead.meta_ad_id` continua com o primeiro anúncio.
- Orçamento e obra contam para o último follow-up antes deles. Isso mostra o que veio depois, não prova a causa.
- `GET /api/integracoes/leads/funil` também devolve canal, anúncio e código do pedido, para o Chatwoot mostrar na conversa.

## Funil padrão

A etapa sai da linha do tempo; o kanban do Chatwoot só espelha. Regra em `src/services/leads/funil.ts`.

| Etapa (coluna) | Quando o lead está nela |
|---|---|
| Novo lead | primeiro cadastro |
| Em atendimento | início manual ou passagem à equipe |
| Aguardando cliente | equipe aguarda dados ou há lembrete de medidas |
| Aguardando orçamento | dados coletados |
| Orçamento pronto | orçamento criado |
| Proposta enviada | envio registrado |
| Negociação | resposta posterior ao envio |
| Visita técnica | agendamento |
| Aguardando fechamento | intenção de fechar ou contrato |
| Fechado | obra vigente |
| Perdido | perda confirmada |

A coluna extra Visita Edson é manual. O n8n preserva visitas, bloqueios e atendimentos fora da caixa 11. A próxima ação pode ser do cliente, da equipe ou de Edson.

### Comercial · 28/12/2026

Em Orçamentos → Comercial (/comercial), ADMIN, DEV e vendedores ou gerentes ativos com acesso a orçamento acompanham filas e histórico. Sem vínculo, localizar a oportunidade pelo cliente/telefone ou cadastrar com origem confirmada. Na abertura da obra sem vínculo, informar origem. A baixa financeira não muda no Comercial. O histórico distingue contrato enviado, assinatura, status da entrada e obra. Acréscimos não criam venda.

- A captura independente do 3078 no n8n usa GET/POST /api/integracoes/leads/espelho para auditoria diária e recuperação de mensagens recentes. Eventos por chave idempotente, sem disparo. O n8n consulta GET /api/integracoes/leads/followups?conversa=… antes da releitura final.
- Eventos manuais do GD em lead_evento — ATENDIMENTO_INICIADO, AGUARDANDO_CLIENTE, VISITA_AGENDADA, AGUARDANDO_FECHAMENTO, PROXIMA_ACAO, CONTRATO_ENVIADO, CONTRATO_ASSINADO, ORIGEM_CORRIGIDA, PERDIDO com motivo, REATIVADO e RECUPERADO. ENTRADA_RECEBIDA reservado. SUGESTAO_PERDA usa justificativas explícitas da IA em FOLLOWUP_PULADO, sem mudar status.
- A macro de proposta informa mensagem, remetente e data do PDF. O sistema associa ao único orçamento aberto recente. PROPOSTA_PENDENTE vai para conferência manual. Conferir também propostas antigas sem ID. RECUPERADO impede retomada de cobranças históricas.
- Criação e exclusão de obra atualizam orçamento e lead na mesma transação. OBRA_CANCELADA preserva o fato anterior. As views dados.funil_lead e dados.followup conferem a obra existente pelo ID. Histórico reconstruído sem origem comprovada fica NAO_INFORMADA, com o primeiro orçamento como referência quando não há conversa.

## Motivos de perda

Todo lead perdido leva um motivo da tabela `motivo_perda`. O motivo pertence a um grupo: o BANT, gravado em português (`PRECO`, `AUTORIDADE`, `NECESSIDADE`, `MOMENTO`), mais `CONTATO`, `FORA_DO_PERFIL`, `PRODUTO`, `CONCORRENCIA` e `OUTRO`. Vale o primeiro motivo que o cliente der.

| Grupo | Motivos |
|---|---|
| Preço (Budget) | Acima do que esperava · Sem dinheiro agora |
| Autoridade (Authority) | Quem decide não aprovou |
| Necessidade (Need) | Era só orçamento · Desistiu da obra |
| Momento (Timing) | Adiou / sem previsão |
| Contato | Sumiu / sem resposta |
| Fora do perfil | Fora da área de atendimento · Não era cliente (curioso ou spam) |
| Produto | Serviço que a GD não faz |
| Concorrência | Fechou com concorrente |
| Outro | Outro |

"Acima do que esperava" é falta de valor percebido (cabe outra opção ou mostrar o valor); "Sem dinheiro agora" é falta de caixa (cabe parcelar ou voltar depois). Motivo novo entra na tabela, sem migração; grupo novo pede migração.

## Onde cada coisa mora

| Preciso de | Está em |
|---|---|
| Fato de negócio (lead, orçamento, obra, evento) | Postgres do GD, banco `gdprod_clone` |
| Conversa e etiquetas | Chatwoot (`zap.grandesignce.com.br`) |
| Conexão do WhatsApp | Evolution (`wapi.grandesignce.com.br`), instâncias `gd-zapwoot` (3078) e `gdcomercial` (5576) |
| Fluxos | n8n (`n8n.grandesignce.com.br`) |
| Gasto de anúncio | Meta Ads, conta acima |
| Contrato e proposta | Apps Script e Drive da GD |
| Relatórios e dado de cliente | `_privado/`, fora do git |
| Homologação | `dev.grandesignce.com.br`, branch `hml`, banco `gd` |

### Versão da Evolution

Desde 22/12/2026 a Evolution roda uma imagem própria: `ghcr.io/arthur7114/evolution-api:2.3.8-etiquetas.2`, fixada por digest no Easypanel (`ambient1/evolution-api`). O código é o fork [arthur7114/evolution-api](https://github.com/arthur7114/evolution-api/tree/etiquetas-2.3.8), branch `etiquetas-2.3.8` (Arthur).

- **Motivo:** da 2.3.3 em diante, a versão oficial lê errado a chave de sincronização do WhatsApp. Etiqueta posta pela API não chega ao celular, e a do celular não chega à API.
- **Etiqueta pelo LID:** o celular guarda a etiqueta pelo código interno da conversa (LID), e a versão oficial manda pelo telefone. A nossa manda pelo LID e devolve o código em `chatJid`.
- **Não use `latest`:** hoje ela é a 2.4, que pede licença para funcionar e mantém o erro.
- **Trocar a imagem:** pare o serviço antes de implantar. Ele sobe o novo antes de derrubar o antigo, e dois containers disputam a mesma sessão.
- **Voltar:** `2.3.8-etiquetas.1` (sem o LID) ou `evoapicloud/evolution-api:v2.3.7`. O banco é o mesmo em todas.
- **Quando largar o fork:** quando uma versão oficial trouxer a correção da chave (PR 2685 da Evolution) e a etiqueta pelo LID, sem exigir licença.

## Credenciais do n8n

Use sempre a credencial; nunca escreva chave dentro de um nó.

| Credencial | Serve para |
|---|---|
| Header Auth account 2 | rotas de integração do GD |
| ChatWoot account | API do Chatwoot (ler conversa, mandar mensagem) |
| Evolution account | API da Evolution (status, envio) |
| Resend API | e-mail de alerta |
| OpenRouter account | modelos da IA e dos follow-ups |
| Redis account 2, n8n_postgress | estado da IA e do follow-up das medidas |

Fluxos antigos ainda têm chave escrita em nós HTTP (IA, pós-orçamento, gerar proposta): é dívida conhecida, não modelo a copiar.

## Modelos de IA

Desde 10/12/2026, todos os fluxos ativos usam modelos pelo OpenRouter, escolhidos num teste com 9 conversas e 8 imagens (Arthur).

| Uso | Modelo | Fluxos |
|---|---|---|
| Conversa e texto | `anthropic/claude-haiku-5.5`, limite 4.096 tokens | IA Edson: pré-atendimento, IA da LP iGreen, follow-ups de fechamento, follow-up das medidas, gerar contrato, formulário de nova obra |
| Leitura de imagem | `openai/gpt-5.6-luna`, limite 2.000 tokens, num Basic LLM Chain com a imagem binária | IA Edson: pré-atendimento, IA da LP iGreen |
| Transcrição de áudio | Whisper da OpenAI (credencial OpenAI) | os que recebem áudio |

- O Haiku raciocina antes de responder e esse raciocínio conta no limite. Com 1.024 tokens a resposta saiu vazia e o agente falhou: não baixe o limite.
- O nó "Analyze image" da OpenAI no n8n só aceita GPT-4o; a família GPT-5 dá "Bad request". Por isso a leitura de imagem vai por OpenRouter.
- O GPT-4o, usado antes na leitura, inventou unidade, consumo e valor numa conta fotografada de longe.

## Operação

- **Deploy:** merge na `main` dispara o Easypanel, menos quando só muda `lp/`, documento ou skill. Um merge por vez: deploy novo durante um build derruba os dois. Montagem e tempos em [deploy-gd.md](deploy-gd.md).
- **Migração:** o deploy não migra. Rodar `prisma migrate deploy` pelo túnel (`docs/operacao/acesso-banco-gd-via-ssh.md`), com backup antes.
- **n8n:** `update_workflow` salva rascunho; só `publish` põe no ar. Publicar pede ok do Arthur. Antes de publicar, conferir que o rascunho não tem edição de outra pessoa. Fluxo novo vai para a subpasta da sua frente em Grand Design, com nome `[GD] …`, descrição e alerta de erro ligado ([pastas](arquitetura/fluxos-n8n.md#pastas)).
- **Testes do GD:** `npm test`; integração em banco temporário criado no servidor e apagado no fim.

## Regras

1. Todo fato de negócio vira evento no GD, gravado por quem fez a coisa, na hora.
2. O n8n não guarda estado de negócio; fila sai de consulta ao GD.
3. Mensagem ao cliente nunca sai sem a IA ou a pessoa ter lido a conversa.
4. Segredo só em credencial. Nada de senha, token ou endereço de gatilho em arquivo versionado.
5. Mudança em produção (migração, publicar fluxo, escrita no banco) pede ok explícito.
6. Mudou número, IA, fluxo do n8n, rota, tabela, evento ou quem usa o quê: atualize este arquivo e o [mapa do sistema](arquitetura/mapa-do-sistema.html) na mesma entrega.

## Entrega de 28/12/2026

- **3078** — O gerador de revisão em `scripts/n8n/atendimento-3078.mjs` consulta as versões ativas pela API e prepara alterações em memória. Etiqueta lead no Chatwoot preservando as outras. Pausa por atendimento humano com trava no Redis, novas tentativas de leitura de etiquetas, conferência antes dos anexos e após digitação. Abertura por serviço, áudios e imagem, pedido de foto, medidas, cidade/bairro e NF. Dois follow-ups recebem instrução de emoji.
- **Horário em Fortaleza** — Antes das 7h e a partir das 18h em dias úteis. Sábado antes das 7h e a partir do meio-dia, domingo integral. Somente feriados nacionais o dia inteiro, incluindo Sexta-feira da Paixão conforme o calendário federal. Sem pontos facultativos ou feriados locais. Mantidas exceções de teste e continuidade de duas horas. Validar credencial do bot da caixa 11 e envio em homologação antes de publicar. O JSON sanitizado é só para revisão.
- **Avisos ao Édson** — `scripts/n8n/avisos-edson.mjs` prepara telefone original e link da conversa em resumos e urgências para o 8877. Preserva grupos por frente, limite diário e janela de 90 minutos. Sem disparo.
- **Calendário** — Em Configurações → Acessos → Por usuário, calendario_editar é uma exceção ALLOW de user_module_access. Exige acesso ao módulo Calendário. ADMIN e GERENTE com acesso mantêm edição. O servidor revalida em cada alteração e a interface reflete o acesso no próximo login. GET /api/obras/[id]/segmentos inclui tipo, status e obraStatus para carregar a agenda sem buscar o financeiro.
- **Orçamento e Home** — A comparação considera todas as peças de madeira, sem frete, em orçamentos novos. A Home administrativa conta obras por abertura desde o cadastro completo em julho de 2026. Acréscimos não geram novas obras. O recorde é o menor tempo em meses de calendário para cada grupo de 100.

### Revisão do 3078 após o primeiro turno de 28/12

- A triagem do webhook ignora grupos e atualizações de entrega para fins de cadastro. Fornecedores e parceiros identificados por etiquetas, sinais de logística ou conversa de locação confirmada (#2040) ficam com a equipe. O endpoint de leads também filtra grupos e mensagens operacionais. Para outros parceiros use a etiqueta fornecedor, parceiro, interno ou operacional.
- Falha pública de saída gera nota privada por mensagem (Redis por 24 h). Conferir a entrega e usar o reenvio manual do Chatwoot somente se necessário. Erros de cadastro e evento geram nota privada com a execução. Nenhum reenvio automático.
- Lembretes e follow-ups releem a conversa depois da pausa e evitam insistir após recusa, adiamento, falta de dinheiro ou atendimento paralelo. O resumo revalida as pendências da equipe e de fechamento no Chatwoot, separando falhas de leitura. Orçamentos vêm do GD.
- A página de orçamento pede o nome de preferência, inclusive composto. Na mensagem de pedido ele tem prioridade sobre o perfil. Não substitui dados legais. Gerador em scripts/n8n/revisao-3078.mjs.

- Avisos para Édson e Arthur no 5576. As seções GD exibem telefone sem link do Chatwoot em urgências, resumos e orçamentos pendentes. A iGreen mantém o link.

### Comercial · Conversão e custos

Em /comercial/conversao, ADMIN, DEV e GERENTE ativos com acesso a Orçamentos comparam os leads pela data de entrada em Fortaleza e acompanham os resultados acumulados até hoje. A lista de obras usa a data de abertura e pode incluir contatos anteriores. O anúncio segue dados.funil_lead. Preservar a categoria de cliente antigo se o clique de entrada tiver comprovação. Priorizar o vendedor registrado no fechamento ou no orçamento mais recente. Para históricos sem registro explícito, usar o autor do primeiro orçamento ou o atendente identificado. Contas compartilhadas não permitem identificar pessoas individualmente.

Os custos dividem o gasto total do intervalo pelos orçamentos não excluídos (incluindo versões) e obras existentes dos leads com ID e gasto correspondente. A taxa de venda conta leads únicos. Sem linha de gasto em algum dia, ocultar custos unitários. O fluxo de gastos atualiza meta_gasto_dia por dia e anúncio. Preservar métricas não incluídas na carga. Não versionar gastos nem dados individuais.


### Fase 3 · 28/12/2026

- O n8n consulta a conta principal e as campanhas com prefixo GD | da Conta 01, relê os sete dias completos anteriores e atualiza os registros por dia e anúncio. Falhas de leitura, duplicidade ou paginação incompleta bloqueiam a gravação e acionam o fluxo de erros. O GD mantém o último corte disponível.
- Registrar vendedor ativo (VENDEDOR, GERENTE ou ADMIN) e origem ao iniciar atendimento manual, criar ou vincular orçamento, confirmar novo envio manual e abrir obra. Preservar a origem anterior e os anúncios rastreados. A entrada automática não exige vendedor. O evento guarda vendedor_id, vendedor, origem e usuario_id do operador. O orçamento e o vínculo são gravados na mesma transação. O registro histórico de envio conserva a autoria original.
- Em /comercial/conversao o faturamento contratado soma obras.valor_obra de obras existentes com orçamento não excluído. Não representa o caixa. ROAS por anúncio divide o faturamento atribuído ao anúncio pelo gasto dos dias de entrada dos leads no intervalo selecionado. O total considera todo o investimento do intervalo e as vendas dos leads com anúncio correspondente. Sem gasto positivo ou faltando dia, o retorno fica indisponível.


### Auditoria da LP e atendimento de 28/12/2026

- O Edson na caixa 11 entende a faixa da simulação e o código como dados do formulário. Reaproveita cidade e medidas, respeita intervenção, pausa e histórico real. O fluxo do kanban é o único responsável por mover cartões depois da coleta.
- GET /api/integracoes/leads/formulario mantém a fila padrão. Com reativacoes=1, inclui pedidos recentes com conversa anterior para revisão humana. A reserva no Redis expira em oito minutos. O marcador de início protege contra repetição de áudio e o de conclusão vem depois da entrega ao fluxo ou à equipe.
- O resumo separa pedidos da página e só libera a limpeza com os dois recibos. A exclusão usa IDs específicos. Só orçamentos exibidos geram AVISO_EQUIPE. Pendência sem leitura fica para nova conferência. Leituras das caixas no n8n são escalonadas e repetem em caso de erro.
- GET /api/integracoes/leads/formulario?conversoes=1 exige o token de leitura do GD. Retorna apenas eventos com cookie do pixel válido nas últimas 24 horas. O fluxo de conversões do servidor (`cS0ESFGwh0PWcPrz`) usa Lead com o event_id do navegador, sem nome nem telefone. Só considera os pedidos desde sua implantação e confirma o lote após o recibo da Meta. O criativo informado sem ID numérico não prova atribuição paga.
- Versões publicadas e anteriores, em 28/12. Edson 9ce04bb3 (antes c8f48e0e), LP eba6b3e8 (d419522f), resumo 4bcbbc9e (9515384e), captura be0e14f5 (cbe41a73), avisos e80df824 (53b0bc46). O Chatwoot aguarda até 20 segundos pelo retorno de webhooks, antes 5. O indicador de erro isolado não autoriza reenvio.

### Revisão noturna do 3078 em 28/12
- Negociação explícita e retorno de visita vão para a equipe. A faixa e o pedido da página seguem a regra da LP. Ao adiar, o cliente não recebe outra lista de medidas. Uma nova entrada interrompe o restante do lote antigo.
- A nota privada inclui NF. O evento DADOS_COLETADOS registra nota_fiscal como verdadeiro, falso ou nulo. Após a passagem, o Redis guarda por dez minutos um recibo por conversa e execução de origem. Se o agente falhar, consulta o recibo antes de devolver para a equipe. O recibo impede reabrir o lembrete. Não comprova leitura pelo cliente.
- A API de eventos usa a chave única para abertura e resposta da IA sem bloquear o lead. São eventos sem avanço de status. O n8n pode repetir uma vez o registro com chave de abertura/resposta ou coleta. Saídas para o WhatsApp não são repetidas automaticamente. Conferir falhas antes de reenviar.
