# PLAN: Base de leads e retorno das campanhas

Rascunho de 11/11/2026. Nada disso está construído.

## Objetivo

Saber, por campanha e por criativo, quanto custa cada lead, quantos viram orçamento e quantos viram obra.
Ter no cadastro do cliente: cidade, bairro, orçamentos, cobertas feitas e motivo de perda.

## Decisões de base

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde mora a verdade | banco do GD | `cliente`, `orcamento` e `obras` já estão lá |
| Papel do Chatwoot | tela do time: kanban + campos copiados no contato | o time já trabalha lá; o dado não nasce lá |
| Contagens (orçamentos, cobertas) | calculadas, nunca digitadas | campo digitado diverge do sistema |
| Origem do lead | lida na 1ª mensagem da conversa | é o único momento em que o anúncio aparece |

## Fluxo

```
WhatsApp ─▶ Evolution ─┬─▶ Chatwoot ─▶ n8n (IA) ─▶ GD: lead (origem, cidade, bairro)
                       │                              │
                       └─▶ n8n (anúncio: id, clique) ─┘
GD: lead ─▶ orçamento ─▶ obra          (ganho)
     └────────┴──────── perdido + motivo
GD ─▶ Chatwoot: cidade, bairro, nº orçamentos, nº obras, última perda
GD ─▶ relatório: gasto Meta × leads × orçamentos × obras, por campanha
GD ─▶ Meta: orçamento enviado e venda (se o clique vier na fase 0)
```

## Fases

### Fase 0. Prova do anúncio (1 semana, só configuração)

- Fluxo novo no n8n que só registra mensagens com anúncio (`externalAdReply`) numa tabela do n8n.
- Webhook da Evolution ligado só para mensagens recebidas, apontando para esse fluxo.
- Não mexe na IA nem no Chatwoot. Desliga num clique.
- **Resultado esperado:** saber se chegam `sourceId` (id do anúncio) e `ctwaClid` (id do clique).
  - Chegam: atribuição por anúncio, conjunto e campanha, e a fase 6 fica possível.
  - Não chegam: atribuição pelo link do post, cruzado com os criativos da Meta.

### Fase 1. Modelo no banco (repo GD, Prisma)

**`lead`** (nova). Uma linha por oportunidade, ver decisão pendente 1.

| Campo | Observação |
|---|---|
| telefone (E.164) | elo com `cliente` e com o Chatwoot |
| chatwoot_contact_id, chatwoot_conversation_id | conversa que abriu a oportunidade |
| nome, cidade_id, bairro | a IA já pergunta nome e bairro |
| origem | ANUNCIO, ORGANICO, INDICACAO, CLIENTE_ANTIGO, OUTRO |
| anuncio_post_url, anuncio_titulo | já vêm hoje no texto da 1ª mensagem |
| meta_ad_id, meta_adset_id, meta_campaign_id, ctwa_clid | se a fase 0 provar |
| status | NOVO, EM_ATENDIMENTO, ORCAMENTO, GANHO, PERDIDO |
| motivo_perda, motivo_perda_detalhe, perdido_em | lista fechada, ver decisão pendente 2 |
| cliente_id | preenchido quando vira cliente |

**`orcamento`** ganha `lead_id`, `status` (ABERTO, GANHO, PERDIDO), `motivo_perda` e `perdido_em`. Ganho é o que hoje é `lancado_obra`.

**`cliente`** ganha telefone normalizado e `chatwoot_contact_id`. Migração que normaliza os telefones que já existem.

### Fase 2. Captura pelo n8n

- Na 1ª mensagem de uma conversa, o n8n cria o lead num endpoint do GD com token próprio.
- A origem sai do texto do anúncio hoje, e do id do anúncio se a fase 0 provar.
- Sem anúncio: a IA pergunta como a pessoa conheceu a GD (muda o prompt).
- Quando a IA coleta nome, cidade e bairro, atualiza o lead pelo mesmo endpoint.

### Fase 3. Funil e motivo de perda

- O kanban do Chatwoot continua sendo a tela do time.
- O webhook de conversa atualizada leva a etapa do kanban para o `status` do lead.
- A etapa "Perdido" pede o motivo num atributo de conversa do tipo lista no Chatwoot, visível na lateral direita (ver fase 4). Sem motivo, o lead fica sinalizado como pendente.
- Orçamento criado no GD liga ao lead pelo telefone do cliente.

### Fase 4. Espelho no contato do Chatwoot

- O GD escreve nos atributos do contato: cidade, bairro, origem, campanha/criativo, nº de orçamentos, nº de obras, cliente desde, último motivo de perda.
- Esses atributos chegam no webhook que a IA já recebe (`sender.custom_attributes`). A IA passa a saber se é cliente antigo sem perguntar.

**Exibição na lateral direita da conversa (fork `zapwoot`)**

Hoje esses campos não apareceriam: o commit `b54a243d` (07/08) enxugou a lateral para responsável, etiquetas, notas e arquivos e tirou os blocos de atributos.

- Bloco novo "Dados do cliente" logo abaixo da etapa do kanban, aberto por padrão.
- Mostra os atributos de contato que o GD preenche, em leitura: chave com prefixo `gd_`. O time não edita o que é calculado.
- Mostra o motivo de perda (atributo de conversa, lista) editável. É onde o time preenche ao mover para "Perdido".
- Os atributos são criados por API (`custom_attribute_definitions`), com nome em português e ordem fixa.
- Segue o padrão visual do fork (PRODUCT.md e DESIGN.md de lá) e reaproveita o componente de atributos do Chatwoot, sem tela nova de configuração.

### Fase 5. Relatório de campanhas no GD

Por campanha e criativo, por mês:

| Métrica | Fonte |
|---|---|
| Gasto | API da Meta, nível anúncio |
| Leads, orçamentos, obras | banco do GD |
| R$ vendido | `obras` |
| Custo por lead, por orçamento, por obra; R$ vendido por R$ investido | calculado |
| Motivos de perda | banco do GD |

O app precisa de token próprio da API de Marketing da Meta (usuário de sistema). Hoje a leitura é só pelo MCP.

### Fase 6. Devolver conversões à Meta (depende da fase 0)

- Com o `ctwa_clid`, o GD envia à Meta "orçamento enviado" e "venda" com valor.
- A Meta passa a otimizar por quem compra, não por quem só manda mensagem.

### Fase 7. Histórico

- Reconstruir a origem das conversas antigas pelo texto do anúncio guardado no Chatwoot.
- Ligar orçamentos e obras antigos aos leads pelo telefone.
- A cobertura vai ser parcial: só a fase 0 em diante tem ids de anúncio.

## Ordem

```
0 Prova ──────────────┐
1 Modelo ─▶ 2 Captura ─▶ 3 Funil ─▶ 5 Relatório
            └─▶ 4 Espelho          6 Meta (se 0 provar)
7 Histórico, depois de 1
```

As fases 0 e 1 podem andar juntas.

## Decisões pendentes

1. **Lead é pessoa ou oportunidade?** Recomendo oportunidade: um cliente antigo que volta por um anúncio novo conta para esse anúncio.
2. **Lista de motivos de perda.** Proposta para validar com Edson e Renata: preço, fora da área, sumiu/sem resposta, fechou com concorrente, adiou, não era cliente (curioso ou spam), outro.
3. **Quem marca a perda.** Recomendo o time, no kanban. A IA só marca "fora da área" e "não era cliente".
4. **Orçamentos antigos.** A migração marca como GANHO os 128 que viraram obra. Os outros 3.544 ficam ABERTO. Opção: marcar como PERDIDO, sem motivo, os que têm mais de 90 dias sem virar obra.

## Andamento

- **Fase 0 (11/11):** fluxo `4Cuk6qdJ8a4Au5IJ` no ar, gravando na tabela `gd_anuncios_evolution` do n8n. Webhook da Evolution ligado só para mensagens recebidas. Para desligar: webhook da instância `gdcomercial` com `enabled: false`.
- **Fase 1 (11/11):** schema e migração `20261111141048_base_de_leads` na branch `feat/base-de-leads`, sem commit. Testada num banco vazio com as 50 migrações anteriores; `next build` passou.
  - Dados reais (só leitura): 2.449 clientes, 2.448 telefones com DDD que viram E.164, 14 vazios, 1 fora do padrão.
  - São 2.184 telefones distintos: cerca de 265 clientes repetem telefone de outro. Isso pesa na hora de ligar lead a cliente.
  - Mergeada no PR #35 e aplicada na produção em 11/11.
- **Fase 2 (11/11):** endpoint `/api/integracoes/leads` na branch `feat/leads-captura`, com token `LEADS_API_TOKEN`.
  - `POST`: chamado a cada mensagem recebida; cria o lead na 1ª e completa o anúncio depois. Idempotente por conversa.
  - `PATCH`: nome, cidade, bairro e origem coletados pela IA. Cidade fora do cadastro volta em `avisos`.
  - Testado no banco de teste: 401 sem token, 422 telefone inválido, cliente antigo ligado pelo telefone, corrida de duas mensagens, 404 sem lead.
  - No ar desde 11/11 (PR #36): nós "Registra lead no GD" e "Atualiza lead no GD" no fluxo da IA `OecPlRL3BqSG604K`. O lead guarda a data de abertura da conversa (`recebida_em`).
  - Falta: a IA perguntar como a pessoa conheceu a GD e mandar `origem` no `PATCH`.
- **Follow-up das medidas (11/11):** fluxo `ytJLKEhIvprbHTj5` (era o "Lembrete 48h"). Até 3 lembretes escritos por IA, com 3 h, 18 h e 72 h de silêncio, das 8h às 20h, só em conversa que ainda é da IA. Registro na tabela `gd_followup` do n8n.
  - Execução manual é sempre ensaio (não envia). Só a versão publicada envia.
  - Publicado em 11/11, 17h45. Primeira rodada às 18h: 1 lembrete enviado (conversa 1027), 1 adiado para o dia seguinte e 2 encerrados porque o time já tinha assumido.
- **Alerta de conexão do WhatsApp (11/11):** fluxo `kQtONRPjftBKqOyO`, no ar. Confere `gd-zapwoot` e `gdcomercial` na Evolution a cada 5 min e avisa por WhatsApp quando cai, quando continua fora e quando volta. O e-mail sai pelo Resend (credencial "Resend API" no n8n) e é o único canal quando os dois números caem juntos.

## Riscos

- A Evolution usa WhatsApp Web e pode não entregar o id do anúncio. A fase 0 existe para isso.
- Telefone em formatos diferentes gera lead duplicado. A normalização da fase 1 vem antes de tudo.
- Lead é dado pessoal: guardar só o necessário e não expor fora do sistema.
- Se a IA cair de novo, a captura da fase 2 também para. A rede de segurança precisa cobrir a criação do lead.
