// Comprovantes e anexos de contas a pagar/receber: arquivo no S3 (mesmo bucket
// dos documentos de obra, prefixo financeiro/) e a lista em `anexos` (JSON).

import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { isIP } from "node:net"

import { McpToolError } from "@/lib/mcp/context"

export const MAX_ANEXO_BYTES = 15 * 1024 * 1024

const TIPOS_PERMITIDOS: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  txt: "text/plain",
  csv: "text/csv",
  ofx: "application/x-ofx",
  xml: "application/xml",
}

export type Anexo = {
  nome: string
  key: string
  tipo: string
  tamanho: number
  enviado_em: string
  enviado_por: number
  observacao?: string | null
}

export type ArquivoEntrada = {
  nome_arquivo: string
  conteudo_base64?: string
  url?: string
}

function mustEnv(name: string) {
  const value = process.env[name]
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`)
  return value
}

function s3() {
  const endpoint = process.env.S3_ENDPOINT
  return new S3Client({
    region: mustEnv("S3_REGION"),
    endpoint: endpoint || undefined,
    credentials: { accessKeyId: mustEnv("S3_ACCESS_KEY_ID"), secretAccessKey: mustEnv("S3_SECRET_ACCESS_KEY") },
    forcePathStyle: !!endpoint,
  })
}

export function contentTypeFor(nome: string) {
  const ext = nome.toLowerCase().split(".").pop() ?? ""
  const tipo = TIPOS_PERMITIDOS[ext]
  if (!tipo) {
    throw new McpToolError(`Tipo de arquivo não aceito (.${ext}). Use: ${Object.keys(TIPOS_PERMITIDOS).join(", ")}.`)
  }
  return tipo
}

/** Só https público: bloqueia IP privado e nome interno (rede Docker). */
function assertUrlPublica(raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new McpToolError("URL do arquivo inválida.")
  }
  if (url.protocol !== "https:") throw new McpToolError("A URL do arquivo precisa ser https.")
  const host = url.hostname
  const privado =
    !host.includes(".") ||
    host === "localhost" ||
    (isIP(host) !== 0 && /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1|f[cd])/i.test(host))
  if (privado) throw new McpToolError("A URL do arquivo precisa ser um endereço público.")
  return url
}

/** Confere o arquivo sem baixar a URL (a prévia não deve ter efeito colateral). */
export function describeArquivo(arquivo: ArquivoEntrada) {
  const tipo = contentTypeFor(arquivo.nome_arquivo)
  if (arquivo.conteudo_base64) {
    const tamanho = Buffer.byteLength(arquivo.conteudo_base64, "base64")
    if (tamanho === 0) throw new McpToolError("Arquivo vazio.")
    if (tamanho > MAX_ANEXO_BYTES) throw new McpToolError("Arquivo acima de 15 MB.")
    return { nome: arquivo.nome_arquivo, tipo, tamanho_bytes: tamanho, origem: "conteúdo enviado" }
  }
  if (arquivo.url) {
    assertUrlPublica(arquivo.url)
    return { nome: arquivo.nome_arquivo, tipo, origem: arquivo.url }
  }
  throw new McpToolError("Envie conteudo_base64 ou url do arquivo.")
}

async function lerArquivo(arquivo: ArquivoEntrada): Promise<Buffer> {
  if (arquivo.conteudo_base64) return Buffer.from(arquivo.conteudo_base64, "base64")

  const url = assertUrlPublica(arquivo.url ?? "")
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new McpToolError(`Não consegui baixar o arquivo (HTTP ${res.status}).`)
  const declarado = Number(res.headers.get("content-length") ?? 0)
  if (declarado > MAX_ANEXO_BYTES) throw new McpToolError("Arquivo acima de 15 MB.")
  const buffer = Buffer.from(await res.arrayBuffer())
  if (buffer.length > MAX_ANEXO_BYTES) throw new McpToolError("Arquivo acima de 15 MB.")
  return buffer
}

function slug(nome: string) {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(-120)
}

export async function enviarAnexo(params: {
  pasta: "contas-pagar" | "contas-receber"
  contaId: number
  arquivo: ArquivoEntrada
  userId: number
  observacao?: string | null
}): Promise<Anexo> {
  const tipo = contentTypeFor(params.arquivo.nome_arquivo)
  const corpo = await lerArquivo(params.arquivo)
  if (corpo.length === 0) throw new McpToolError("Arquivo vazio.")

  const key = `financeiro/${params.pasta}/${params.contaId}/${Date.now()}-${slug(params.arquivo.nome_arquivo)}`
  await s3().send(
    new PutObjectCommand({ Bucket: mustEnv("S3_BUCKET"), Key: key, Body: corpo, ContentType: tipo })
  )

  return {
    nome: params.arquivo.nome_arquivo,
    key,
    tipo,
    tamanho: corpo.length,
    enviado_em: new Date().toISOString(),
    enviado_por: params.userId,
    observacao: params.observacao ?? null,
  }
}

/** Lê `anexos` tolerando o formato antigo (texto solto). */
export function parseAnexos(raw: string | null | undefined): Anexo[] {
  if (!raw?.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Anexo[]) : []
  } catch {
    return [{ nome: raw.slice(0, 200), key: "", tipo: "legado", tamanho: 0, enviado_em: "", enviado_por: 0 }]
  }
}

export async function linkTemporario(key: string) {
  if (!key) return null
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: mustEnv("S3_BUCKET"), Key: key }), { expiresIn: 3600 })
}
