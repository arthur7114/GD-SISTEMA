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
   └──────────── gasto do Meta (manual, no relatório) ◀─────────── leads, orçamentos, obras
```

Toda seta que entra no GD vira uma linha em `lead_evento`. O n8n executa; o GD guarda.

## As quatro frentes

### 1. Campanhas

| Peça | Onde | Observação |
|---|---|---|
| Conta do Meta Ads | `439936412696278` | gasto se lê no nível da conta |
| Métrica que vale | conversas iniciadas (`messaging_conversation_started_7d`) | "Meta leads" não serve: mistura formulário, Messenger e chat |
| Anúncio de clique para WhatsApp | cai no número 3078 (`gd-zapwoot`), caixa 11 do Chatwoot | |
| Registro do clique | Evolution manda cada mensagem ao fluxo `4Cuk6qdJ8a4Au5IJ`, que chama `POST /api/integracoes/leads/anuncio` | grava `lead.meta_ad_id`, `ctwa_clid` e o evento `ANUNCIO_CLICADO` |
| Relatório mensal | gerado fora do repo, em `_privado/relatorios/` | gasto do Meta × leads × orçamentos × obras do banco |
| Prospecção de condomínios | número 5576 (`gdcomercial`), caixa 12; IA `riQhk18pIAxO4tDv` e disparo `Kpw0d5XWrh8eDZsx` (desligados em 16/11/2026 a pedido do Edson; seguem parados, confirmado em 03/12/2026) | abordagem fria, fora do funil de leads; a empresa se apresenta como GD Multisserviços |

### iGreen — captação pelo site

Em produção desde 05/12/2026. A LP em `igreen.edsongirao.com.br` envia o formulário ao n8n pelo webhook `igreen-lp-lead`. O fluxo `s9mczMhPBJmjC50X` autentica a requisição, grava em `igreen_leads_lp` e envia a primeira mensagem pelo 5576. O bot da caixa 12 envia os eventos assinados à rota `/api/chatwoot` da LP. A rota valida a assinatura do Chatwoot e encaminha para a IA `CbiMBRawe8Imw3LS` com autenticação por cabeçalho. O atendimento consulta a tabela de leads da LP. As ferramentas de atribuição e encerramento também exigem autenticação. A abertura e as respostas do 5576 usam a primeira pessoa, na voz do Edson. Se alguém perguntar, o atendimento informa que é automatizado e pode chamar o Edson para assumir. A IA usa uma base de consulta da Conexão Green para orientar o cadastro e a assinatura uma etapa por vez. Faturas cuja elegibilidade não foi confirmada e pedidos de link seguem para o Edson.

**Religada em 10/12/2026** (Arthur), depois de ficar pausada desde 07/12: a IA `CbiMBRawe8Imw3LS` responde de novo. O follow-up `NEyOK0pk0amBxVs2` está ligado desde 10/12: a cada 30 min, em horário comercial, manda até 2 lembretes sem IA (2 h e 20 h de silêncio), no máximo 5 por rodada, e larga a conversa depois de 72 h. O prompt novo (PDF primeiro, cadastro completo pelo robô `robo-cadastro/`) está no repo da LP, branch `energia/followup`, e só sobe junto com o robô.

**Campanha no ar desde 10/12/2026** (Arthur): conta Meta Igreen `775852207244899`, campanha `120255377270050528` ([LP] Conta de energia – iGreen – dez/26), R$ 50/dia, conjunto Fortaleza +40 km, 25+, otimizando Lead no pixel `40921141440834987`. São 4 anúncios para a LP: 3 estáticos (conta, vinte, lei) e 1 motion (conta).

**Sem "assinatura" (11/12/2026, Edson):** criativo e anúncio falam "energia compartilhada" ou "geração distribuída", nunca "assinatura" (passa ideia de fidelidade). O motion antigo dizia "energia solar por assinatura" e está pausado (`120255377401570528`); a versão nova (`lp/video/motion-conta-lp-v2.mp4`, tela "ENERGIA SOLAR COMPARTILHADA", frase muda na locução) subiu em 11/12 como anúncio `120255390661640528` ("LP · motion conta v2 (compartilhada)"), mesmo conjunto e mesma copy, ligado em 11/12 com OK do Arthur. Em 15/12 o v3 (`lp/video/motion-conta-lp-v3.mp4`, locução com a frase "Isso é energia solar compartilhada.") entrou no lugar como anúncio `120255440391420528` ("LP · motion conta v3 (compartilhada)"), mesma copy, link e UTM, melhorias automáticas da Meta desligadas; o v2 foi pausado, com OK do Arthur.

**PDF com senha e titular (11/12/2026):** a conta da Enel em PDF costuma vir com senha (os 5 primeiros dígitos do CPF do titular). A IA da LP reconhece o PDF protegido, pede a senha e abre com a ferramenta `abrirPdfComSenha` (webhook `tool-igreen-pdf-senha`, no mesmo fluxo). Conta no nome de outra pessoa (cônjuge, pai, mãe) não trava mais: quem conversa pode mandar os dados do titular, e só a assinatura final é dele.

**IA para quando o Edson responde pelo celular (11/12/2026):** no fluxo `CbiMBRawe8Imw3LS`, mensagem enviada pelo número 5576 fora do Chatwoot (chega como saída com `source_id` WAID) põe `ia_offline` na conversa, mas só se o contato está na tabela de leads da LP. A 1ª mensagem automática da LP ("Recebi seu pedido de simulação") não conta. Resposta pelo Chatwoot (Edson ou Josué) já pausava antes.

**Funil de cadastro (15/12/2026):** números por etapa, gargalos e plano em [igreen-funil.md](igreen-funil.md). O follow-up `NEyOK0pk0amBxVs2` não selecionou ninguém de 10 a 15/12 (filtrava `status = novo`); corrigido e publicado em 15/12/2026 para `mensagem_enviada`, nos nós "Leads em aberto" e "Lead: sem resposta".

**Lote 1 na IA da LP (15/12/2026, versão `325bac9e…`, volta para `456658a5…`):** o Whisper transcreve em português; transcrição vazia ou alucinação típica ("Thanks for watching", "Obrigado por assistir", Amara.org) vira `<audio></audio>` e a IA segue a conversa em vez de pedir para escrever. Em `passarParaEdson` só `motivo` e `resumo` são obrigatórios: campo em falta derrubava a passagem (caso de 12/12, conta parada sem o Edson saber).

**Aviso de conta esperando o Edson (15/12/2026, versão `d01c6bb3…`, volta para `325bac9e…`):** toda passagem ao Edson (inclusive a de falha da IA) manda, pelo 5576, um WhatsApp ao Arthur com os dados da nota e o número da conversa. 30 min depois o fluxo lê as mensagens da conversa; se nenhuma mensagem humana saiu nesse tempo, avisa de novo. Nós "Avisa o Arthur (passagem)" → "Espera 30 min" → "Mensagens depois da passagem" → "Edson respondeu?" → "Avisa o Arthur (30 min)", saindo de "Abre a conversa".

**Lote 2 (15/12/2026):**

**Prompt mudado fora desta frente (15/12/2026, 16h35, versão `720c0f6f…`):** assim que a conta chega, a IA chama `passarParaEdson` com motivo `conferir` e responde "Recebi sua conta! Vou conferir e te retorno por aqui.". Vale foto ou PDF, inteira ou não, legível ou não, inclusive print e PDF com senha: quem confere é o Edson. A IA não pede outra foto nem a senha do PDF. Isso substitui, na IA, a regra de só PDF ou foto nítida do lote 2; a tela de obrigado da LP continua pedindo foto nítida.

**Passagem ao Edson sem travar (16/12/2026, versão `a293924d…`):** às 5h34 de 16/12 o modelo chamou `passarParaEdson` sem `motivo` e `resumo` e a execução parou (conversa 1850; o lead esperou o Edson até 9h09). `motivo` passou a ter padrão `conferir` e `resumo` padrão vazio. O nó "Assistente iGreen" ganhou `onError = continueErrorOutput`: a saída de erro para "IA falhou: monta passagem" existia desde o início, mas nunca disparava. Agora, se a IA falhar, a conversa vai ao Edson com a nota da falha.

**Áudios do Edson (16/12/2026):** o fluxo `qpImtTR3RSks0mQ7` ("[Igreen] Áudios do Edson", webhook `igreen-audio` com chave) manda um texto opcional e um áudio gravado pelo Edson na conversa do Chatwoot, como bot. Sai pelo Chatwoot, e não pela Evolution, para a IA não tomar o áudio por mensagem do Edson no celular e se pausar; chega no WhatsApp como mensagem de voz (testado na conversa 868 do Arthur). Áudios: `manha`, `tarde`, `noite` e `taxa`, guardados em base64 no nó "Áudio". Usos: (1) o fluxo do lead da LP (`s9mczMhPBJmjC50X`, versão `fd2a2880…`) manda a 1ª mensagem de texto como antes e, 12 s depois, acha a conversa da caixa 12 pelo telefone e manda o áudio do período (manhã até 12h, tarde até 18h, noite depois, Fortaleza). Se a 1ª mensagem falhar, não manda áudio. (2) A IA (`CbiMBRawe8Imw3LS`, versão `17f2f643…`) ganhou a ferramenta `enviarAudioTaxa`: quando perguntam de taxa, custo ou mensalidade, manda "Certo, {nome}!" e o áudio de que não há taxa, e a resposta da IA vira `[audio]`, que "Quebra em mensagens" descarta. O prompt também pede no máximo 2 frases curtas por mensagem e 1 mensagem por resposta, de preferência (pedido do Edson: a IA falava demais).
- IA da LP (versão `413e2207…`, volta para `d01c6bb3…`): conta de luz com distribuidora e titular legíveis segue para o Edson mesmo com outro campo ilegível (no máximo um novo pedido de foto). PDF com senha: a IA oferece primeiro uma foto nítida da conta, depois a senha. Só servem PDF ou foto nítida da conta inteira: a leitura da imagem marca `formato: foto` ou `formato: print`, e print de tela é recusado (versão `ce04198d…`, 15/12). PDF sem texto (foto salva como PDF ou escaneado) passa por "PDF tem texto?" → "Foto de dentro do PDF" (tira o JPEG de dentro do PDF) → "Reduz a foto" (até 2000 px) → "Lê a imagem"; qualquer falha volta para "[arquivo que não é PDF legível]". Testado num fluxo temporário com PDF de foto de 6000 px, apagado depois.
- 1ª mensagem da LP (`s9mczMhPBJmjC50X`, versão `a252e412…`, volta para `fdb3bce3…`): "Recebi seu pedido de simulação do desconto na conta de luz. Você tá com a sua conta de luz aí agora, ou prefere que eu te lembre mais tarde?". Mantém "Recebi seu pedido de simulação", que a IA usa para não confundir a 1ª mensagem com o Edson no celular. Comparar a taxa de resposta com a semana de 08 a 14/12.

**Token de bot do Chatwoot não lê mensagens (achado em 15/12/2026):** a credencial "Chatwoot bot prospecção" recebe 401 ("not authorized for bots") ao listar conversas ou ler mensagens. Afeta "Conversas abertas da caixa 12" do follow-up (a 1ª rodada com o filtro corrigido, 13h30, parou aí), "Mensagens (PDF com senha)" (a ferramenta `abrirPdfComSenha` nunca funcionou), "Mensagens depois da passagem" (o 2º aviso sai sempre) e "Histórico da conversa" (falha calada; a detecção de lead de anúncio nunca rodou). Os fluxos da GD leem mensagens com a credencial "ChatWoot account" (`chatwootApi`). Em 15/12, 17h01 UTC, os três primeiros passaram a usar essa credencial (follow-up `51d44480…`, IA `cca28cfd…`); "Histórico da conversa" ficou como estava. A 1ª rodada com a credencial nova (14h30 de Fortaleza) rodou sem erro e não escolheu ninguém: as conversas dos leads ficam `pending` (a IA é bot da caixa) e o follow-up lista só `open`. Dos 27 leads em aberto, 1 estava entre as 61 conversas abertas. Corrigido em 15/12 (versão `2d57bb4b…`): lista `status = pending`, até 12 páginas (300 conversas). Ainda em 15/12 (IA `4517961f…`), "Histórico da conversa" também passou para "ChatWoot account": a detecção de lead de anúncio de clique para o WhatsApp passa a rodar. Antes de ligar, as 15 conversas da caixa 12 abertas em 14 dias que não são leads da LP foram conferidas: nenhuma passaria no portão (não há anúncio de clique para o WhatsApp no ar), então nada mudou para quem já conversa. O gerador `n8n/followup.ts` (branch `energia/followup` do repo da LP, commit `0e60ec8`) ficou igual ao fluxo no ar.

**Robô de cadastro em standby (15/12/2026, Arthur):** serviço `ambient1/robo-cadastro` no Easypanel (branch `energia/followup` do repo da LP, pasta `robo-cadastro`), só rede interna (`http://ambient1_robo-cadastro:8080`), `ENVIAR=sim`, header `x-lp-secret` com o segredo do webhook da LP e `CHATWOOT_TOKEN` da caixa 12. Ficou ligado na IA por cerca de 1 h (versão `bccc5364…`, ferramenta `cadastrarNaIgreen`, prompt que pedia documento, CPF, nascimento e e-mail) sem nenhuma chamada; voltou para o prompt anterior (versão `08e08a52…`, igual à `4517961f…`). Nenhum fluxo chama o robô. Os passos 2 a 4 do robô nunca rodaram num cadastro real.

**Mandou a conta, entra humano (15/12/2026, Edson em áudio, OK do Arthur; IA versão `720c0f6f…`, volta para `08e08a52…`):** o passo 2 do prompt passa a conversa ao Edson (motivo "conferir") assim que chega qualquer conta de luz, foto ou PDF, inteira ou incompleta, print, PDF com senha ou PDF que não abriu. A IA não pede outra foto nem senha e responde "Recebi sua conta! Vou conferir e te retorno por aqui.". Só arquivo que claramente não é conta de luz recebe um pedido da conta, uma vez. A IA segue tirando dúvidas e pedindo a conta antes disso.

**Cadastro concluído → Meta (fluxo `wsigFEBu4q97yKdh`, ligado em 15/12/2026):** o Edson põe a etiqueta `cadastrado` na conversa da caixa 12 quando o titular assina. A cada 15 min o fluxo lista essas conversas (credencial "ChatWoot account"), cruza pelo telefone com `igreen_leads_lp`, manda `CompleteRegistration` (`action_source` website, `event_id` cadastro-<id>) à Conversions API do pixel `40921141440834987` com telefone, primeiro nome, cidade e UF em SHA-256 e fbc, fbp, IP e navegador gravados pela LP, e muda o lead para `status = cadastrado` (o follow-up deixa de vê-lo). Filtro de etiqueta e hash testados num fluxo temporário, apagado depois. Credencial Query Auth "Meta CAPI iGreen" (name `access_token`), conferida com um evento de teste (`test_event_code`) recebido pelo Meta antes de ligar. Etiqueta `cadastrado` criada no Chatwoot (id 13). Primeira marcada: conversa 1754, a única com cadastro concluído nas conversas dos leads da LP até 15/12; o Meta recebeu o evento às 16h.

**Conta enviada → Meta (fluxo `os89B3oEAaLQ0jED`, ligado em 15/12/2026):** a cada 15 min acha os leads da LP dos últimos 30 dias que mandaram PDF ou imagem na caixa 12 e cuja conversa ainda não tem a etiqueta `conta_enviada` (id 14). Manda `SubmitApplication` à Conversions API do mesmo pixel, com a hora da mensagem e os mesmos dados do cadastro, e etiqueta a conversa. `event_id` = conta-<id do lead>. É aproximado: uma imagem que não é a conta também conta. Testado com `test_event_code` (13 eventos recebidos) antes de ligar. **Decisão do Arthur:** a campanha continua otimizando por Lead; `SubmitApplication` e `CompleteRegistration` só medem até a média passar de 5 por dia.

Criativos: `_privado/criativos/2026-12/energia/`, separados em `whatsapp/` (CTA de conversa) e `lp/` (CTA de simular no site); destino, público e mensagem pronta de cada um no `LEIA-ME.md` de lá. Nos anúncios, sempre "até 20%" e sem R$ 50 no Pix.

### 2. Motor de atendimento

| Peça | Onde | Observação |
|---|---|---|
| IA Edson | n8n `OecPlRL3BqSG604K`; prompt no nó "Pré-vendedor GD" | atende a caixa 11; coleta nome, bairro, medidas e foto. Desde 30/11/2026 (versão `ced86f8b…`, volta para `d4c74f58…`) o campo `fotoUrl` das ferramentas de finalizar traz "foto: descrição" ou "vídeo: descrição" (a IA nunca recebe a URL da imagem, só a descrição); é ele que alimenta `DADOS_COLETADOS.tem_foto` e a linha Foto da nota da equipe. Antes disso `tem_foto` saía sempre falso |
| Harness de teste do prompt | n8n `BDezsssSO9vlSD69` | testar mudança de prompt antes de publicar |
| Estado da conversa | Redis `gd_lead_*`, memória em `n8n_chat_histories` | só estado curto; o fato de negócio vai para o GD |
| Lead | `POST` e `PATCH /api/integracoes/leads` | um lead por telefone, venha da IA ou da Evolution |
| Passagem para a equipe | etiqueta `ia_offline` pausa o Edson; nota interna com o resumo | rede de segurança: se a IA falha, a conversa vai para a equipe |
| Quando a IA fica calada | cliente só confirma ("ok", 👍) sem responder pergunta: a IA devolve `[SEM_RESPOSTA]` e o nó Code não envia nada; "te mando depois" ganha um único "fico no aguardo" | quem cobra depois é o follow-up das medidas, não a IA (16/11/2026) |
| Eventos que a IA grava | `CONVERSA_ABERTA`, `CLIENTE_RESPONDEU`, `DADOS_COLETADOS`, `IA_PAUSADA` | |

### 3. Follow-ups e avisos

| Fluxo | Id | Quando | Para quem | Fila vem de | Grava |
|---|---|---|---|---|---|
| Follow-up das medidas | `ytJLKEhIvprbHTj5` | 3, 18 e 72 h de silêncio, antes dos dados | cliente | Redis `gd_lead_*` | `LEMBRETE_ENVIADO` motivo `medidas` |
| Follow-ups de fechamento e da equipe | `K878l6lnEK2T1CQv` | fechamento: 2, 5 e 10 dias depois da proposta; equipe: 1 e 3 dias de silêncio depois da pausa | cliente; quando a IA diz `ESPERAR`, o Arthur, pelo 5576 | `GET /api/integracoes/leads/followups` | `LEMBRETE_ENVIADO` ou `FOLLOWUP_PULADO` |
| Pós-orçamento | `pEaf96N9ii0eoIDM` | macro do Chatwoot | cliente | macro | `PROPOSTA_ENVIADA` |
| Aviso de orçamento atrasado | `Skyd6akX2efFdB6l` | desligado em 16/11/2026: virou o 1º bloco do resumo do dia | | `GET /api/integracoes/leads/orcamentos-atrasados` | |
| Funil no kanban | `OSWN89RUbKTa5RRC` | a cada 10 min (minutos 3, 13, 23...); manual = carga dos últimos 120 dias | kanban do Chatwoot | `GET /api/integracoes/leads/funil` | nada; só move o card |
| Aviso de conta esperando o Edson | `CbiMBRawe8Imw3LS` (ramo da passagem) | IA passa a conversa iGreen ao Edson; repete em 30 min se ninguém respondeu | Arthur, WhatsApp pelo 5576 | Chatwoot (mensagens da conversa) | nada |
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
| Retiradas | `obra_fechamento`, `retirada`, `retirada_item`; tela `/retiradas`, só Admin | cada retirada vira uma conta a pagar (categoria Retirada de Lucro, `RET-<id>`); spec em `docs/SPEC-retirada-de-lucro.md` |
| Integrações | rotas em `src/app/api/integracoes/leads/` | todas exigem o token `LEADS_API_TOKEN` |

Código da retirada de lucro: cálculo em `src/lib/retiradas/calculo.ts`, leitura em `dados.ts`, escrita em `operacoes.ts`, ações em `src/actions/retiradas/`.

Código da linha do tempo: catálogo em `src/services/leads/lead-eventos.ts`, gravação em `lead-eventos-repo.ts`, regra dos follow-ups em `followups.ts`, fila do aviso em `orcamentos-atrasados.ts`, etapa do funil em `funil.ts`.

## Linha do tempo do lead

| Evento | Quem grava | Efeito |
|---|---|---|
| `ANUNCIO_CLICADO` | GD, na rota de anúncio | atribuição da campanha |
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
| `PERDIDO` | quem marcar a perda (API de eventos) | status vira `PERDIDO`; `dados.motivo` = nome do motivo, `dados.detalhe` = texto livre |
| `AVALIACAO_IA` | ainda sem emissor | previsto no desenho |

`chave_externa` torna o envio idempotente: o mesmo evento mandado duas vezes grava uma linha. `ORCAMENTO_CRIADO` e `OBRA_FECHADA` só o GD grava.

## Funil padrão

A etapa sai da linha do tempo; o kanban do Chatwoot só espelha. Regra em `src/services/leads/funil.ts`.

| Etapa (coluna) | Quando o lead está nela |
|---|---|
| Lead / medidas | nada abaixo aconteceu |
| Aguardando orçamento | `DADOS_COLETADOS` ou `IA_PAUSADA` |
| Proposta recebida | `ORCAMENTO_CRIADO` ou `PROPOSTA_ENVIADA` |
| Negociação | `CLIENTE_RESPONDEU` depois da primeira proposta |
| Fechado | `OBRA_FECHADA` ou status `GANHO` |
| Perdido | status `PERDIDO` |

O fluxo do n8n só avança o card. Visita técnica e Visita Edson são colunas manuais entre Negociação e Fechado: a automação não tira o card de lá. Card em Perdido volta quando chega orçamento novo ou obra.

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

- **Deploy:** merge na `main` dispara o Easypanel; o build leva de 8 a 10 min. Um merge por vez: deploy novo durante um build derruba os dois.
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
