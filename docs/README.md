# Documentação do GD

Comece por [CONTEXTO.md](CONTEXTO.md): campanhas, motor de atendimento, follow-ups e sistema em uma página.

| Pasta | O que tem |
|---|---|
| [arquitetura/](arquitetura/README.md) | como GD, n8n, Chatwoot e Evolution se ligam; desenho alvo e ordem |
| [operacao/](operacao/) | acesso ao banco e rotinas de servidor |
| [planos/](planos/) | planos e specs de funcionalidades, inclusive os já entregues |
| [design/](design/) | padrões de tela; guia de marca em `.agent/docs/guia-de-estilo/brand.md` |
| [central de ajuda/](central%20de%20ajuda/README.md) | guias para quem usa o sistema; alimenta o plugin em `integrations/grandesign-plugin` |

Ainda na raiz de `docs/`, porque estão em edição:

- [deploy-gd.md](deploy-gd.md): repositório, deploy e homologação.
- [PLAN-base-de-leads-e-campanhas.md](PLAN-base-de-leads-e-campanhas.md): base de leads e retorno das campanhas.
- [SPEC-estudio-de-orcamento.md](SPEC-estudio-de-orcamento.md): estúdio de orçamento.

Vão para `operacao/` e `planos/` quando essas frentes fecharem.

## Regras

- Dado de cliente e relatório com dado real ficam em `_privado/`, fora do git.
- Nada de senha, token ou endereço de gatilho em arquivo versionado.
