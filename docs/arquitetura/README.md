# Arquitetura do sistema GD

Desenho de 13/11/2026: como as peças conversam hoje, onde isso quebra e para onde vamos.
Inventário dos fluxos do n8n em [fluxos-n8n.md](fluxos-n8n.md).

## Peças e papel de cada uma

| Peça | Onde roda | Papel no desenho alvo |
|---|---|---|
| **GD** (Next.js + Prisma + Postgres) | Easypanel `sistema-gd`, banco `gdprod_clone` | **fonte da verdade**: cliente, lead, orçamento, obra, financeiro e a linha do tempo de cada lead |
| **n8n** | Easypanel | orquestra: recebe gatilho, chama IA, envia, avisa. Não guarda estado de negócio |
| **Chatwoot** (fork `zapwoot`) | Easypanel, `zap.grandesignce.com.br` | tela do time: conversa, kanban, notas |
| **Evolution** | Easypanel, `wapi.grandesignce.com.br` | cano do WhatsApp (`gd-zapwoot`, `gdcomercial`, `5576`) |
| **Meta Ads** | conta `439936412696278` | gasto e clique do anúncio |
| **Apps Script / Google** | conta Google da GD | contrato e OS a partir de modelo no Drive |
| **OpenRouter** | externo | modelos da IA (Edson, lembretes) |

Tudo roda num VPS da Contabo com Easypanel. Produção e homologação dividem o mesmo Postgres, o mesmo S3 e o mesmo n8n.

## Como está hoje

```
WhatsApp ─▶ Evolution ─┬─▶ Chatwoot ─▶ n8n: IA Edson ─┬─▶ Redis gd_lead_*        (estado da conversa)
                       │                              ├─▶ n8n_chat_histories      (memória da IA)
                       │                              ├─▶ GD: lead                (POST/PATCH)
                       │                              └─▶ Chatwoot: nota, etiqueta, kanban
                       └─▶ n8n: registro de anúncio ─▶ GD: lead (meta_ad_id)
n8n: follow-up das medidas ─▶ Redis + tabela gd_followup ─▶ Evolution
Chatwoot macro ─▶ n8n: pós-orçamento ─▶ Evolution (proposta)
GD: orçamento, obra, financeiro       (sem ligação com o lead: orcamento.lead_id vazio)
```

### Onde isso quebra

| Problema | Efeito |
|---|---|
| Estado espalhado em 6 lugares: GD, Redis, `n8n_chat_histories`, tabelas do n8n, etiquetas e kanban do Chatwoot | nenhuma pergunta de funil se responde num lugar só; o relatório de novembro precisou de 3 fluxos temporários |
| Eventos são deduzidos, não gravados | "recebeu proposta", "lembrete enviado", "cliente respondeu" só existem lendo conversa; o Chatwoot devolve só as ~20 últimas mensagens |
| `orcamento.lead_id` nunca é preenchido | custo por orçamento e por obra exige casar telefone com e sem 9º dígito |
| Regra de negócio dentro do n8n, sem teste nem versão | mudança no fluxo vai direto para produção; não dá para revisar em PR |
| Segredos escritos dentro de nós do n8n e já houve token no repositório | girar uma chave exige caçar nó por nó; export do fluxo vazaria a chave |
| Dois caminhos de envio ao cliente (Chatwoot e Evolution direto) | nem todo envio deixa rastro igual |
| Sem alarme de erro de fluxo | a queda da IA de 29/10 a 02/11 só foi vista depois |
| Postgres comprometido (ver `_privado/seguranca`) | qualquer dado novo herda o risco até a remediação |

## Desenho alvo

```
            ┌──────────── eventos (POST /api/integracoes/leads/eventos) ───────────┐
            │                                                                      ▼
Evolution ─▶ Chatwoot ─▶ n8n (IA, lembretes, avisos, envio) ◀── lê fila ── GD: lead + lead_evento
                 ▲                │                                          │   orçamento (lead_id)
                 └── nota/kanban ─┘                                          │   obra
                                                                             ▼
                                                      schema dados (views) ─▶ relatório, aviso, avaliação
```

Quatro regras:

1. **Todo fato de negócio vira linha no GD.** O n8n emite o evento na hora em que faz a coisa. Ninguém reconstrói o funil lendo conversa.
2. **O n8n não guarda estado de negócio.** Redis fica só para trava e memória curta da IA. Fila de lembrete e de aviso sai de consulta ao GD.
3. **Um caminho de envio.** Todo envio ao cliente passa por um subfluxo "Enviar ao cliente" que manda e registra o evento.
4. **Segredo só em credencial.** Nó com chave escrita é bug.

### `lead_evento`: a linha do tempo

Tabela só de inserção. Uma linha por fato.

| Campo | Tipo | Observação |
|---|---|---|
| `id` | bigint | |
| `lead_id` | int | obrigatório |
| `orcamento_id` | int? | quando o fato é de um orçamento |
| `tipo` | varchar(40) | catálogo abaixo, validado no código |
| `ocorrido_em` | timestamptz | quando aconteceu, não quando chegou |
| `origem` | varchar(40) | `ia`, `followup`, `pos_orcamento`, `gd`, `evolution`, `chatwoot`, `avaliacao`, `aviso`, `lp` |
| `chave_externa` | varchar(120)? único | idempotência: o mesmo evento enviado duas vezes grava uma |
| `dados` | jsonb? | detalhes do tipo (etapa do lembrete, nota, motivo) |

Catálogo inicial:

| Tipo | Quem emite | Uso |
|---|---|---|
| `CONVERSA_ABERTA` | IA (1ª mensagem) | início do funil |
| `ANUNCIO_CLICADO` | GD, na rota `/api/integracoes/leads/anuncio` que o fluxo de anúncios chama | atribuição |
| `FORMULARIO_ENVIADO` | GD, na rota `/api/integracoes/leads/formulario` que o servidor da página chama | pedido de orçamento feito na página |
| `DADOS_COLETADOS` | IA, ferramenta `finalizarAtendimentoWhatsApp` | lead pronto para orçar; começa o relógio de 12 h |
| `IA_PAUSADA` | IA (`ia_offline`) | conversa passou para o time |
| `ORCAMENTO_CRIADO` | GD, ao salvar orçamento | para o relógio de 12 h |
| `PROPOSTA_ENVIADA` | pós-orçamento (macro) | começa o follow-up de fechamento |
| `LEMBRETE_ENVIADO` | follow-ups | `dados`: motivo (`medidas`, `fechamento` ou `equipe`), etapa, texto |
| `FOLLOWUP_PULADO` | follow-ups | a IA leu a conversa e decidiu não mandar; `dados`: motivo, etapa, decisao (`pular` encerra, `esperar` segura 48 h), razão |
| `CLIENTE_RESPONDEU` | IA (mensagem recebida após lembrete) | mede efeito do lembrete |
| `AVISO_EQUIPE` | aviso de orçamento atrasado | |
| `OBRA_FECHADA` | GD, ao lançar obra | ganho |
| `PERDIDO` | GD (regra) ou time | `dados`: motivo calculado |
| `AVALIACAO_IA` | avaliação diária | `dados`: nota por critério e comentário |

O `status` do `lead` continua existindo como resumo, recalculado a partir dos eventos.

**No código (13/11/2026):** catálogo em `src/services/leads/lead-eventos.ts`; gravação em `lead-eventos-repo.ts`.
O GD grava sozinho `ANUNCIO_CLICADO` (na rota de anúncio), `FORMULARIO_ENVIADO` (na rota do formulário), `ORCAMENTO_CRIADO` (ao salvar orçamento ou rascunho, ligando `orcamento.lead_id` pelo cliente ou telefone, 180 dias) e `OBRA_FECHADA` (ao lançar obra, com o orçamento virando `GANHO`).
O telefone normalizado do cliente (`telefone_e164`) passou a ser preenchido por gatilho no banco.

**API para o n8n:** `POST /api/integracoes/leads/eventos`, token `LEADS_API_TOKEN` (o mesmo da captura).

```json
{
  "conversation_id": 1027,
  "tipo": "LEMBRETE_ENVIADO",
  "origem": "followup",
  "ocorrido_em": "2026-11-13T15:00:00-03:00",
  "chave_externa": "followup:1027:medidas:1",
  "dados": { "motivo": "medidas", "etapa": 1 }
}
```

- `conversation_id` (Chatwoot) ou `lead_id`; `ocorrido_em` padrão é agora; aceita lote de até 50 num array.
- Respostas: 201 gravou, 200 já existia (mesma `chave_externa`), 404 lead não encontrado, 400 payload inválido. Em lote, 200 com o resultado de cada um.
- `ORCAMENTO_CRIADO` e `OBRA_FECHADA` são recusados: só o GD grava.
- Status do lead só avança; `GANHO` é final; `PERDIDO` sai só com novo orçamento ou obra.

### O que cada necessidade vira

| Necessidade | Como fica |
|---|---|
| Orçamento esperando há mais de 12 h | `GET /api/integracoes/leads/orcamentos-atrasados` devolve quem tem `DADOS_COLETADOS` (WhatsApp) há 12 h ou mais, sem `ORCAMENTO_CRIADO` nem `PROPOSTA_ENVIADA` depois, sem aviso nas últimas 24 h e com até 7 dias; o fluxo do n8n manda ao WhatsApp do Arthur e grava `AVISO_EQUIPE` |
| Follow-up de fechamento | `GET /api/integracoes/leads/followups` (regra em `src/services/leads/followups.ts`): depois de `PROPOSTA_ENVIADA`, 3 lembretes com 2, 3 e 5 dias de silêncio (2, 5 e 10 dias da proposta), até 30 dias |
| Follow-up da equipe | mesma rota: Edson pausado e cliente calado, 2 lembretes com 1 e 3 dias de silêncio, até 15 dias; não entra quando a vez é da equipe (dados coletados sem orçamento) |
| Efetividade dos lembretes | `dados.followup_resumo`: `LEMBRETE_ENVIADO` seguido de `CLIENTE_RESPONDEU` em 24 h e antes do lembrete seguinte, por etapa e por motivo; e quantos chegaram a `ORCAMENTO_CRIADO` e `OBRA_FECHADA` antes do lembrete seguinte |
| Qualidade do atendimento da IA | fluxo diário avalia as conversas encerradas do dia com rubrica fixa (perguntou o necessário, tom, erro de informação, passou para o time na hora certa) e grava `AVALIACAO_IA`; as piores viram exemplos para ajustar o prompt no harness `BDezsssSO9vlSD69` |
| Relatório de campanha | `dados.criativo`, por anúncio: gasto (tabela `meta_gasto_dia`, carregada pelo n8n) × visitas × leads × orçamentos × obras |
| Motivo de perda | calculado pelos eventos (sumiu antes dos dados, recebeu proposta e não decidiu, preço…), sem campo digitado |

### Schema `dados`

- Views de leitura sobre as tabelas do app: `dados.funil_lead`, `dados.followup`, `dados.followup_resumo`, `dados.pagina_visita` e `dados.criativo` (migração `20261228210000_rastreio_do_funil`). O que cada uma responde está no [CONTEXTO](../CONTEXTO.md#onde-ler-o-funil).
- Falta: papel próprio só de leitura (`gd_relatorio`) com `statement_timeout`. O n8n e os relatórios usam esse papel; o app continua com o dele.
- Criado por migração Prisma (SQL), versionado no repositório como o resto.
- Sem data lake. Volume da GD cabe no Postgres por anos; lake só se aparecer uma fonte que o Postgres não comporta.

### Segurança antes de dado novo

1. Remediação do Postgres (7 passos em `_privado/seguranca/INCIDENTE-SEGURANCA.md`).
2. App deixa de conectar como superusuário: papel `gd_app` dono só das tabelas do sistema.
3. Chaves escritas em nós do n8n viram credenciais; chaves que já passaram pelo repositório são giradas.
4. Painel do Easypanel atrás de HTTPS e domínio, sem porta aberta no IP.

### Versionamento e alarme

- Fluxos do n8n exportados para `integrations/n8n/` por script, sem credenciais. Só depois do passo 3 acima, senão o export leva chave junto.
- Fluxo de erro global no n8n: qualquer execução que falha avisa no WhatsApp do Arthur com nome do fluxo e link.

### Infra como código

Terraform agora não. É um VPS só, com Easypanel, que não tem provider útil; o ganho seria pequeno.
O que falta de verdade é versionar fluxos, tirar segredo de dentro deles e ter backup testado do Postgres.
Revisitar se a GD passar a ter mais de um servidor ou ambiente gerenciado em nuvem.

## Ordem

```
0 Remediação do Postgres ─▶ 1 Segredos e papéis ─▶ 2 lead_evento + API + orcamento.lead_id
                                                        ├─▶ 3 Emissores no n8n e no GD
                                                        │      ├─▶ 4 Aviso de 12 h
                                                        │      ├─▶ 5 Follow-up de fechamento
                                                        │      └─▶ 7 Avaliação da IA
                                                        └─▶ 6 Schema dados + gasto Meta + relatório
8 Versionar fluxos + alarme de erro, depois de 1
```

Cada passo que muda produção (migração, publicar fluxo, trocar senha) pede ok do Arthur.
