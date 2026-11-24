# Sistema GD

Sistema interno da Grand Design: orçamento, obra, compras, financeiro e base de leads.
Next.js + Prisma + Postgres, publicado no Easypanel.

## Rodar local

```bash
npm install
npm run dev
```

O banco é acessado por túnel SSH em `localhost:15432`. Passo a passo em [docs/operacao/acesso-banco-gd-via-ssh.md](docs/operacao/acesso-banco-gd-via-ssh.md).

| Banco | O que é | Uso local |
|---|---|---|
| `gdprod_clone` | **produção** | nunca para teste |
| `gd` | homologação (`dev.grandesignce.com.br`) | teste integrado |
| `gdprod` | versão antiga | teste local |

A `DATABASE_URL` fica no `.env`, fora do git. Senha nunca entra em arquivo versionado.

## Testes

```bash
npm test
```

Os testes são scripts em `scripts/test-*.ts`, listados no `package.json`. Scripts de uso único ficam em `scripts/avulsos/`.

## Documentação

Índice em [docs/README.md](docs/README.md). Comece por [docs/arquitetura](docs/arquitetura/README.md).
