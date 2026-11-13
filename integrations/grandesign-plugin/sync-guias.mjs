// Copia as skills do plugin para src/lib/mcp/guias.generated.ts, que a ferramenta `guia` do
// MCP serve. Assim web, desktop, Codex e Claude leem o mesmo texto, com uma fonte só.
// Uso: node integrations/grandesign-plugin/sync-guias.mjs (o build.sh já roda).
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const raiz = dirname(fileURLToPath(import.meta.url))
const skillsDir = join(raiz, "skills")
const destino = join(raiz, "..", "..", "src", "lib", "mcp", "guias.generated.ts")

const guias = readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()
  .map((nome) => {
    const texto = readFileSync(join(skillsDir, nome, "SKILL.md"), "utf8")
    const fm = texto.match(/^---\n([\s\S]*?)\n---\n/)
    if (!fm) throw new Error(`${nome}: SKILL.md sem frontmatter`)
    const descricao = fm[1].match(/^description: (.+)$/m)?.[1]?.trim()
    if (!descricao) throw new Error(`${nome}: SKILL.md sem description`)
    return { nome, descricao, conteudo: texto.slice(fm[0].length).trim() }
  })

const corpo = `// Gerado por integrations/grandesign-plugin/sync-guias.mjs a partir das skills do plugin.
// Não edite aqui: edite o SKILL.md e rode o script (ou o build.sh do plugin).

export type Guia = { nome: string; descricao: string; conteudo: string }

export const GUIAS: Guia[] = ${JSON.stringify(guias, null, 2)}
`
writeFileSync(destino, corpo)
console.log(`${guias.length} guias em ${destino}`)
