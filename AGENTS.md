# GD

## Regras de negócio

- Antes de mexer em leads, campanhas, IA do WhatsApp, follow-ups, fluxos do n8n ou eventos, leia [docs/CONTEXTO.md](docs/CONTEXTO.md).
- Na mesma entrega, atualize o contexto e o [mapa do sistema](docs/arquitetura/mapa-do-sistema.html) sempre que mudar número, IA, fluxo do n8n, rota, tabela, evento ou papel de usuário.
- O GD registra o fato de negócio no momento em que acontece. O n8n executa os fluxos e consulta o GD para obter as filas. Antes de enviar mensagem a um cliente, a IA ou a pessoa responsável precisa ler a conversa.
- Para ler ou mudar fluxos do n8n, use a API, não o navegador: `N8N_API_URL` e `N8N_API_KEY` estão no `.env`. Nunca mostre a chave.
- Use as credenciais cadastradas no n8n. Senhas, tokens e URLs de gatilho ficam fora dos arquivos versionados. Migração, publicação de fluxo e escrita em produção exigem autorização explícita.

## Vídeos, campanhas e página de anúncio

- Vídeo ou criativo: use a skill [gd-video-reels](.claude/skills/gd-video-reels/SKILL.md). O que já foi aprovado e reprovado está em [aprendizados.md](.claude/skills/gd-video-reels/aprendizados.md).
- A página de simulação fica em [lp/](lp/README.md), com servidor próprio. Campanhas, custos e mídia bruta ficam fora do git, em `~/Documents/Dev/Tráfego/GD/` (`Campanhas/`, `Criativos/`). Este repositório é público: não traga gasto, custo por conversa nem dado de cliente para cá.

## Alterações no código

- Siga os padrões do módulo e reutilize componentes, queries e validações existentes. Confira os pontos de entrada e os consumidores afetados pela mudança.
- Para mudanças de interface, siga o [guia de marca](.agent/docs/guia-de-estilo/brand.md), os tokens em [globals.css](src/app/globals.css) e os componentes do GD.

## Validação

- Rode `python3 .agent/scripts/checklist.py .` após implementar. Ele roda a varredura de segurança, lint, tipos, testes, validação estática do schema e auditorias de UX e SEO. Use `--url <URL>` para incluir Lighthouse e Playwright. Registre falhas preexistentes e verificações pendentes.
- Em mudanças de UI, rode também `python3 .agent/scripts/checks/accessibility_checker.py <caminho>` e verifique a tela nos fluxos e tamanhos de viewport afetados.
- Em mudanças de schema, relações, migrações, seeds ou contrato de dados, rode `npx prisma validate`, `npx prisma format` e `npx prisma generate`. Crie a migração quando necessário e confirme a aplicação no banco de desenvolvimento ou homologação. Confira o estado das migrações e se há drift entre o schema e o banco. Valide as queries e mutações afetadas e rode os checks de aplicação e tipos após regenerar o client.
- Para aplicar migrações em produção, siga o [runbook de acesso ao banco](docs/operacao/acesso-banco-gd-via-ssh.md), com backup antes da execução.
