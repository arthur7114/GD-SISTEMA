# Repositório e deploy da GD

O repositório privado principal é `arthur7114/GD-SISTEMA`, na conta de Arthur.
O remoto local `origin` aponta para ele; `legacy` preserva a referência ao repositório anterior.
Branches, tags e histórico Git foram copiados. Issues, pull requests e configurações externas não fazem parte dessa cópia Git.

O serviço de produção `ambient1/sistema-gd` no Easypanel usa a branch `main` desse repositório.
Cada push na `main` executa `.github/workflows/deploy-production.yml`, que chama o gatilho de implantação do Easypanel por HTTPS.
O endereço completo fica exclusivamente no segredo de Actions `EASYPANEL_DEPLOY_URL`.

Para acompanhar: GitHub → Actions → Deploy GD production; depois Easypanel → sistema-gd → Implantações.
O sucesso do workflow confirma o acionamento; a conclusão do build deve ser verificada no Easypanel.
Também é possível executar o workflow manualmente pela opção Run workflow.

### Montagem

O `Dockerfile` monta o GD em etapas, da que menos muda para a que mais muda, e o servidor reaproveita o que não mudou:

| Etapa | Refaz quando |
|---|---|
| Sistema básico (openssl) | muda a imagem do Node |
| Pacotes (`npm ci`) | muda `package-lock.json` |
| Prisma Client | muda algo em `prisma/` |
| `next build` | muda o código; aproveita o cache da montagem anterior |

- A imagem final leva só o que o servidor usa (`output: "standalone"`, ligado pelo `NEXT_OUTPUT` do Dockerfile).
- O fuso vem do `TZ` do Dockerfile: o servidor standalone não executa o `next.config.ts`.
- `NEXT_PUBLIC_*` entra no JavaScript do navegador durante a montagem. Variável pública nova precisa de `ARG` e `ENV` no Dockerfile. As outras o serviço entrega ao rodar.
- No Easypanel, o serviço precisa estar em **Compilação → Dockerfile**. Em Nixpacks, tudo é refeito do zero (11 a 21 min em 28/12/2026). Para voltar atrás, basta escolher Nixpacks de novo.
- Mudança só em `lp/`, `docs/`, `.md`, `.agent/`, `.claude/` ou `.impeccable/` não dispara deploy do GD.

Se o token do gatilho for rotacionado no Easypanel, atualizar o segredo correspondente no GitHub.

## Homologação

Organizada em 13/11/2026.

| Item | Valor |
|---|---|
| Endereço | https://dev.grandesignce.com.br |
| Serviço no Easypanel | `ambient1/sistema-gd-hml` |
| Repositório e branch | `arthur7114/GD-SISTEMA`, branch `hml` |
| Banco | `gd`, no mesmo Postgres da produção (`ambient1_gd-database`) |
| Deploy | manual: botão Implantar no Easypanel, ou `./deploy.sh` |

A produção usa o banco `gdprod_clone`. A homologação nunca aponta para ele.

### Como testar uma mudança lá

```
branch da mudança ─▶ merge na hml ─▶ push ─▶ Implantar no Easypanel ─▶ testar em dev.grandesignce.com.br
```

Se a mudança tiver migração, rode `npx prisma migrate deploy` contra o banco `gd` antes de implantar. O deploy não migra.
Depois do teste, a mudança vai para a `main` por PR normal. A `hml` não é fonte de PR.

### Renovar o banco com dados de produção

O banco `gd` é uma cópia da produção, feita em 13/11/2026. Para renovar, no servidor:

1. `pg_dump -Fc gdprod_clone` e `pg_restore` num banco novo, `gd_hml_novo`.
2. Limpeza no banco novo: `update notificacao_email_config set ativo=false` e `truncate oauth_tokens, oauth_codes, password_reset_tokens`.
3. Parar o serviço (`docker service scale ambient1_sistema-gd-hml=0`), renomear `gd` para `gd_antigo_<data>` e `gd_hml_novo` para `gd`.
4. Implantar de novo no Easypanel.

Os dumps ficam em `/root/backups/gd_hml/` no servidor.

### O que a homologação divide com a produção

| Recurso | Situação | Cuidado |
|---|---|---|
| Arquivos (S3) | mesmo bucket | upload feito na homologação cai no bucket real; o sistema não apaga arquivo |
| Gerar proposta (n8n) | mesmo fluxo | gerar proposta na homologação cria documento de verdade |
| Log de orçamento (n8n) | mesmo fluxo | o log de teste se mistura ao de produção |
| E-mail (Resend) | chave diferente | notificações desligadas no banco da homologação |
| Usuário do Postgres | o mesmo (`postgres`) | a homologação alcança o banco de produção se o endereço for trocado |
| Dados de cliente | cópia real | mesmo cuidado da produção com quem recebe acesso |

### Histórico

- A `hml` estava parada desde 15/06/2026 e apontava para o repositório antigo (`Victorios20/GRANDESIGN`).
- Em 13/11/2026 ela recebeu a `main` por merge. Os dois commits que só existiam nela ficaram no histórico, sem efeito no código.
- O banco anterior da homologação foi guardado como `gd_antigo_20261113`, com dump em `/root/backups/gd_hml/`.
