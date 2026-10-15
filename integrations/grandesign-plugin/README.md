# Plugin Grandesign (ChatGPT / Codex)

Pacote no formato Agent Plugins com:
- o conector MCP do sistema (`https://app.grandesignce.com.br/api/mcp`, OAuth por usuário);
- as skills dos casos de uso;
- logo e ícone.

| Arquivo | O que é |
|---|---|
| `plugin.json` | Manifesto, com nome, descrição, logo, frases de exemplo e a skill de boas-vindas |
| `mcp.json` | Servidor MCP remoto, com OAuth e registro dinâmico de cliente (DCR) |
| `skills/<nome>/SKILL.md` | Uma pasta por skill. O `name` do frontmatter é igual ao nome da pasta |
| `assets/` | `logo.png` (512×512) e `icon.png` (256×256, sem o texto) |

## Gerar o zip

```bash
integrations/grandesign-plugin/build.sh
```

Sai em `integrations/grandesign-plugin/dist/grandesign-plugin-<versão>.zip`, com `plugin.json` na raiz do arquivo. Suba esse zip em **Novo plugin** no ChatGPT. A cada mudança, aumente `version` no `plugin.json`.

O zip não leva segredo nenhum. Cada pessoa autoriza com o próprio login do sistema na primeira vez que usar o conector.
