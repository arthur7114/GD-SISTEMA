#!/usr/bin/env bash
# Gera o zip do plugin (ChatGPT/Codex) com plugin.json na raiz do arquivo.
# Uso: integrations/grandesign-plugin/build.sh  ->  dist/grandesign-plugin-<versão>.zip
set -euo pipefail

cd "$(dirname "$0")"

versao=$(python3 -c 'import json; print(json.load(open("plugin.json"))["version"])')

# Cada skill precisa de SKILL.md com `name` igual ao nome da pasta e `description`.
for dir in skills/*/; do
  skill=$(basename "$dir")
  arquivo="$dir/SKILL.md"
  [ -f "$arquivo" ] || { echo "faltando $arquivo" >&2; exit 1; }
  head -1 "$arquivo" | grep -qx -- '---' || { echo "$arquivo sem frontmatter" >&2; exit 1; }
  grep -qx "name: $skill" "$arquivo" || { echo "$arquivo: name diferente de $skill" >&2; exit 1; }
  grep -q '^description: ' "$arquivo" || { echo "$arquivo sem description" >&2; exit 1; }
  if grep -q $'\r' "$arquivo"; then echo "$arquivo com CRLF" >&2; exit 1; fi
done

# A ferramenta `guia` do MCP serve o mesmo texto das skills.
node sync-guias.mjs >/dev/null

python3 -m json.tool plugin.json >/dev/null
python3 -m json.tool mcp.json >/dev/null

mkdir -p dist
destino="dist/grandesign-plugin-$versao.zip"
rm -f "$destino"
zip -qrX "$destino" plugin.json mcp.json skills assets -x '*.DS_Store'
echo "$destino"
