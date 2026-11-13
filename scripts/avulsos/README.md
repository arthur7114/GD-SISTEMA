# Scripts avulsos

Scripts de uso único (importação, correção, conferência) e testes antigos que não estão no `npm test`.
Ficam aqui para consulta. Antes de rodar um deles de novo, leia o cabeçalho: vários escrevem no banco.

Rodar a partir da raiz do repositório:

```bash
npx tsx scripts/avulsos/<arquivo>.ts
```

Script que escreve em produção usa `withAuditUser` e roda primeiro em ensaio.
