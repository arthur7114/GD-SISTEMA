// src/components/orcamento/OrcamentoPage.tsx
"use client"

import { useState, useEffect, useMemo, ChangeEvent, useRef, type ReactNode, type MouseEvent as ReactMouseEvent } from "react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import {
    Trash,
    Edit,
    Save,
    Calculator,
    Loader2,
    RotateCcw,
    Eye,
    EyeOff,
    ArrowUpRight,
    Copy,
    ChevronsUpDown,
    Pencil,
    AlertTriangle,
} from "lucide-react"
import { contarItens, linhaSemPreco, linhasSemPreco, resumoSemPreco } from "@/lib/orcamento/itens-sem-preco"
import { cn } from "@/lib/utils"
import {
    operationalListGhostButtonClass,
    operationalListIconButtonClass,
    operationalListMutedButtonClass,
    operationalListPrimaryButtonClass,
    operationalListShellClass,
    operationalListSubtlePanelClass,
    operationalListTableHeadCellClass,
    operationalListTableHeadClass,
    operationalListTableHeadRowClass,
    operationalListTableRowClass,
} from "@/components/ui/operational-list-styles"

import DadosPessoaisCard from "./DadosPessoaisCard"
import { FATOR_10X, FATOR_18X } from "@/app/orcamento/_utils/fatoresCartao"

import { Toaster, toast } from "sonner"

import { calcularMateriais } from "@/actions/calcular-materiais/calcularMateriais"
import type { MaterialCalculado } from "@/actions/calcular-materiais/calcularMateriais"
import { tipoObraDoProjeto, type Projeto } from "@/lib/estudio/motor"
import { precificarProjeto } from "@/lib/estudio/precificar"
import { EstudioPainel, PROJETO_INICIAL, type StatusLista } from "./estudio/EstudioPainel"

import CopyLinkButton from "@/components/ui/CopyLinkButton"

import { calcularTotais } from "@/actions/calculo_totais/calculo_totais"
import { gerarPDF, GerarPDFError } from "@/api/useGerarPDF"
import { logOrcamentoWebhook } from "@/api/useLogWebhook"
import {
    ApiRequestError,
    ConnectionLostError,
    isConnectionLost,
    isDuplicateTitleError,
    messageForOrcamentoFailure,
    parseExistente,
} from "@/lib/orcamento/save-errors"
import { sincronizarPrecosMadeira } from "@/lib/orcamento/madeira-price-sync"

import ClienteModal from "@/components/modals/ClienteModal"
import type { UpdateOrcamentoInput } from "@/actions/edit-orcamento-db/edit-orcamento-db"

import { PageLayout } from "@/components/ui/pageLayout"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Progress } from "@/components/ui/progress"
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
} from "@/components/ui/select"
import { ComboboxAdd } from "@/components/ui/comboboxAdd"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"

import {
    Command,
    CommandList,
    CommandItem,
    CommandEmpty,
    CommandGroup,
} from "@/components/ui/command"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"


import ModalSucessoProposta from "@/components/modals/ModalSucessoProposta"

import { aplicarFreteTelhasPorCidade } from "@/lib/regra-frete-telhas"
import { custoTelha, marcarMaisBaratas, selecionarFornecedor } from "@/lib/orcamento/telha-selection"

// ===========================================
//               CONSTANTES TELHAS
// ===========================================
const GRUPO_NATURAIS = ["super romana vermelha", "colonial", "americana vermelha"]
const GRUPO_RESINADAS = ["maxxi", "romana marfim", "americana marfim"]

type TileGroup = "naturais" | "resinadas" | null

function getTileGroup(nome: string): TileGroup {
    const n = nome.toLowerCase().trim()
    if (GRUPO_NATURAIS.some(x => n.includes(x))) return "naturais"
    if (GRUPO_RESINADAS.some(x => n.includes(x))) return "resinadas"
    return null
}

const GROUP_CONFIG = {
    naturais: { color: "bg-red-600", label: "Vermelha" },
    resinadas: { color: "bg-[#FFFFF0] border border-gray-300", label: "Marfim" }, // Ivory-ish
}


export type Material = {
    id: number
    nome: string
    componente: string
    quantidade: number
    preco: number
    tamanho?: string | number
    frete?: number
    fornecedorId?: number | null
    fornecedorNome?: string | null
    proposta?: boolean
    /** madeira: preço digitado à mão; a sincronização com o catálogo não mexe nele */
    precoManual?: boolean
}

type Categoria = "madeiras" | "materiaisGerais" | "telhas"

type MateriaisPorCategoria = {
    madeiras: Material[]
    materiaisGerais: Material[]
    telhas: Material[]
}
type TipoObra = { id: number; tipo_obra: string }

type Cidade = { id: number; nome: string }

type Dim = {
    largura: number
    comprimento: number
    larguraMaior: number
    larguraMenor: number
    comprimentoMaior: number
    comprimentoMenor: number
}

type Componente = { id: number; nome: string }
type Fornecedor = { id: number; nome: string; tipo?: string | null }

type LinksState = { slide?: string; pdf?: string }
type ClienteSearchResult = {
    id: number
    nome: string
    telefone: string | null
    bairro: string | null
    cidade_id: number | null
    cidade_nome: string | null
    cpf: string | null
}

export type InitialData = {
    id: number
    clienteId: number
    titulo: string
    cliente: { nome: string; telefone: string; bairro: string; cidade: string }
    parametros: {
        tipoObra: string
        largura?: number | null
        comprimento?: number | null
        larguraMaior?: number | null
        larguraMenor?: number | null
        comprimentoMaior?: number | null
        comprimentoMenor?: number | null
        /** Estúdio: desenho gravado com o orçamento. */
        projeto?: Projeto | null
    }
    materiais: MateriaisPorCategoria
    totais: {
        madeiras: number
        materiais: number
        comissao: number
        frete: number
        empresaPS: number
        empresaGD: number
    }
    telhaValores: Record<string, Pagto>
    links: { slide?: string; pdf?: string; slideUrl?: string | null; pdfUrl?: string | null }

    fornecedorId?: number | null
    fornecedorNome?: string | null
    observacoes?: string | null
    corStain?: string | null
}



type Catalogo = {
    madeiras: { nome: string; preco: number }[]
    materiaisGerais: { nome: string; preco: number }[]
    telhas: { nome: string; preco: number }[]
}


type BaseProps = {

    catalogo: Catalogo
    componentes: Componente[]
    tiposObra: TipoObra[]
    cidades: Cidade[]
    margemPadrao: number
}

type CreateProps = BaseProps & {
    mode?: "create"
    /** Estúdio: o desenho da coberta define tipo de obra, medidas e a lista. */
    estudio?: boolean
}


type EditProps = BaseProps & {
    mode: "edit"
    orcamentoId: number
    initialData: InitialData
}

type OrcamentoPageProps = CreateProps | EditProps

/** Estúdio: muda sempre que muda algo que define a lista de materiais. */
const chaveDoCalculo = (projeto: Projeto, fornecedorId: number | null, corStain: string) =>
    JSON.stringify([projeto, fornecedorId ?? null, corStain || ""])

/** Estúdio: título de seção numerado, no padrão das telas do Financeiro. */
function TituloSecao({ n, titulo, nota }: { n: number; titulo: string; nota?: ReactNode }) {
    return (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#393316] text-xs font-semibold tabular-nums text-[#faf3e0]">{n}</span>
            <h2 className="text-base font-semibold text-[#2c201b]">{titulo}</h2>
            {nota ? <span className="text-sm text-muted-foreground">{nota}</span> : null}
        </div>
    )
}

function SecaoEstudio({ n, titulo, nota, acoes, children }: { n: number; titulo: string; nota?: ReactNode; acoes?: ReactNode; children: ReactNode }) {
    return (
        <section className={cn(operationalListShellClass, "mt-4")}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe8dc] px-4 py-3">
                <TituloSecao n={n} titulo={titulo} nota={nota} />
                {acoes}
            </div>
            <div className="p-4">{children}</div>
        </section>
    )
}


/* ===================================================================
 *                              Helpers
 * =================================================================== */

type ApiErrorShape = {
    error: string
    code?: string
    step?: string
    details?: any
    requestId?: string
}

type Pagto = { pix: number; x10: number; x18: number }
type TotaisPayload = { madeiras: number; materiais: number; comissao: number; frete: number; empresaPS: number; empresaGD: number }

function normalizeTotais(totais?: Partial<TotaisPayload> | null): TotaisPayload {
    return {
        madeiras: totais?.madeiras ?? 0,
        materiais: totais?.materiais ?? 0,
        comissao: totais?.comissao ?? 0,
        frete: totais?.frete ?? 0,
        empresaPS: totais?.empresaPS ?? 0,
        empresaGD: totais?.empresaGD ?? 0,
    }
}

type SalvarPayload = {
    clienteId?: number

    cliente: { nome: string; telefone: string; bairro: string; cidade?: string | null }

    parametros: {
        tipoObra: string
        largura?: number | null
        comprimento?: number | null
        larguraMaior?: number | null
        larguraMenor?: number | null
        comprimentoMaior?: number | null
        comprimentoMenor?: number | null
    }
    materiais: {
        madeiras: {
            nome: string
            componente?: string
            quantidade: number
            preco: number
            tamanho?: number | string | null | undefined
            frete?: number | null | undefined
            precoManual?: boolean
        }[]
        materiaisGerais: { nome: string; quantidade: number; preco: number }[]
        telhas: { nome: string; quantidade: number; preco: number; frete?: number | null | undefined }[]
    }
    totais: TotaisPayload
    telhaValores: Record<string, Pagto>
    links?: { slideUrl: string | null; pdfUrl: string | null }
    titulo: string
    observacoes?: string | null
    fornecedorId?: number | null // NEW
    cor_stain?: string | null
}

/** Lista nomes para toast, truncando quando são muitos. */
function listar(nomes: string[], max = 8) {
    return nomes.slice(0, max).join(", ") + (nomes.length > max ? "…" : "")
}

async function postJSON<T>(url: string, data: unknown): Promise<T> {
    let r: Response
    try {
        r = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify(data),
        })
    } catch (err) {
        // fetch nativo estoura TypeError ("Failed to fetch") quando a resposta
        // não chega. A request pode ter sido processada pelo servidor.
        console.error("[API NETWORK]", { url, err })
        throw new ConnectionLostError(err)
    }

    const isJson = r.headers.get("content-type")?.includes("application/json")

    if (!r.ok) {
        let msg = `Falha ao salvar (${r.status})`
        let j: ApiErrorShape | undefined
        if (isJson) {
            try {
                j = (await r.json()) as ApiErrorShape
                if (j?.error) msg = j.error
                console.error("[API ERROR]", { url, status: r.status, ...j })
            } catch { }
        } else {
            try { msg = `Falha ao salvar (${r.status}): ${(await r.text()) || "Erro"}` } catch { }
        }
        throw new ApiRequestError(msg, {
            status: r.status,
            code: j?.code,
            step: j?.step,
            requestId: j?.requestId,
            existente: parseExistente(j?.details),
        })
    }

    try {
        return (isJson ? await r.json() : (null as unknown)) as T
    } catch (err) {
        // Resposta começou a chegar e o corpo morreu no meio: o servidor
        // concluiu, então vale o mesmo aviso da conexão interrompida.
        console.error("[API BODY]", { url, status: r.status, err })
        throw new ConnectionLostError(err)
    }
}


async function putJSON<T>(url: string, data: unknown): Promise<T> {
    let r: Response
    try {
        r = await fetch(url, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify(data),
        })
    } catch (err) {
        console.error("[API NETWORK]", { url, err })
        throw new ConnectionLostError(err)
    }

    const isJson = r.headers.get("content-type")?.includes("application/json")

    if (!r.ok) {
        let extra = ""
        if (isJson) {
            try {
                const j = (await r.json()) as ApiErrorShape
                const parts = [
                    j?.error,
                    j?.code ? `(${j.code})` : "",
                    j?.step ? `@${j.step}` : "",
                    j?.requestId ? `id:${j.requestId}` : "",
                ].filter(Boolean)
                extra = parts.length ? `: ${parts.join(" ")}` : ""
                console.error("[API ERROR]", { url, status: r.status, ...j })
            } catch { }
        } else {
            try { extra = `: ${await r.text()}` } catch { }
        }
        throw new Error(`Falha ao salvar (${r.status})${extra}`)
    }

    return (isJson ? r.json() : (null as unknown)) as Promise<T>
}

async function getFornecedores(): Promise<Fornecedor[]> {
    const r = await fetch("/api/fornecedores", { cache: "no-store" })
    if (!r.ok) throw new Error("Falha ao listar fornecedores")
    return r.json()
}

async function getMadeirasByFornecedor(fornecedorId: number): Promise<Array<{ nome: string; preco: number }>> {
    const r = await fetch(`/api/materiais?fornecedorId=${fornecedorId}`, { cache: "no-store" })
    if (!r.ok) throw new Error("Falha ao listar madeiras do fornecedor")
    const rows: Array<{ id: number; descricao: string; preco_unitario: number }> = await r.json()
    return rows
        .map(r => ({ nome: r.descricao, preco: Number(r.preco_unitario ?? 0) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
const ORCAMENTOS_ENDPOINT = "/api/Orcamentos"

const updateOrcamentoAPI = (id: number, payload: UpdateOrcamentoInput) =>
    putJSON<{ ok: true }>(`${ORCAMENTOS_ENDPOINT}/${id}`, payload).then(() => true)

const salvarOrcamentoAPI = (payload: SalvarPayload) =>
    postJSON<{ id: number }>(ORCAMENTOS_ENDPOINT, payload).then(r => r.id)

const salvarRascunhoAPI = (payload: SalvarPayload) =>
    postJSON<{ id: number }>(`${ORCAMENTOS_ENDPOINT}/rascunho`, payload).then(r => r.id)

const gerarPropostaAPI = (payload: SalvarPayload) =>
    postJSON<{ id: number; links: { slideUrl: string; pdfUrl: string }; requestId?: string }>(
        `${ORCAMENTOS_ENDPOINT}/gerar-proposta`,
        payload
    )

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function buscarClientes(by: "name" | "phone", q: string, limit = 10): Promise<ClienteSearchResult[]> {
    const url = `/api/clientes/search?by=${by}&q=${encodeURIComponent(q)}&limit=${limit}`
    const r = await fetch(url, { cache: "no-store" })
    if (!r.ok) throw new Error("Falha na busca de clientes")
    return r.json()
}


async function findClienteByNomeExato(nome: string): Promise<ClienteSearchResult | null> {
    const list = await buscarClientes("name", nome, 10)
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")
    const alvo = norm(nome)
    return list.find(c => norm(c.nome ?? "") === alvo) ?? null
}

async function criarOuAssociarCliente(
    form: { nome: string; telefone: string; bairro: string; cidade: string },
    cidades: { id: number; nome: string }[],
): Promise<{ id: number; associado: boolean }> {
    const nome = form.nome.trim()
    if (!nome) throw new Error("Informe o nome do cliente.")
    const cidadeId = cidades.find(c => c.nome === form.cidade)?.id ?? null
    const telefoneRaw = form.telefone?.replace(/\D/g, "") || null
    const bairro = form.bairro?.trim() || null

    const r = await fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, telefone: telefoneRaw, bairro, cidade_id: cidadeId }),
    })

    if (r.status === 201) {
        const j = await r.json()
        return { id: Number(j?.id), associado: false }
    }

    if (r.status === 409) {

        const encontrado = await findClienteByNomeExato(nome)
        if (encontrado?.id) return { id: encontrado.id, associado: true }


        try {
            const j = await r.json()
            if (j?.id) return { id: Number(j.id), associado: true }
        } catch { }

        throw new Error("Cliente já existe.")
    }

    let msg = `Falha ao cadastrar cliente (${r.status})`
    try {
        const j = await r.json()
        if (j?.error) msg = j.error
    } catch { }
    throw new Error(msg)
}

async function editarCliente(
    id: number,
    form: { nome: string; telefone: string; bairro: string; cidade: string },
    cidades: { id: number; nome: string }[],
): Promise<{ id: number }> {
    const nome = form.nome.trim()
    if (!nome) throw new Error("Informe o nome do cliente.")
    const cidadeId = cidades.find(c => c.nome === form.cidade)?.id ?? null
    const telefoneRaw = form.telefone?.replace(/\D/g, "") || null
    const bairro = form.bairro?.trim() || null

    const r = await fetch(`/api/clientes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, telefone: telefoneRaw, bairro, cidade_id: cidadeId }),
    })

    if (r.status === 200) {
        const j = await r.json()
        return { id: Number(j?.id ?? id) }
    }

    if (r.status === 409) {
        let msg = "Já existe cliente com este nome."
        try {
            const j = await r.json()
            msg = j?.error || msg
        } catch { }
        throw new Error(msg)
    }

    let msg = `Falha ao atualizar cliente (${r.status})`
    try {
        const j = await r.json()
        if (j?.error) msg = j.error
    } catch { }
    throw new Error(msg)
}



const TIPO_OBRA_STYLE_BY_ID: Record<number, { item: string; trigger: string }> = {
    9: { // Caramanchão de 15 → amarelo suave
        item: "bg-yellow-400/30 hover:bg-yellow-400/40 data-[highlighted]:bg-yellow-400/40 data-[state=checked]:bg-yellow-400/50",
        trigger: "bg-yellow-400/30",
    },
    5: { // Linha na parede de 15
        item: "bg-sky-600/30 hover:bg-sky-600/40 data-[highlighted]:bg-sky-600/40 data-[state=checked]:bg-sky-600/50",
        trigger: "bg-sky-600/30",
    },
    3: { // Pontalete de 15
        item: "bg-emerald-600/30 hover:bg-emerald-600/40 data-[highlighted]:bg-emerald-600/40 data-[state=checked]:bg-emerald-600/50",
        trigger: "bg-emerald-600/30",
    },
    13: { // Cobertura em L
        item: "bg-pink-600/30 hover:bg-pink-600/40 data-[highlighted]:bg-pink-600/40 data-[state=checked]:bg-pink-600/50",
        trigger: "bg-pink-600/30",
    },
}

const styleForItemId = (id: number) => TIPO_OBRA_STYLE_BY_ID[id]?.item ?? ""
const styleForTriggerId = (id?: number | null) =>
    id ? TIPO_OBRA_STYLE_BY_ID[id]?.trigger ?? "" : ""




const FIELD_IDS = {
    nome: "inp-nome",
    telefone: "inp-telefone",
    cidade: "inp-cidade",
    bairro: "inp-bairro",
    tipoObra: "inp-tipo-obra",
    largura: "inp-largura",
    comprimento: "inp-comprimento",
    larguraMaior: "inp-largura-maior",
    larguraMenor: "inp-largura-menor",
    comprimentoMaior: "inp-comprimento-maior",
    comprimentoMenor: "inp-comprimento-menor",
    fornecedor: "inp-fornecedor",
    corStain: "inp-cor-stain",
    madeiras: "tbl-madeiras",
    cadastrarCliente: "btn-cadastrar-cliente",
} as const
type FieldKey = keyof typeof FIELD_IDS


const scrollToField = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "center" })
        ; (el as HTMLInputElement).focus?.()
    el.classList.add("ring", "ring-amber-400", "ring-offset-2")
    setTimeout(() => el.classList.remove("ring", "ring-amber-400", "ring-offset-2"), 1600)
}

type ValidateResult = { ok: true } | { ok: false; missing: FieldKey; msg: string }

const validateCalcular = (
    _form: { nome: string; telefone: string; cidade?: string | null; bairro?: string | null },
    tipoObra: string | null,
    isCobertaL: boolean,
    dim: Dim,
): ValidateResult => {
    if (!tipoObra?.trim()) return { ok: false, missing: "tipoObra", msg: "Selecione o tipo de obra para calcular." }

    // aponta para a medida que falta, não para o tipo de obra
    if (isCobertaL) {
        const falta = (["larguraMaior", "comprimentoMaior", "larguraMenor", "comprimentoMenor"] as const).find(k => !dim[k])
        if (falta) {
            return { ok: false, missing: falta, msg: "Informe Largura/Comprimento MAIOR e MENOR para Coberta em L." }
        }
    } else {
        const falta = (["largura", "comprimento"] as const).find(k => !dim[k])
        if (falta) {
            return { ok: false, missing: falta, msg: "Informe largura e comprimento para calcular." }
        }
    }

    return { ok: true }
}


// validar pré-modal de Gerar Proposta (Etapa 1 + Etapa 2)
const validatePreGerar = (
    form: { nome: string; telefone: string; cidade?: string | null; bairro?: string | null },
    tipoObra: string | null,
    materiais: { madeiras: any[] },
): ValidateResult => {
    if (!form.nome?.trim()) return { ok: false, missing: "nome", msg: "Preencha o nome do cliente." }
    if (!form.telefone?.trim()) return { ok: false, missing: "telefone", msg: "Informe o telefone do cliente." }
    if (!form.cidade?.trim()) return { ok: false, missing: "cidade", msg: "Selecione a cidade do cliente." }
    if (!form.bairro?.trim()) return { ok: false, missing: "bairro", msg: "Informe o bairro do cliente." }
    if (!tipoObra?.trim()) return { ok: false, missing: "tipoObra", msg: "Selecione o tipo de obra." }
    if (!materiais.madeiras?.length)
        return { ok: false, missing: "madeiras", msg: "Adicione ao menos uma madeira." }
    return { ok: true }
}

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase()

const normalizeHuman = (s: string) =>
    normalize(s)
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "") // remove acentos

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const formatBR = (v: number) => BRL.format(Number.isFinite(v) ? v : 0)

// De número -> string editável (sem milhar, com vírgula decimal)
const toEditable = (n: number): string => {
    if (!Number.isFinite(n)) return ""
    // 2 casas, vírgula como decimal
    return n.toFixed(2).replace(".", ",")
}

// De string editável -> número (aceita só dígitos e vírgula)
const parseEditable = (s: string): number => {
    if (!s) return 0
    const only = s.replace(/[^\d,]/g, "")      // mantém dígitos e vírgula
    const normalized = only.replace(",", ".")  // troca vírgula por ponto
    const n = Number(normalized)
    return Number.isFinite(n) ? n : 0
}


const formatPhone = (raw: string) => {
    const d = raw.replace(/\D/g, "").slice(0, 11)
    if (d.length <= 2) return `(${d}`
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

const toPos = (s?: string | number): number => {
    if (typeof s === "number") return Math.max(0, s)
    if (s == null || s === "") return 0
    const n = parseFloat(String(s).replace(",", "."))
    return Number.isFinite(n) ? Math.max(0, n) : 0
}

// Tamanho como aparece na tela: "4,0" vindo do cálculo, 4.5 (número) → "4,5"
const formatTamanho = (t?: string | number | null): string =>
    t == null || t === "" ? "" : String(t).replace(".", ",")

const CATEGORIA_LABEL: Record<Categoria, string> = {
    madeiras: "Madeiras",
    materiaisGerais: "Materiais Gerais",
    telhas: "Telhas",
}

// Nome da linha para leitor de tela: "Travessa, Linha 11,5cm" (madeira),
// "Telha Colonial, Fornecedor X" (telha) ou só a descrição (material).
const rotuloLinha = (cat: Categoria, m: Pick<Material, "nome" | "componente" | "fornecedorNome">): string => {
    const partes = cat === "madeiras" ? [m.componente, m.nome] : cat === "telhas" ? [m.nome, m.fornecedorNome] : [m.nome]
    return partes.map(p => (p ?? "").trim()).filter(Boolean).join(", ") || "linha sem item"
}

// id do campo de preço da linha em edição (o "Voltar e digitar o preço" foca nele)
const idCampoPreco = (cat: Categoria, id: number) => `preco-${cat}-${String(id).replace(/[^\w-]/g, "-")}`

// Nome da coluna dentro da célula: só aparece quando a tabela vira cartão
function RotuloCelula({ children }: { children: ReactNode }) {
    return <span className="mb-0.5 block text-xs font-normal text-muted-foreground @2xl:hidden">{children}</span>
}



const makePagto = (totalGeral: number, extra: number): Pagto => {
    const base = totalGeral + extra
    const pix = Math.ceil(base / 100) * 100
    return {
        pix,
        x10: Math.ceil((pix * FATOR_10X) / 10),
        x18: Math.ceil((pix * FATOR_18X) / 18),
    }
}

const calcTelhaValores = (
    telhasArr: {
        id: number
        nome: string
        componente: string
        quantidade: number
        preco: number
        tamanho?: string | number
        frete?: number
        proposta?: boolean
    }[],
    totalGeral: number,
): Record<string, Pagto> => {
    // Soma “extra” por NOME exato da telha (Etapa 2), só considerando a linha marcada na proposta
    const grupos = new Map<string, number>()
    for (const t of telhasArr) {
        if (t.proposta === false) continue
        const nome = (t.nome ?? "").trim()
        if (!nome) continue
        const extra = (t.quantidade * t.preco) + (t.frete ?? 0)
        grupos.set(nome, (grupos.get(nome) ?? 0) + extra)
    }

    const out: Record<string, Pagto> = {}
        ;[...grupos.entries()]
            .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
            .forEach(([nome, extra]) => {
                out[nome] = makePagto(totalGeral, extra)
            })
    return out
}



/* ===================================================================
 *                            Componente
 * =================================================================== */
export default function OrcamentoPage(props: OrcamentoPageProps) {

    const router = useRouter()

    const { data: session } = useSession()
    const currentUserId = session?.user?.id ? Number(session.user.id) : -1

    const usuarioLog = {
        id: session?.user?.id ?? null,
        nome: session?.user?.name ?? null,
        email: session?.user?.email ?? null,
    }


    const isEdit = props.mode === "edit"
    // Orçamento que nasceu no estúdio reabre no estúdio, com o desenho gravado.
    const estudio = props.mode === "edit" ? Boolean(props.initialData.parametros.projeto) : Boolean(props.estudio)

    // props comuns (existem em ambos os ramos)
    const {
        catalogo: catalogoProp,
        componentes: componentesProp,
        tiposObra: tiposObraProp,
        cidades: cidadesProp,
    } = props

    // somente no edit — agora com narrowing do TypeScript
    let orcamentoId: number | undefined
    let initialData: InitialData | undefined
    if (props.mode === "edit") {
        orcamentoId = props.orcamentoId
        initialData = props.initialData
    }

    const [isSavingClient, setIsSavingClient] = useState(false)

    const [clienteModalOpen, setClienteModalOpen] = useState(false)
    const [clienteModalMode, setClienteModalMode] = useState<"create" | "edit">("create")
    const [clienteModalClienteId, setClienteModalClienteId] = useState<number | null>(null)
    const [clienteModalPrefill, setClienteModalPrefill] = useState<{
        nome?: string
        telefone?: string
        bairro?: string
        cidade?: string
    }>({})


    // (opcional) manter uma variável mode se você usa em outros lugares
    const mode: "create" | "edit" = isEdit ? "edit" : "create"



    // reseta Selects quando limpa
    const [cityResetKey, setCityResetKey] = useState(0)
    const [obraResetKey, setObraResetKey] = useState(0)
    const [observacoes, setObservacoes] = useState<string>("")
    const [corStain, setCorStain] = useState<string>("")


    const [hydrated, setHydrated] = useState(false)


    /* ---------------------- Flags/Loaders/Modal ---------------------- */
    const [loadingCalc, setLoadingCalc] = useState(false)
    const [loadingPDF, setLoadingPDF] = useState(false)
    const [loadingSave, setLoadingSave] = useState(false)
    const [hideTotals, setHideTotals] = useState(false)
    const [modalSucessoAberto, setModalSucessoAberto] = useState(false)

    /* --------------------------- Catálogos --------------------------- */
    const [catalogo, setCatalogo] = useState<{
        // madeiras agora vêm por fornecedor → usamos 'catalogoMadeiras'
        madeiras: { nome: string; preco: number }[]
        materiaisGerais: { nome: string; preco: number }[]
        telhas: { nome: string; preco: number }[]
    }>({ madeiras: [], materiaisGerais: [], telhas: [] })

    // catálogo dinâmico para MADEIRAS, guardado junto do fornecedor a que pertence
    const [catalogoMadeirasDe, setCatalogoMadeirasDe] = useState<{
        fornecedorId: number
        itens: { nome: string; preco: number }[]
    } | null>(null)

    const [componentes, setComponentes] = useState<Componente[]>([])
    const [tiposObra, setTiposObra] = useState<TipoObra[]>([])
    const [cidades, setCidades] = useState<Cidade[]>([])

    // fornecedores (lista + seleção)
    const [fornecedores, setFornecedores] = useState<Fornecedor[]>([])
    const [fornecedorSel, setFornecedorSel] = useState<number | null>(null)
    const fornecedorSelObj = useMemo(
        () => fornecedores.find(f => f.id === fornecedorSel) || null,
        [fornecedores, fornecedorSel]
    )

    // Só vale o catálogo do fornecedor selecionado agora: logo depois da troca,
    // enquanto o novo não chega, a lista fica vazia em vez de mostrar o anterior.
    const catalogoMadeiras = useMemo(
        () => (catalogoMadeirasDe && catalogoMadeirasDe.fornecedorId === fornecedorSel ? catalogoMadeirasDe.itens : []),
        [catalogoMadeirasDe, fornecedorSel]
    )

    useEffect(() => {
        // materiais gerais e telhas continuam vindos por props
        setCatalogo({
            madeiras: [], // ignorado (usamos catalogoMadeiras)
            materiaisGerais: catalogoProp?.materiaisGerais ?? [],
            telhas: catalogoProp?.telhas ?? [],
        })
        setComponentes(componentesProp ?? [])
        setTiposObra(tiposObraProp ?? [])
        setCidades(cidadesProp ?? [])
    }, [catalogoProp, componentesProp, tiposObraProp, cidadesProp])

    // carregar fornecedores SEM seleção inicial: orçamento novo começa sem
    // fornecedor para ninguém orçar com a madeireira do orçamento anterior sem
    // perceber (antes ela vinha de "gd.fornecedorSelecionado", global). No create
    // o fornecedor só volta pelo rascunho DESTE orçamento (ver Draft); no edit,
    // pelo orçamento salvo.
    useEffect(() => {
        ; (async () => {
            try {
                // Filter suppliers for "madeira" type (case-insensitive)
                const lista = await getFornecedores()
                // Sort by name for better UX
                lista.sort((a, b) => a.nome.localeCompare(b.nome))
                setFornecedores(lista)

                if (!isEdit) {
                    try { localStorage.removeItem("gd.fornecedorSelecionado") } catch { }
                    // rascunho apontando para fornecedor que não existe mais volta a "Selecione"
                    setFornecedorSel(sel => (sel != null && !lista.some(f => f.id === sel) ? null : sel))
                }
            } catch (e: any) {
                toast.error(e?.message ?? "Falha ao carregar fornecedores")
            }
        })()
    }, [isEdit])

    useEffect(() => {
        if (!isEdit) return
        const id = Number(initialData?.fornecedorId)
        if (Number.isFinite(id) && fornecedores.length && fornecedores.some(f => f.id === id)) {
            setFornecedorSel(id)
        }
    }, [isEdit, initialData?.fornecedorId, fornecedores])




    // ao trocar fornecedor → limpa o catálogo e busca o do novo (sem gravar em
    // localStorage). Antes a sincronização abaixo rodava com o catálogo do
    // fornecedor anterior e avisava "não encontrado" para item que o novo tem.
    useEffect(() => {
        setCatalogoMadeirasDe(null)
        if (!fornecedorSel) return
        let ativo = true
            ; (async () => {
                try {
                    const itens = await getMadeirasByFornecedor(fornecedorSel)
                    // resposta de um fornecedor que já não é o selecionado: descarta
                    if (ativo) setCatalogoMadeirasDe({ fornecedorId: fornecedorSel, itens })
                } catch (e: any) {
                    if (ativo) toast.error(e?.message ?? "Falha ao listar madeiras do fornecedor")
                }
            })()
        return () => { ativo = false }
    }, [fornecedorSel])


    // ATUALIZAR preços na tabela de MADEIRAS quando chega o catálogo do fornecedor
    // selecionado. O aviso de item sem preço é a faixa acima da tabela; o toast
    // só diz o resultado e não fica verde se sobrou linha sem preço.
    useEffect(() => {
        if (!fornecedorSel || catalogoMadeirasDe?.fornecedorId !== fornecedorSel) return
        if (!materiais.madeiras.length) return

        const { itens: atualizadas, atualizados, zerados, preservados } =
            sincronizarPrecosMadeira(materiais.madeiras, catalogoMadeirasDe.itens)

        if (atualizados + zerados > 0) {
            setMateriais(prev => ({ ...prev, madeiras: atualizadas }))

            // só mexe no input aberto se a própria linha em edição mudou de preço,
            // para não apagar o que o usuário está digitando
            if (edit?.cat === "madeiras") {
                const antes = materiais.madeiras.find(m => m.id === edit.id)
                const depois = atualizadas.find(m => m.id === edit.id)
                if (antes && depois && antes.preco !== depois.preco) {
                    setEditData(d => ({ ...d, preco: depois.preco }))
                }
            }

            const semPreco = linhasSemPreco(atualizadas).length
            if (semPreco > 0) {
                toast([
                    atualizados > 0 ? `Preços de madeiras atualizados (${atualizados})` : null,
                    `${contarItens(semPreco)} sem preço${fornecedorSelObj ? ` na ${fornecedorSelObj.nome}` : ""}`,
                ].filter(Boolean).join("; "))
            } else {
                toast.success(`Preços de madeiras atualizados (${atualizados})`)
            }
        }

        if (preservados.length) {
            toast.info(`Preço manual mantido (não atualizado pela tabela): ${listar(preservados)}`)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fornecedorSel, catalogoMadeirasDe])




    // refs para detectar clique fora dos dropdowns (Nome/Telefone)
    const nomeBoxRef = useRef<HTMLDivElement | null>(null)
    const telBoxRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        const onPointerDown = (e: PointerEvent) => {
            const t = e.target as Node
            // fecha Nome se clicar fora
            if (nomeBoxRef.current && !nomeBoxRef.current.contains(t)) {
                setQNome("")
                setResNome([])
            }
            // fecha Telefone se clicar fora
            if (telBoxRef.current && !telBoxRef.current.contains(t)) {
                setQTel("")
                setResTel([])
            }
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setQNome(""); setResNome([])
                setQTel(""); setResTel([])
            }
        }
        document.addEventListener("pointerdown", onPointerDown, true)
        window.addEventListener("keydown", onKey)
        return () => {
            document.removeEventListener("pointerdown", onPointerDown, true)
            window.removeEventListener("keydown", onKey)
        }
    }, [])



    /* ---------------------- Estado principal (Etapas) ---------------------- */
    const [titulo, setTitulo] = useState("")
    const [showModal, setShowModal] = useState(false)
    const [modalMode, setModalMode] = useState<"salvar" | "gerar" | "salvar_copia" | null>(null)
    const [tituloTemporario, setTituloTemporario] = useState("")

    // estado do formulário (Etapa 1)
    const [form, setForm] = useState({ nome: "", telefone: "", cidade: "", bairro: "" })
    const [tipoObra, setTipoObra] = useState<string | null>(null)

    // ——— Cliente associado ao orçamento ———
    const [clienteId, setClienteId] = useState<number | null>(null)
    // snapshot (pra futura lógica de “Editar cliente” quando sujar nome/telefone/cidade/bairro)
    const [clienteSnap, setClienteSnap] = useState({ nome: "", telefone: "", cidade: "", bairro: "" })
    const clienteDirty = useMemo(() => {
        const telA = (form.telefone || "").replace(/\D/g, "")
        const telB = (clienteSnap.telefone || "").replace(/\D/g, "")
        return (
            normalizeHuman(form.nome) !== normalizeHuman(clienteSnap.nome) ||
            telA !== telB ||
            normalizeHuman(form.cidade) !== normalizeHuman(clienteSnap.cidade) ||
            normalize(form.bairro) !== normalize(clienteSnap.bairro)
        )
    }, [form, clienteSnap])


    const ensureClienteAssociado = (): boolean => {
        if (clienteId == null) {
            toast.error("Selecione ou cadastre um cliente antes de continuar.")
            const el = document.getElementById(FIELD_IDS.cadastrarCliente) || document.getElementById(FIELD_IDS.nome)
            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "center" })
                    ; (el as HTMLInputElement).focus?.()
            }
            return false
        }
        return true
    }

    const buildClienteLog = () => ({
        id: clienteId ?? undefined,
        nome: form.nome,
        telefone: form.telefone,
        bairro: form.bairro,
        cidade: form.cidade,
    })



    // ------ Autocomplete states (Nome / Telefone) ------
    const [qNome, setQNome] = useState("")
    const [loadingNome, setLoadingNome] = useState(false)
    const [resNome, setResNome] = useState<ClienteSearchResult[]>([])

    const [qTel, setQTel] = useState("")
    const [loadingTel, setLoadingTel] = useState(false)
    const [resTel, setResTel] = useState<ClienteSearchResult[]>([])

    // fetch debounced (Nome)
    useEffect(() => {
        const q = qNome.trim()
        let active = true
        const t = setTimeout(async () => {
            try {
                if (q.length < 2) { setResNome([]); return }
                setLoadingNome(true)
                const data = await buscarClientes("name", q, 10)
                if (active) setResNome(data)
            } catch (e: any) {
                console.error(e)
            } finally {
                setLoadingNome(false)
            }
        }, 300)
        return () => { active = false; clearTimeout(t) }
    }, [qNome])

    // fetch debounced (Telefone)
    useEffect(() => {
        const q = qTel.replace(/\D/g, "")
        let active = true
        const t = setTimeout(async () => {
            try {
                if (q.length < 3) { setResTel([]); return }
                setLoadingTel(true)
                const data = await buscarClientes("phone", q, 10)
                if (active) setResTel(data)
            } catch (e: any) {
                console.error(e)
            } finally {
                setLoadingTel(false)
            }
        }, 300)
        return () => { active = false; clearTimeout(t) }
    }, [qTel])


    const onPickCliente = (c: ClienteSearchResult) => {
        const nome = c.nome ?? ""
        const telefone = c.telefone ? formatPhone(c.telefone) : ""
        const cidade = c.cidade_nome ?? ""
        const bairro = c.bairro ?? ""
        setClienteId(c.id)
        setForm({ nome, telefone, cidade, bairro })
        const snap = { nome, telefone, cidade, bairro }
        setClienteSnap(snap)
        toast.success("Cliente associado.")
    }

    const openClienteModalCreate = () => {
        setClienteModalMode("create")
        setClienteModalClienteId(null)
        setClienteModalPrefill({
            nome: form.nome,
            telefone: form.telefone,
            bairro: form.bairro,
            cidade: form.cidade,
        })
        setClienteModalOpen(true)
    }

    const openClienteModalEdit = () => {
        if (!clienteId) {
            toast.error("Selecione um cliente para editar.")
            return
        }
        setClienteModalMode("edit")
        setClienteModalClienteId(clienteId)
        setClienteModalPrefill({})
        setClienteModalOpen(true)
    }

    const onClienteSaved = (c: {
        id: number
        nome: string
        telefone: string | null
        bairro: string | null
        cidade_nome: string | null
    }) => {
        const nome = c.nome ?? ""
        const telefone = c.telefone ? formatPhone(c.telefone) : ""
        const cidade = c.cidade_nome ?? ""
        const bairro = c.bairro ?? ""

        setClienteId(Number(c.id))
        setForm({ nome, telefone, cidade, bairro })

        const snap = { nome, telefone, cidade, bairro }
        setClienteSnap(snap)

        localStorage.setItem("orcamento.clienteId", String(Number(c.id)))
        localStorage.setItem("orcamento.clienteSnap", JSON.stringify(snap))

        toast.success(clienteModalMode === "edit" ? "Cliente atualizado com sucesso!" : "Cliente cadastrado com sucesso!")
        setClienteModalOpen(false)
    }





    const selectedTipoId =
        tiposObra.find((x) => x.tipo_obra === (tipoObra ?? ""))?.id ?? null

    const normalizeRoofType = (s: string | null | undefined) =>
        (s ?? "").replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim().toLowerCase()

    const isCobertaL = normalizeRoofType(tipoObra).startsWith("coberta em l")


    const [dim, setDim] = useState<Dim>({
        largura: 0,
        comprimento: 0,
        larguraMaior: 0,
        larguraMenor: 0,
        comprimentoMaior: 0,
        comprimentoMenor: 0,
    })

    const [materiais, setMateriais] = useState<MateriaisPorCategoria>({
        madeiras: [],
        materiaisGerais: [],
        telhas: [],
    })

    // Estúdio: o projeto desenhado e o retrato dele na hora do último cálculo.
    const [projeto, setProjeto] = useState<Projeto>({ ...PROJETO_INICIAL })
    // Retrato de tudo o que define a lista (desenho, fornecedor e stain) no último cálculo.
    const [projetoCalculado, setProjetoCalculado] = useState<string | null>(null)
    const [chaveFalhou, setChaveFalhou] = useState<string | null>(null)

    // Derivado da tabela, por linha: some sozinho quando alguém digita o preço.
    // Alimenta a faixa de cada tabela, o aviso da Etapa 3 e a confirmação do
    // "Gerar Proposta" (telha desmarcada não conta: não vai para a proposta).
    const semPrecoPorCategoria = useMemo(
        () => ({
            madeiras: linhasSemPreco(materiais.madeiras),
            materiaisGerais: linhasSemPreco(materiais.materiaisGerais),
            telhas: linhasSemPreco(materiais.telhas),
        }),
        [materiais]
    )
    const categoriasSemPreco = (Object.keys(semPrecoPorCategoria) as Categoria[])
        .filter(c => semPrecoPorCategoria[c].length > 0)
    const totalSemPreco = categoriasSemPreco.reduce((s, c) => s + semPrecoPorCategoria[c].length, 0)

    // "Sem preço na EPAU Massaranduba": no edit o nome pode chegar antes da lista
    const fornecedorNome =
        fornecedorSelObj?.nome
        ?? (isEdit && Number(initialData?.fornecedorId) === fornecedorSel ? initialData?.fornecedorNome ?? null : null)

    // —— Etapa 4 / Geração —— //
    const [links, setLinks] = useState<LinksState>({})
    const [tituloConfirmado, setTituloConfirmado] = useState(false)
    const [tituloSnap, setTituloSnap] = useState("") // título confirmado (normalizado)
    const [autoTituloSnap, setAutoTituloSnap] = useState("") // autoTítulo confirmado (normalizado)

    /* ----------------------------- Progresso ----------------------------- */
    const progEtapa1 = (Object.values(form).filter(v => v.trim()).length / 4) * 33
    const progEtapa2 = materiais.madeiras.length ? 34 : 0
    const progresso = Math.round(progEtapa1 + (tipoObra ? 33 : 0) + progEtapa2)

    const copyLink = async (value: string, label: string) => {
        if (!value?.trim()) return
        try {
            await navigator.clipboard.writeText(value)
            toast.success(`Link de ${label} copiado!`)
        } catch (e) {
            toast.error(`Não foi possível copiar o link de ${label}.`)
            console.error(e)
        }
    }

    /* ===================================================================
     *                    HIDRATAÇÃO inicial (modo EDIT)
     * =================================================================== */
    useEffect(() => {
        if (!isEdit || !initialData) return

        const slide = initialData.links.slide ?? initialData.links.slideUrl ?? undefined
        const pdf = initialData.links.pdf ?? initialData.links.pdfUrl ?? undefined

        // Campos do cliente (formatar telefone p/ UI)
        const nome = initialData.cliente.nome ?? ""
        const telefone = formatPhone(initialData.cliente.telefone ?? "")
        const bairro = initialData.cliente.bairro ?? ""
        const cidade = initialData.cliente.cidade ?? ""

        setTitulo(initialData.titulo ?? "")
        setForm({ nome, telefone, bairro, cidade })

        // Associação ao entrar no editar
        setClienteId(initialData.clienteId ?? null)
        const snap = { nome, telefone, cidade, bairro }
        setClienteSnap(snap)

        // Persistência leve para refresh
        localStorage.setItem("orcamento.clienteId", String(initialData.clienteId ?? ""))
        localStorage.setItem("orcamento.clienteSnap", JSON.stringify(snap))

        setTipoObra(initialData.parametros.tipoObra ?? null)
        setDim(prev => ({
            ...prev,
            largura: Number(initialData.parametros.largura ?? 0),
            comprimento: Number(initialData.parametros.comprimento ?? 0),
            larguraMaior: Number(initialData.parametros.larguraMaior ?? 0),
            larguraMenor: Number(initialData.parametros.larguraMenor ?? 0),
            comprimentoMaior: Number(initialData.parametros.comprimentoMaior ?? 0),
            comprimentoMenor: Number(initialData.parametros.comprimentoMenor ?? 0),
        }))

        // A lista salva é a do desenho salvo: nada de aviso de "desenho mudou" ao abrir.
        const projetoSalvo = initialData.parametros.projeto
        if (projetoSalvo) {
            const fornecedorSalvo = Number(initialData.fornecedorId)
            setProjeto(projetoSalvo)
            setProjetoCalculado(chaveDoCalculo(
                projetoSalvo,
                initialData.fornecedorId != null && Number.isFinite(fornecedorSalvo) ? fornecedorSalvo : null,
                initialData.corStain ?? "",
            ))
        }

        setMateriais(initialData.materiais)
        setTotEdit(normalizeTotais(initialData.totais))
        setTelhaValores({ ...initialData.telhaValores })
        setLinks({ slide, pdf })

        setTituloConfirmado(false)
        setTituloSnap("")
        setAutoTituloSnap("")

        // Pré-seleção do fornecedor (corrige string vs number)
        const fornecedorIdNorm =
            initialData.fornecedorId != null ? Number(initialData.fornecedorId) : null
        setFornecedorSel(
            Number.isFinite(fornecedorIdNorm as any) ? (fornecedorIdNorm as number) : null
        )

        setObservacoes((initialData?.observacoes ?? "") || "")
        setCorStain((initialData?.corStain ?? "") || "")

        setHydrated(true)
    }, [isEdit, initialData])



    /* ===================================================================
     *                         Handlers (Etapa 1)
     * =================================================================== */
    const resetTotais = () => {
        try {
            // Recalcula APENAS o que é derivado das tabelas (madeiras e materiais)
            const madeirasSubtotal = subtotalMadeiras(materiais.madeiras)
            const materiaisSubtotal = subtotalGeral(materiais.materiaisGerais)

            // Atualiza totEdit de forma imutável e, em seguida, recalcula Telhas – valores fixos
            setTotEdit(prev => {
                const next = {
                    ...prev,
                    madeiras: madeirasSubtotal,
                    materiais: materiaisSubtotal,
                    // NÃO mexe em: comissao, frete, empresaPS, empresaGD
                }

                const nextSoma = Object.values(next).reduce((s, v) => s + v, 0)
                setTelhaValores(calcTelhaValores(materiais.telhas, nextSoma))



                return next
            })

            toast.success("Totais recalculados a partir das tabelas (reset suave).")
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Erro ao recalcular valores."
            toast.error(msg)
            console.error(err)
        }
    }



    const onFormChange = (e: ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target
        setForm(prev => ({ ...prev, [name]: name === "telefone" ? formatPhone(value) : value }))
    }

    const gerarTituloAutomatico = () => {
        const sanitize = (text: string) => text.trim().replace(/\s+/g, " ").replace(/,/g, "")
        const nome = sanitize(form.nome)
        const obra = sanitize(tipoObra ?? "")
        if (!nome && !obra) return ""
        if (nome && obra) return `${nome} - ${obra}`
        return nome || obra
    }


    const STORAGE_KEY = estudio ? "orcamento-draft-estudio" : "orcamento-draft"

    const clearAll = () => {
        setForm({ nome: "", telefone: "", cidade: "", bairro: "" })
        setClienteId(null)
        setClienteSnap({ nome: "", telefone: "", cidade: "", bairro: "" })
        setQNome(""); setResNome([])
        setQTel(""); setResTel([])
        localStorage.removeItem("orcamento.clienteId")
        localStorage.removeItem("orcamento.clienteSnap")
        try { localStorage.removeItem("gd.fornecedorSelecionado") } catch { }
        setFornecedorSel(null)
        setCityResetKey(k => k + 1)
        setObraResetKey(k => k + 1)
        setTipoObra(null)
        setDim({ largura: 0, comprimento: 0, larguraMaior: 0, larguraMenor: 0, comprimentoMaior: 0, comprimentoMenor: 0 })
        setMateriais({ madeiras: [], materiaisGerais: [], telhas: [] })
        setTotEdit(normalizeTotais())
        setTelhaValores({})
        setTitulo("")
        setTituloTemporario("")
        setTituloConfirmado(false)
        setTituloSnap("")
        setAutoTituloSnap("")
        setLinks({})
        setObservacoes("")
        setCorStain("")
        if (!isEdit) localStorage.removeItem(STORAGE_KEY)
    }


    const clearEtapa1 = () => {
        setForm({ nome: "", telefone: "", cidade: "", bairro: "" })
        setCityResetKey(k => k + 1)
        setClienteId(null)
        setObservacoes("")
        setCorStain("")
        setClienteSnap({ nome: "", telefone: "", cidade: "", bairro: "" })
        setQNome(""); setResNome([])
        setQTel(""); setResTel([])
        localStorage.removeItem("orcamento.clienteId")
        localStorage.removeItem("orcamento.clienteSnap")
    }


    /* ===================================================================
     *                         Cálculo (Etapa 2)
     * =================================================================== */
    const clearEtapa2 = () => {
        if (estudio) {
            setProjeto({ ...PROJETO_INICIAL })
            setProjetoCalculado(null)
            setMateriais({ madeiras: [], materiaisGerais: [], telhas: [] })
            return
        }
        setTipoObra(null)
        setObraResetKey(k => k + 1)
        setDim({
            largura: 0,
            comprimento: 0,
            larguraMaior: 0,
            larguraMenor: 0,
            comprimentoMaior: 0,
            comprimentoMenor: 0,
        })

        setMateriais({ madeiras: [], materiaisGerais: [], telhas: [] })
    }

    const chaveAtual = useMemo(() => chaveDoCalculo(projeto, fornecedorSel ?? null, corStain), [projeto, fornecedorSel, corStain])
    const listaDesatualizada = estudio && projetoCalculado !== chaveAtual
    const statusLista: StatusLista = !fornecedorSel
        ? "sem-fornecedor"
        : chaveFalhou === chaveAtual
            ? "erro"
            : loadingCalc || listaDesatualizada
                ? "atualizando"
                : "em-dia"

    const calcular = async (opcoes?: { silencioso?: boolean }): Promise<void> => {
        if (!tipoObra || loadingCalc) return
        // A chave é a de quando o cálculo começou: se o desenho mudar no meio, a lista sai velha e recalcula.
        const chave = chaveAtual
        setLoadingCalc(true)
        try {
            let resultado: { madeira: MaterialCalculado[]; materiais: MaterialCalculado[]; telhas: MaterialCalculado[] }

            if (estudio) {
                const r = await precificarProjeto({ ...projeto, corStain: corStain || null }, Number(fornecedorSel))
                resultado = { madeira: r.madeira, materiais: r.materiais, telhas: r.telhas }
            } else if (isCobertaL) {
                // Para coberta em L, respeita o texto escolhido no select (pode ser "Coberta em L - Linha na Parede 15" ou "Coberta em L com linha na parede")
                const tipoSelecionado = tipoObra ?? "Coberta em L"
                resultado = await calcularMateriais(tipoSelecionado, undefined, undefined, {
                    larguraMaior: dim.larguraMaior,
                    comprimentoMaior: dim.comprimentoMaior,
                    larguraMenor: dim.larguraMenor,
                    comprimentoMenor: dim.comprimentoMenor,
                    fornecedorId: Number(fornecedorSel),
                    corStain: corStain,
                })
            } else {
                resultado = await calcularMateriais(
                    tipoObra,
                    dim.largura,
                    dim.comprimento,
                    { fornecedorId: Number(fornecedorSel), corStain: corStain }
                )
            }

            const { madeira, materiais: mats, telhas } = resultado

            const mapRow = (r: MaterialCalculado, i: number): Material => ({
                id: Date.now() + i + Math.random(),
                nome: r.descricao,
                componente: r.componente,
                quantidade: r.quantidade,
                preco: r.preco_unitario,
                tamanho: r.tamanho,
                frete: r.frete ?? 0,
                fornecedorId: r.fornecedorId ?? null,
                fornecedorNome: r.fornecedorNome ?? null,
            })

            let madeirasNew = madeira.map(mapRow)
            if (estudio) {
                // A lista se refaz a cada ajuste do desenho: preço digitado à mão fica na peça que continuou.
                // o tamanho vem "6,0" do cálculo e 6 da edição: compara pelo número
                const tamanhoNum = (t: Material["tamanho"]) => {
                    const n = Number(String(t ?? "").replace(",", "."))
                    return Number.isFinite(n) ? n : String(t ?? "")
                }
                const chaveLinha = (m: Material) => `${m.nome}|${m.componente}|${tamanhoNum(m.tamanho)}`
                const manuais = new Map(materiais.madeiras.filter(m => m.precoManual).map(m => [chaveLinha(m), m.preco]))
                madeirasNew = madeirasNew.map(m => {
                    const preco = manuais.get(chaveLinha(m))
                    return preco === undefined ? m : { ...m, preco, precoManual: true }
                })
            }
            const materGNew = mats.map(mapRow)
            let telhasNew = telhas.map(mapRow)

            telhasNew = aplicarFreteTelhasPorCidade(telhasNew, cidades, form.cidade)

            telhasNew = marcarMaisBaratas(
                telhasNew.map((t: any) => ({ ...t, nome: t.nome, preco: t.preco }))
            ) as typeof telhasNew

            setMateriais({ madeiras: madeirasNew, materiaisGerais: materGNew, telhas: telhasNew })
            if (estudio) {
                setProjetoCalculado(chave)
                setChaveFalhou(null)
            }

            const madeirasSubtotal = subtotalMadeiras(madeirasNew)
            const materiaisSubtotal = subtotalGeral(materGNew)

            const { maoDeObra, empresaGD, comissao } = calcularTotais({
                madeiras: madeirasNew,
                materiais: materGNew,
                telhas: telhasNew,
                margemPadrao: props.margemPadrao
            })

            setTotEdit(prev =>
                normalizeTotais({
                    ...prev,
                    madeiras: madeirasSubtotal,
                    materiais: materiaisSubtotal,
                    comissao,
                    frete: 0,
                    empresaPS: maoDeObra,
                    empresaGD,
                })
            )

            // Quais itens estão sem preço é a faixa de cada tabela que diz (e o
            // leitor de tela ouve por ela); o toast conta as linhas e aponta onde.
            const semPreco = ([
                ["madeiras", madeirasNew],
                ["materiaisGerais", materGNew],
                ["telhas", telhasNew],
            ] as [Categoria, Material[]][])
                .map(([cat, lista]) => [cat, linhasSemPreco(lista).length] as const)
                .filter(([, n]) => n > 0)
            const qtdSemPreco = semPreco.reduce((s, [, n]) => s + n, 0)
            if (opcoes?.silencioso) {
                // recálculo automático: a faixa de cada tabela já diz o que está sem preço
            } else if (qtdSemPreco > 0) {
                toast(`Cálculo concluído, com ${contarItens(qtdSemPreco)} sem preço em ${semPreco.map(([cat]) => CATEGORIA_LABEL[cat]).join(" e ")}.`)
            } else {
                toast.success("Cálculo concluído com sucesso!")
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "Erro inesperado no cálculo."
            toast.error(message)
            console.error(err)
            if (estudio) setChaveFalhou(chave)
        } finally {
            setLoadingCalc(false)
        }
    }



    /* --------------------------- Edição inline --------------------------- */
    const [edit, setEdit] = useState<{ cat: Categoria; id: number } | null>(null)
    const [editData, setEditData] = useState<Omit<Material, "id">>({
        nome: "",
        componente: "",
        quantidade: 1,
        preco: 0,
        tamanho: "",
        precoManual: false,
    })

    const startEdit = (c: Categoria, m: Material) => {
        setEdit({ cat: c, id: m.id })
        setEditData({
            ...m,
            tamanho: formatTamanho(m.tamanho),
            frete: m.frete ?? 0,
            precoManual: m.precoManual === true,
        })
    }

    const saveEdit = () => {
        if (!edit) return

        // validações (obrigatórios)
        if (!editData.nome?.trim()) {
            toast.error("Preencha a descrição/madeira antes de salvar.")
            return
        }
        if (edit.cat === "madeiras" && !editData.componente?.trim()) {
            toast.error("Preencha o Componente antes de salvar.")
            return
        }

        const tamanho = toPos(editData.tamanho)
        const quantidade = toPos(editData.quantidade)
        const preco = toPos(editData.preco)
        const frete = toPos(editData.frete)

        setMateriais(prev => ({
            ...prev,
            [edit.cat]: prev[edit.cat].map(m =>
                m.id === edit.id
                    ? {
                        ...m,
                        ...editData,
                        tamanho,
                        quantidade,
                        preco,
                        frete: edit.cat === "telhas" ? frete : undefined,
                        precoManual: edit.cat === "madeiras" ? editData.precoManual === true : undefined,
                    }
                    : m,
            ),
        }))

        // é estado local: nada foi gravado ainda, então nada de "salva com sucesso"
        if (preco > 0) toast.success("Linha atualizada")
        else toast("Linha atualizada, ainda sem preço")

        setEdit(null)
    }

    const removeItem = (c: Categoria, id: number) =>
        setMateriais(prev => ({ ...prev, [c]: prev[c].filter(m => m.id !== id) }))

    const addMaterial = (c: Categoria, nomeSel: string) => {
        const novo: Material = {
            id: Date.now(),
            nome: "",
            componente: "",
            quantidade: 1,
            preco: 0,
            tamanho: "",
            frete: c === "telhas" ? 0 : undefined,
        }

        if (nomeSel !== "vazio") {
            const source = c === "madeiras" ? catalogoMadeiras : catalogo[c]
            const ref = source.find(m => m.nome === nomeSel)
            if (ref) {
                novo.nome = ref.nome
                novo.preco = ref.preco
            }
        }
        setMateriais(prev => ({ ...prev, [c]: [...prev[c], novo] }))
        startEdit(c, novo)
    }


    /* ===================================================================
     *                         Totais (Etapa 3)
     * =================================================================== */
    const subtotalMadeiras = (arr: Material[]) =>
        arr.reduce((s, m) => s + toPos(m.tamanho) * toPos(m.quantidade) * toPos(m.preco), 0)
    const subtotalGeral = (arr: Material[]) => arr.reduce((s, m) => s + toPos(m.quantidade) * toPos(m.preco), 0)

    const totMadeiras = subtotalMadeiras(materiais.madeiras)
    const totMateriais = subtotalGeral(materiais.materiaisGerais)

    const [totEdit, setTotEdit] = useState<TotaisPayload>(() =>
        normalizeTotais({
            madeiras: totMadeiras,
            materiais: totMateriais,
        })
    )

    // totEdit: Record<categoria, number> já existe no seu código

    type TotKey = keyof typeof totEdit
    const [totEditStr, setTotEditStr] = useState<Record<TotKey, string>>(() => {
        const obj: Partial<Record<TotKey, string>> = {}
        for (const [k, v] of Object.entries(totEdit) as [TotKey, number][]) {
            obj[k] = toEditable(v)
        }
        return obj as Record<TotKey, string>
    })



    useEffect(() => {
        setTotEditStr((prev) => {
            const next: Partial<Record<TotKey, string>> = {}
            for (const [k, v] of Object.entries(totEdit) as [TotKey, number][]) {
                // só atualiza o texto se a string atual bate com o anterior já formatado
                // (evita sobrescrever enquanto o usuário está digitando)
                const was = prev?.[k]
                const numWas = parseEditable(was ?? "")
                if (!was || Math.abs(numWas - v) > 0.0001) {
                    next[k] = toEditable(v)
                } else {
                    next[k] = was
                }
            }
            return next as Record<TotKey, string>
        })
    }, [totEdit])



    // telhaValores dinâmico (no create recalcula; no edit vem do BD)
    const [telhaValores, setTelhaValores] = useState<Record<string, Pagto>>({})


    const somaTotal = Object.values(totEdit).reduce((s, v) => s + v, 0)

    const telhaTipos = Array.from(
        new Set(materiais.telhas.map(t => (t.nome ?? "").trim()).filter(Boolean))
    ).sort((a, b) => {
        // Ordem de prioridade: Naturais (1) -> Resinadas (2) -> Outros (3)
        const getPriority = (name: string) => {
            const g = getTileGroup(name)
            if (g === "naturais") return 1
            if (g === "resinadas") return 2
            return 3
        }

        const pA = getPriority(a)
        const pB = getPriority(b)

        if (pA !== pB) return pA - pB
        return a.localeCompare(b, "pt-BR")
    })


    const ensureTelha = (tipo: string): Pagto => ({
        pix: telhaValores?.[tipo]?.pix ?? 0,
        x10: telhaValores?.[tipo]?.x10 ?? 0,
        x18: telhaValores?.[tipo]?.x18 ?? 0,
    })

    useEffect(() => {
        if (isEdit && !hydrated) return
        setTelhaValores(calcTelhaValores(materiais.telhas, somaTotal))
    }, [materiais.telhas, somaTotal, isEdit, hydrated])



    // Mantém subtotais sincronizados com as tabelas em tempo real (create e edit)
    // Não mexe nos campos manuais (comissao, frete, empresaPS, empresaGD)
    useEffect(() => {
        setTotEdit(prev => ({
            ...prev,
            madeiras: subtotalMadeiras(materiais.madeiras),
            materiais: subtotalGeral(materiais.materiaisGerais),
        }))
    }, [materiais.madeiras, materiais.materiaisGerais])



    // Se o usuário editar o TÍTULO depois de confirmar, volta a exigir confirmação
    useEffect(() => {
        if (!tituloConfirmado) return
        if (normalize(titulo) !== tituloSnap) setTituloConfirmado(false)
    }, [titulo, tituloConfirmado, tituloSnap])

    // Se mudar qualquer peça do título automático (nome + tipoObra + bairro), invalida confirmação
    useEffect(() => {
        if (!tituloConfirmado) return
        const autoNow = normalize(gerarTituloAutomatico())
        if (autoNow !== autoTituloSnap) setTituloConfirmado(false)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form.nome, form.bairro, tipoObra, tituloConfirmado, autoTituloSnap])

    const displayLabel: Record<keyof typeof totEdit, string> = {
        madeiras: "Madeiras",
        materiais: "Materiais Gerais",
        comissao: "Comissão",
        frete: "Frete",
        empresaPS: "Empresa PS (Mão de Obra)",
        empresaGD: "Empresa GD",
    }

    /* ===================================================================
     *                        Draft (localStorage)
     * =================================================================== */
    // Só grava depois de ler: a primeira gravação rodava com o estado inicial
    // (vazio) antes do restaurado chegar, e qualquer erro nesse meio apagava o
    // rascunho inteiro.
    const [draftLido, setDraftLido] = useState(false)

    useEffect(() => {
        if (isEdit || typeof window === "undefined") return
        setDraftLido(true)

        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) {
            try {
                const d = JSON.parse(raw)
                setForm(d.form ?? form)
                if (estudio) {
                    // tipo de obra e medidas saem do desenho (efeito logo abaixo)
                    if (d.projeto?.versao === 1) setProjeto(d.projeto)
                    setProjetoCalculado(typeof d.projetoCalculado === "string" ? d.projetoCalculado : null)
                } else {
                    setTipoObra(d.tipoObra ?? null)
                    setDim(d.dim ?? dim)
                }
                setMateriais(d.materiais ?? materiais)
                setTotEdit(normalizeTotais(d.totEdit))
                setTelhaValores(d.telhaValores ?? telhaValores)
                setTitulo(d.titulo ?? "")
                setObservacoes(d.observacoes ?? "")
                setCorStain(d.corStain ?? "")
                // o fornecedor é do rascunho deste orçamento (não uma preferência
                // global): sem ele a faixa virava "Sem preço:" sem dizer onde
                const fornecedorId = Number(d?.fornecedorId)
                if (Number.isFinite(fornecedorId) && fornecedorId > 0) setFornecedorSel(fornecedorId)

                if (Number.isFinite(Number(d?.clienteId))) setClienteId(Number(d.clienteId))
                if (d?.clienteSnap) setClienteSnap(d.clienteSnap)
            } catch { }
        } else {
            localStorage.removeItem("orcamento.clienteId")
            localStorage.removeItem("orcamento.clienteSnap")
        }
    }, [isEdit])



    useEffect(() => {
        if (isEdit || !draftLido || typeof window === "undefined") return
        const draft = {
            form, tipoObra, dim, materiais, totEdit, telhaValores, titulo, observacoes, clienteId, clienteSnap,
            fornecedorId: fornecedorSel, corStain,
            ...(estudio ? { projeto, projetoCalculado } : {}),
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    }, [isEdit, draftLido, form, tipoObra, dim, materiais, totEdit, telhaValores, titulo, observacoes, clienteId, clienteSnap, fornecedorSel, corStain, estudio, projeto, projetoCalculado])

    // Estúdio: o desenho manda no tipo de obra e nas medidas, que seguem sendo
    // o que o orçamento grava e o que a validação confere.
    useEffect(() => {
        if (!estudio) return
        setTipoObra(tipoObraDoProjeto(projeto))
        setDim(p => ({ ...p, largura: projeto.largura, comprimento: projeto.comprimento }))
    }, [estudio, projeto])

    // Estúdio: a lista acompanha o desenho. Espera o rascunho (ou o orçamento salvo) carregar,
    // junta ajustes seguidos num cálculo só e não insiste na mesma combinação que deu erro.
    const calcularRef = useRef(calcular)
    useEffect(() => { calcularRef.current = calcular })
    const telaPronta = isEdit ? hydrated : draftLido
    useEffect(() => {
        if (!estudio || !telaPronta || loadingCalc) return
        if (!fornecedorSel || !tipoObra || !listaDesatualizada || chaveFalhou === chaveAtual) return
        const t = setTimeout(() => { void calcularRef.current({ silencioso: true }) }, 350)
        return () => clearTimeout(t)
    }, [estudio, telaPronta, loadingCalc, fornecedorSel, tipoObra, listaDesatualizada, chaveFalhou, chaveAtual])


    /* ===================================================================
     *                         Handlers (Fluxos)
     * =================================================================== */
    const showEditBlockedInfo = () => {
        if (!isEdit) return

        toast.info("Edição temporariamente bloqueada.", {
            description: "Para salvar este orçamento, utilize 'Salvar Cópia' como uma nova versão.",
            duration: Infinity,
        })
    }


    const handleCalcular = () => {
        // o botão fica focável durante o cálculo (aria-disabled), então o guard é aqui
        if (loadingCalc) return
        if (!fornecedorSel) {
            toast.error("Selecione um fornecedor antes de calcular.")
            scrollToField(FIELD_IDS.fornecedor)
            return
        }
        const res = validateCalcular(form, tipoObra, isCobertaL, dim)
        if (!res.ok) {
            toast.warning(res.msg)
            scrollToField(FIELD_IDS[res.missing])
            return
        }
        calcular()
    }




    const handleGerarProposta = async (confirmedTitle?: string) => {
        const snap = (confirmedTitle ?? tituloSnap)?.trim()
        const confirmed = confirmedTitle ? true : tituloConfirmado
        if (!confirmed || !snap) {
            toast.error("Confirme o título antes de gerar a proposta.")
            return
        }

        const valid = validatePreGerar(form, tipoObra, materiais)
        if (!valid.ok) {
            toast.error(valid.msg)
            scrollToField(FIELD_IDS[valid.missing])
            return
        }

        if (mode === "create" && !ensureClienteAssociado()) return

        try {
            setLoadingPDF(true)
            const telhaValoresAtual = calcTelhaValores(materiais.telhas, somaTotal)
            setTelhaValores(telhaValoresAtual)

            if (mode === "create") {
                try {
                    setLoadingSave(true)

                    if (!ensureClienteAssociado()) {
                        setLoadingSave(false)
                        return
                    }

                    const payloadCreate = {
                        clienteId: Number(clienteId),
                        cliente: form,
                        parametros: (buildDbPayload().parametros as any),
                        materiais,
                        totais: totEdit,
                        telhaValores: telhaValoresAtual,
                        titulo: snap,
                        fornecedorId: fornecedorSel ? Number(fornecedorSel) : null,
                        observacoes: (observacoes || "").trim() || null,
                    }

                    const { id: novoId, links } = await gerarPropostaAPI(payloadCreate)

                    setLinks({ slide: links.slideUrl, pdf: links.pdfUrl })

                    await logOrcamentoWebhook({
                        acao: "CRIAR_ORCAMENTO",
                        orcamentoId: novoId,
                        titulo: snap,
                        cliente: buildClienteLog(),
                        usuario: usuarioLog,
                        dadosOrcamento: { ...payloadCreate, links },
                    })

                    toast.success("Orçamento salvo automaticamente.")
                    toast.success("Proposta gerada! Links prontos abaixo.")
                    setModalSucessoAberto(true)
                } catch (err: unknown) {
                    // Título já ocupado: o servidor devolve o orçamento existente,
                    // então recuperamos os links dele em vez de deixar o usuário no vácuo.
                    if (isDuplicateTitleError(err) && err.existente) {
                        const ex = err.existente
                        const temLinks = Boolean(ex.slideUrl && ex.pdfUrl)

                        if (temLinks) setLinks({ slide: ex.slideUrl ?? undefined, pdf: ex.pdfUrl ?? undefined })

                        toast.warning(
                            temLinks
                                ? `Este título já é do orçamento #${ex.id}, que já tem proposta gerada.`
                                : `Este título já é do orçamento #${ex.id}, salvo sem proposta.`,
                            {
                                description: temLinks
                                    ? "Recuperamos os links dele abaixo. Para gerar uma proposta nova, mude o título."
                                    : "Abra o orçamento existente para gerar a proposta, ou mude o título.",
                                duration: Infinity,
                                action: {
                                    label: "Abrir existente",
                                    onClick: () => router.push(`/orcamento/edit/${ex.id}`),
                                },
                            },
                        )
                        return
                    }

                    // A resposta não chegou. A geração leva de 16 a 31s e o
                    // rascunho é salvo antes do PDF, então pode ter dado certo.
                    if (isConnectionLost(err)) {
                        toast.error(messageForOrcamentoFailure(err), {
                            duration: Infinity,
                            action: {
                                label: "Ver orçamentos",
                                onClick: () => router.push("/orcamento"),
                            },
                        })
                        return
                    }

                    toast.error(messageForOrcamentoFailure(err))
                } finally {
                    setLoadingSave(false)
                }

                return
            }

            const result = await gerarPDF({
                orcamentoId: Number(orcamentoId),
                cliente: form,
                parametros: { tipoObra: tipoObra ?? "", ...dim },
                materiais,
                totais: totEdit,
                telhaValoresDinamicos: telhaValoresAtual,
                titulo: snap,
            })


            const raw = result as any
            const r = Array.isArray(raw) ? raw[0] : raw
            const slide: string | undefined =
                r?.slide ?? r?.slideUrl ?? r?.link_slide ?? r?.links?.slide ?? r?.links?.slideUrl ?? r?.data?.slide ?? r?.data?.slideUrl
            const pdf: string | undefined =
                r?.pdf ?? r?.pdfUrl ?? r?.link_pdf ?? r?.links?.pdf ?? r?.links?.pdfUrl ?? r?.data?.pdf ?? r?.data?.pdfUrl

            setLinks({ slide, pdf })

            if (slide && pdf) {
                if (isEdit) {
                    toast.info(
                        "Links gerados, porém a edição está temporariamente bloqueada.",
                        {
                            description:
                                "A edição deste orçamento não pode ser salva diretamente. Use 'Salvar Cópia' para registrar uma nova versão.",
                            duration: Infinity,
                        }
                    )
                    return
                }

                toast.success("Proposta gerada! Links prontos abaixo.")
            } else {
                toast.error(
                    "A proposta foi gerada, mas não salvamos porque os links não vieram completos (slide e PDF)."
                )
                console.debug("[handleGerarProposta] retorno sem links completos:", result)
            }
        } catch (err: unknown) {
            toast.error(messageForOrcamentoFailure(err))
        } finally {
            setLoadingPDF(false)
        }
    }






    // Item a R$ 0 deixa a proposta mais barata do que deveria: antes de gerar,
    // a pessoa confirma com a lista na frente (o padrão é voltar e digitar).
    const [confirmSemPrecoAberto, setConfirmSemPrecoAberto] = useState(false)
    // id do campo de preço que recebe o foco quando o diálogo fecha
    const focoAoFecharRef = useRef<string | null>(null)
    // botão que abriu o diálogo: sem AlertDialogTrigger o Radix não devolve o foco sozinho
    const gatilhoConfirmRef = useRef<HTMLElement | null>(null)

    // Clique no botão "Gerar Proposta" → valida antes do modal
    /** Estúdio: enquanto a lista não reflete o desenho, nada sai para proposta ou rascunho. */
    const listaEmDia = () => {
        if (!estudio || statusLista === "em-dia") return true
        if (statusLista === "sem-fornecedor") {
            toast.warning("Escolha o fornecedor para calcular a lista.")
            scrollToField(FIELD_IDS.fornecedor)
        } else if (statusLista === "erro") {
            toast.error("A lista não foi calculada para este desenho. Tente de novo no aviso ao lado do desenho.")
        } else {
            toast.info("A lista está sendo atualizada pelo desenho. Tente de novo em um instante.")
        }
        return false
    }

    const onClickGerarAgora = (e?: ReactMouseEvent<HTMLElement>) => {
        if (loadingPDF) return
        if (!listaEmDia()) return
        const res = validatePreGerar(form, tipoObra, materiais)
        if (!res.ok) {
            toast.warning(res.msg)
            scrollToField(FIELD_IDS[res.missing])
            return
        }
        if (totalSemPreco > 0) {
            gatilhoConfirmRef.current = e?.currentTarget ?? null
            setConfirmSemPrecoAberto(true)
            return
        }
        seguirParaGerar()
    }

    // "Voltar e digitar o preço": abre a primeira linha sem preço em edição;
    // o foco vai para o campo de preço quando o diálogo termina de fechar.
    const voltarParaPrimeiraSemPreco = () => {
        const cat = categoriasSemPreco[0]
        const linha = cat ? semPrecoPorCategoria[cat][0] : undefined
        if (!cat || !linha) return
        focoAoFecharRef.current = idCampoPreco(cat, linha.id)
        startEdit(cat, linha)
    }

    const focarCampoAoFechar = (e: Event) => {
        e.preventDefault()
        const id = focoAoFecharRef.current
        focoAoFecharRef.current = null
        const el = id ? (document.getElementById(id) as HTMLInputElement | null) : null
        if (!el) {
            // "Gerar assim mesmo" ou Esc: volta para o "Gerar Proposta"
            gatilhoConfirmRef.current?.focus()
            return
        }
        el.scrollIntoView({ behavior: "smooth", block: "center" })
        el.focus({ preventScroll: true })
        el.select()
    }

    const seguirParaGerar = () => {
        // Se já confirmado e nada mudou, gera direto
        const jaConfirmado =
            tituloConfirmado &&
            normalize(titulo) === tituloSnap &&
            normalize(gerarTituloAutomatico()) === autoTituloSnap

        if (jaConfirmado) {
            void handleGerarProposta()
            return
        }
        setModalMode("gerar")
        setTituloTemporario(titulo.trim() || gerarTituloAutomatico())
        setShowModal(true)
    }

    const abrirModalSalvar = () => {
        if (!listaEmDia()) return
        const inicial = titulo.trim() || gerarTituloAutomatico()
        setModalMode("salvar")
        setTituloTemporario(inicial)
        setShowModal(true)
    }

    const abrirModalSalvarCopia = () => {
        const inicial = titulo.trim() || gerarTituloAutomatico()
        setModalMode("salvar_copia")
        setTituloTemporario(inicial)
        setShowModal(true)
    }

    // payload comum para DB
    const buildDbPayload = (): UpdateOrcamentoInput => {
        // garante que SEMPRE existe um cliente associado antes de salvar
        if (clienteId == null) {
            throw new Error("Cliente não associado. Cadastre ou associe um cliente antes de salvar o orçamento.")
        }

        // monta 'parametros' de forma inteligente
        const parametros: any = { tipoObra: tipoObra ?? "", tipoObraId: selectedTipoId }
        if (estudio) parametros.projeto = projeto

        if (isCobertaL) {
            // Para Coberta em L, enviamos as 4 dimensões e limpamos as 2 padrões
            parametros.larguraMaior = toPos(dim.larguraMaior)
            parametros.larguraMenor = toPos(dim.larguraMenor)
            parametros.comprimentoMaior = toPos(dim.comprimentoMaior)
            parametros.comprimentoMenor = toPos(dim.comprimentoMenor)
            parametros.largura = null
            parametros.comprimento = null
        } else {
            // Obra “normal”: usa largura/comprimento e limpa as 4 de L
            parametros.largura = toPos(dim.largura)
            parametros.comprimento = toPos(dim.comprimento)
            parametros.larguraMaior = null
            parametros.larguraMenor = null
            parametros.comprimentoMaior = null
            parametros.comprimentoMenor = null
        }

        const telhaValoresAtual = calcTelhaValores(materiais.telhas, somaTotal)

        return {
            titulo,

            // agora SEM undefined — TS feliz e back sempre recebe um número
            clienteId: Number(clienteId),

            cliente: { ...form },
            parametros,
            materiais: {
                madeiras: materiais.madeiras.map(m => ({
                    nome: m.nome,
                    componente: m.componente ?? "",
                    quantidade: toPos(m.quantidade),
                    preco: toPos(m.preco),
                    tamanho: m.tamanho !== undefined && m.tamanho !== null && m.tamanho !== "" ? toPos(m.tamanho) : null,
                    frete: null,
                    precoManual: m.precoManual === true,
                })),
                materiaisGerais: materiais.materiaisGerais.map(m => ({
                    nome: m.nome,
                    componente: "",
                    quantidade: toPos(m.quantidade),
                    preco: toPos(m.preco),
                    tamanho: null,
                    frete: null,
                })),
                telhas: materiais.telhas.map(m => ({
                    nome: m.nome,
                    componente: "",
                    quantidade: toPos(m.quantidade),
                    preco: toPos(m.preco),
                    tamanho: null,
                    frete: m.frete != null ? toPos(m.frete) : 0,
                    fornecedorId: (m as any).fornecedorId ?? null,
                    proposta: (m as any).proposta !== false,
                })),
            },
            totais: { ...totEdit },
            telhaValores: telhaValoresAtual,
            links: {
                slideUrl: links.slide ?? null,
                pdfUrl: links.pdf ?? null,
            },
            actorUserId: currentUserId,
            fornecedorId: fornecedorSel ? Number(fornecedorSel) : null,
            observacoes: (observacoes || "").trim() || null,
            cor_stain: (corStain || "").trim() || null,
        }
    }




    useEffect(() => {
        setMateriais(prev => {
            if (!prev.telhas.length) return prev;
            const telhasAjustadas = aplicarFreteTelhasPorCidade(prev.telhas, cidades, form.cidade);
            return { ...prev, telhas: telhasAjustadas };
        });
        // Recalcular "telhaValores" é automático via useEffect já existente
    }, [form.cidade, cidades]);



    /* ===================================================================
     *                              JSX
     * =================================================================== */
    const pageTitle = isEdit ? "Editar Orçamento" : estudio ? "Estúdio de Orçamento" : "Gerar Orçamento"

    const campoFornecedor = (
        <>
                        <div className="col-span-2 flex flex-col gap-1">
                            <Label htmlFor={FIELD_IDS.fornecedor}>Fornecedor</Label>
                            {/* sem key por fornecedor: remontar ao escolher jogava o foco no body */}
                            <ComboboxAdd
                                id={FIELD_IDS.fornecedor}
                                buttonText={
                                    fornecedorSelObj?.nome
                                    || initialData?.fornecedorNome
                                    || (initialData as any)?.fornecedor?.nome
                                    || "Selecione"
                                }
                                placeholder="Buscar fornecedor..."
                                widthClass={estudio ? "w-full" : "w-full sm:w-56"}
                                buttonClassName={`h-9 rounded-md border border-input bg-white shrink-0 shadow-none font-normal hover:translate-y-0 hover:shadow-none transition-none active:scale-100 active:shadow-none focus-visible:translate-y-0 ${!fornecedorSel ? "text-muted-foreground hover:text-muted-foreground" : "text-foreground"}`}
                                disabled={!fornecedores.length}
                                items={fornecedores
                                    .filter(f => f.tipo && f.tipo.toLowerCase().includes("madeira"))
                                    .map(f => ({ value: String(f.id), label: f.nome }))}
                                onSelect={(v) => setFornecedorSel(Number(v))}
                                showEmptyOption={false}
                            />
                        </div>
        </>
    )

    const campoStain = (
        <>
                        <div className="col-span-2 flex flex-col gap-1">
                            <Label htmlFor={FIELD_IDS.corStain}>Cor do Stain</Label>
                            <Select value={corStain} onValueChange={setCorStain}>
                                <SelectTrigger id={FIELD_IDS.corStain} className={cn("w-full bg-white shrink-0 shadow-none", !estudio && "sm:w-56")}>
                                    <SelectValue placeholder="Selecione..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Transparente">Transparente</SelectItem>
                                    <SelectItem value="Castanho">Castanho</SelectItem>
                                    <SelectItem value="Imbuia">Imbuia</SelectItem>
                                    <SelectItem value="Ipê">Ipê</SelectItem>
                                    <SelectItem value="Mogno">Mogno</SelectItem>
                                    <SelectItem value="Nogueira">Nogueira</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
        </>
    )

    // Estúdio: painel interno sem sombra (não é card dentro de card) e rótulos da composição do preço.
    const cartaoEstudio = cn(operationalListShellClass, "gap-0 py-0")
    const cabecalhoCartaoEstudio = "gap-1 border-b border-[#efe8dc] px-4 py-3"
    const painelEstudio = "gap-0 rounded-xl border-[#e8e1d6] py-0 shadow-none tabular-nums"
    const ROTULO_TOTAL_ESTUDIO: Partial<Record<TotKey, string>> = {
        materiais: "Materiais gerais",
        empresaPS: "Mão de obra (Empresa PS)",
        empresaGD: "Grandesign (Empresa GD)",
    }

    // Estúdio: tabelas da lista no padrão das listas do Financeiro.
    const thEstudio = estudio ? operationalListTableHeadCellClass : undefined
    const btEstudio = estudio ? operationalListIconButtonClass : undefined
    const subtotalCategoria = (cat: Categoria) =>
        cat === "madeiras"
            ? subtotalMadeiras(materiais.madeiras)
            : cat === "materiaisGerais"
                ? subtotalGeral(materiais.materiaisGerais)
                : materiais.telhas.reduce((s, m) => s + toPos(m.quantidade) * toPos(m.preco) + toPos(m.frete ?? 0), 0)

    const tabelasPorCategoria = (
        <>
                    {/* Tabelas por categoria */}
                    {(
                        [
                            ["madeiras", "Madeiras"],
                            ["materiaisGerais", estudio ? "Materiais gerais" : "Materiais Gerais"],
                            ["telhas", "Telhas"],
                        ] as [Categoria, string][]
                    ).map(([cat, titulo]) => (
                        <div key={cat} className={estudio ? "overflow-hidden rounded-xl border border-[#e8e1d6] bg-white" : "border rounded-lg shadow-sm"} id={cat === "madeiras" ? FIELD_IDS.madeiras : undefined}>
                            {/* Cabeçalho da tabela */}
                            <div className={cn("flex justify-between items-center gap-2 px-3 py-2", estudio ? "border-b border-[#e7e0d4] bg-[#faf8f3]" : "bg-bege rounded-t-lg")}>
                                {estudio ? (
                                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                                        <h3 className="text-sm font-semibold text-[#2c201b]">{titulo}</h3>
                                        <span className="text-xs text-[#7b705f]">
                                            {[
                                                cat === "madeiras" && fornecedorNome ? fornecedorNome : null,
                                                materiais[cat].length > 0 ? contarItens(materiais[cat].length) : "nenhum item",
                                                materiais[cat].length > 0 && !hideTotals ? formatBR(subtotalCategoria(cat)) : null,
                                            ].filter(Boolean).join(" · ")}
                                        </span>
                                    </div>
                                ) : (
                                <span className="font-medium text-sm">
                                    {cat === "madeiras" && fornecedorNome ? `Madeiras — ${fornecedorNome}` : titulo}
                                </span>
                                )}

                                <div className="flex items-center gap-2">
                                    <ComboboxAdd
                                        aria-label={`Adicionar item em ${titulo}`}
                                        buttonText={estudio ? "Adicionar item" : "+ Adicionar"}
                                        placeholder="Buscar item..."
                                        widthClass="w-40 sm:w-52"
                                        disabled={cat === "madeiras" && !fornecedorSel}
                                        showEmptyOption
                                        emptyLabel="(linha vazia)"
                                        items={(cat === "madeiras" ? catalogoMadeiras : catalogo[cat]).map(o => ({
                                            value: o.nome,
                                            label: o.nome,
                                        }))}
                                        onSelect={(v) => {
                                            addMaterial(cat, v)
                                        }}
                                    />

                                </div>

                            </div>

                            {/* Único canal do aviso de item sem preço (o toast só dá o resultado) */}
                            {semPrecoPorCategoria[cat].length > 0 ? (
                                <div role="alert" className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                    <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>
                                        Sem preço{cat === "madeiras" && fornecedorNome ? ` na ${fornecedorNome}` : ""}:{" "}
                                        <strong>
                                            {resumoSemPreco(
                                                cat === "telhas"
                                                    // telha: o fornecedor no lugar do componente diz onde cadastrar
                                                    ? semPrecoPorCategoria.telhas.map(t => ({ ...t, componente: t.fornecedorNome }))
                                                    : semPrecoPorCategoria[cat]
                                            )}
                                        </strong>
                                        . {semPrecoPorCategoria[cat].length === 1 ? "Esse item entra" : "Esses itens entram"} com R$ 0 no orçamento.{" "}
                                        {cat === "madeiras"
                                            ? fornecedorNome
                                                ? `Digite o preço na tabela ou cadastre a madeira na ${fornecedorNome} em Cadastros.`
                                                : "Escolha o fornecedor para buscar os preços ou digite o preço na tabela."
                                            : `Digite o preço na tabela ou cadastre o preço em Cadastros › ${cat === "telhas" ? "Telhas" : "Materiais"}.`}
                                    </span>
                                </div>
                            ) : null}

                            {/* Corpo da tabela. Em área estreita (celular, ou tablet com a lateral
                                aberta) cada linha vira um cartão: antes Preço e Ações ficavam fora
                                da tela, à direita de uma tabela de 700 px. */}
                            <div className="@container overflow-x-auto">
                                <Table className="@max-2xl:block">
                                    <TableHeader className={cn("@max-2xl:hidden", estudio && operationalListTableHeadClass)}>
                                        <TableRow className={estudio ? operationalListTableHeadRowClass : "bg-cinza"}>
                                            {cat === "madeiras" ? (
                                                <>
                                                    <TableHead className={thEstudio}>Componente</TableHead>
                                                    <TableHead className={thEstudio}>Madeira</TableHead>
                                                    <TableHead className={cn(thEstudio, "w-28 text-right")}>Quantidade</TableHead>
                                                    <TableHead className={cn(thEstudio, "w-28 text-right")}>{estudio ? "Tamanho (m)" : "Tamanho"}</TableHead>
                                                </>
                                            ) : (
                                                <>
                                                    <TableHead className={thEstudio}>{estudio ? "Item" : "Descrição"}</TableHead>
                                                    <TableHead className={cn(thEstudio, "w-28 text-right")}>Quantidade</TableHead>
                                                </>
                                            )}
                                            <TableHead className={cn(thEstudio, estudio ? "w-36" : "w-28", "text-right")}>
                                                {estudio
                                                    ? cat === "madeiras" ? "Preço por metro" : "Preço unitário"
                                                    : cat === "madeiras" ? "Preço (m)" : "Preço (un)"}
                                            </TableHead>
                                            {cat === "telhas" && <TableHead className={cn(thEstudio, "w-28 text-right")}>Frete</TableHead>}
                                            <TableHead className={cn(thEstudio, "w-28 text-right")}>Total</TableHead>
                                            <TableHead className={cn(thEstudio, "w-20 text-center")}>{estudio ? <span className="sr-only">Ações</span> : "Ações"}</TableHead>
                                        </TableRow>
                                    </TableHeader>

                                    <TableBody className="@max-2xl:block">
                                        {materiais[cat].map(m => {
                                            const ed = edit?.cat === cat && edit.id === m.id
                                            const tam = toPos(ed ? editData.tamanho : m.tamanho)
                                            const qtd = toPos(ed ? editData.quantidade : m.quantidade)
                                            const preco = toPos(ed ? editData.preco : m.preco)
                                            const frete = toPos(ed ? (editData.frete ?? 0) : (m.frete ?? 0))

                                            const total =
                                                cat === "madeiras" ? tam * qtd * preco : cat === "telhas" ? qtd * preco + frete : qtd * preco

                                            // mesma regra da faixa, com o valor que está sendo digitado
                                            const semPreco = linhaSemPreco({ nome: ed ? editData.nome : m.nome, preco, proposta: m.proposta })
                                            const rotulo = rotuloLinha(cat, ed ? { ...m, nome: editData.nome, componente: editData.componente } : m)
                                            const idPreco = idCampoPreco(cat, m.id)

                                            return (
                                                <TableRow
                                                    key={m.id}
                                                    className={cn("@max-2xl:grid @max-2xl:grid-cols-2 @max-2xl:gap-x-3 @max-2xl:gap-y-1 @max-2xl:py-2", estudio && operationalListTableRowClass)}
                                                >
                                                    {cat === "madeiras" ? (
                                                        <>
                                                            {/* Componente */}
                                                            <TableCell className={cn("@max-2xl:whitespace-normal", ed && "@max-2xl:col-span-2")}>
                                                                <RotuloCelula>Componente</RotuloCelula>
                                                                {ed ? (
                                                                    <ComboboxAdd
                                                                        aria-label={`Componente: ${editData.componente?.trim() || "não escolhido"}`}
                                                                        buttonText={editData.componente?.trim() || "Selecione"}
                                                                        placeholder="Buscar componente..."
                                                                        widthClass="w-full @2xl:w-[220px]"
                                                                        items={componentes.map(c => ({ value: c.nome, label: c.nome }))}
                                                                        onSelect={(v) => setEditData(d => ({ ...d, componente: v }))}
                                                                        showEmptyOption={false}
                                                                    />
                                                                ) : (
                                                                    m.componente
                                                                )}
                                                            </TableCell>


                                                            {/* Madeira */}
                                                            <TableCell className={cn("@max-2xl:whitespace-normal", ed && "@max-2xl:col-span-2")}>
                                                                <RotuloCelula>Madeira</RotuloCelula>
                                                                {ed ? (
                                                                    <ComboboxAdd
                                                                        aria-label={`Madeira: ${editData.nome?.trim() || "não escolhida"}`}
                                                                        buttonText={editData.nome?.trim() || "Selecione"}
                                                                        placeholder="Buscar madeira..."
                                                                        widthClass="w-full @2xl:w-[260px]"
                                                                        items={catalogoMadeiras.map(o => ({ value: o.nome, label: o.nome }))}
                                                                        onSelect={(v) => {
                                                                            const ref = catalogoMadeiras.find(x => x.nome === v)
                                                                            setEditData(d => ({
                                                                                ...d,
                                                                                nome: v,
                                                                                preco: ref ? ref.preco : d.preco,
                                                                                // trocar de madeira traz o preço do catálogo → deixa de ser manual
                                                                                precoManual: ref ? false : d.precoManual,
                                                                            }))
                                                                        }}
                                                                        showEmptyOption={false}
                                                                    />
                                                                ) : (
                                                                    m.nome
                                                                )}
                                                            </TableCell>


                                                            {/* Quantidade */}
                                                            <TableCell className="text-right @max-2xl:text-left">
                                                                <RotuloCelula>Quantidade</RotuloCelula>
                                                                {ed ? (
                                                                    <Input
                                                                        aria-label={`Quantidade de ${rotulo}`}
                                                                        type="number"
                                                                        min={0}
                                                                        step={1}
                                                                        value={editData.quantidade}
                                                                        onChange={e => {
                                                                            const v = Math.max(0, Number(e.target.value))
                                                                            setEditData(d => ({ ...d, quantidade: Number.isFinite(v) ? v : 0 }))
                                                                        }}
                                                                        className="h-8 text-right"
                                                                    />
                                                                ) : (
                                                                    m.quantidade
                                                                )}
                                                            </TableCell>

                                                            {/* Tamanho: texto com vírgula ("4,0" do cálculo); num type="number" ele sumia */}
                                                            <TableCell className="text-right @max-2xl:text-left">
                                                                <RotuloCelula>Tamanho (m)</RotuloCelula>
                                                                {ed ? (
                                                                    <Input
                                                                        aria-label={`Tamanho em metros de ${rotulo}`}
                                                                        type="text"
                                                                        inputMode="decimal"
                                                                        autoComplete="off"
                                                                        value={formatTamanho(editData.tamanho)}
                                                                        onChange={e => setEditData(d => ({ ...d, tamanho: e.target.value.replace(/[^\d.,]/g, "") }))}
                                                                        onBlur={e => {
                                                                            const v = toPos(e.target.value)
                                                                            setEditData(d => ({ ...d, tamanho: formatTamanho(Number.isInteger(v) ? v.toFixed(1) : v) }))
                                                                        }}
                                                                        className="h-8 text-right"
                                                                    />
                                                                ) : (
                                                                    formatTamanho(m.tamanho) || "-"
                                                                )}
                                                            </TableCell>
                                                        </>
                                                    ) : (
                                                        <>
                                                            {/* Outras categorias */}
                                                            {/* Descrição (Materiais Gerais / Telhas) */}
                                                            <TableCell className="@max-2xl:col-span-2 @max-2xl:whitespace-normal">
                                                                <RotuloCelula>{estudio ? "Item" : "Descrição"}</RotuloCelula>
                                                                {ed ? (
                                                                    <ComboboxAdd
                                                                        aria-label={`Descrição: ${editData.nome?.trim() || "não escolhida"}`}
                                                                        buttonText={editData.nome?.trim() || "Selecione"}
                                                                        placeholder="Buscar item..."
                                                                        widthClass="w-full @2xl:w-[260px]"
                                                                        items={catalogo[cat].map(o => ({ value: o.nome, label: o.nome }))}
                                                                        onSelect={(v) => {
                                                                            const ref = catalogo[cat].find(x => x.nome === v)
                                                                            setEditData(d => ({
                                                                                ...d,
                                                                                nome: v,
                                                                                preco: ref ? ref.preco : d.preco,
                                                                                precoManual: ref ? false : d.precoManual,
                                                                            }))
                                                                        }}
                                                                        showEmptyOption={false}
                                                                    />
                                                                ) : (
                                                                    <>
                                                                        {m.nome}
                                                                        {cat === "telhas" && m.fornecedorNome ? (
                                                                            <span className="text-xs text-muted-foreground"> · {m.fornecedorNome}</span>
                                                                        ) : null}
                                                                    </>
                                                                )}
                                                            </TableCell>


                                                            {/* Quantidade */}
                                                            <TableCell className="text-right @max-2xl:text-left">
                                                                <RotuloCelula>Quantidade</RotuloCelula>
                                                                {ed ? (
                                                                    <Input
                                                                        aria-label={`Quantidade de ${rotulo}`}
                                                                        type="number"
                                                                        min={0}
                                                                        step={1}
                                                                        value={editData.quantidade}
                                                                        onChange={e => {
                                                                            const v = Math.max(0, Number(e.target.value))
                                                                            setEditData(d => ({ ...d, quantidade: Number.isFinite(v) ? v : 0 }))
                                                                        }}
                                                                        className="h-8 text-right"
                                                                    />
                                                                ) : (
                                                                    m.quantidade
                                                                )}
                                                            </TableCell>

                                                        </>
                                                    )}

                                                    {/* Preço: linha sem preço fica marcada para dar para achar olhando */}
                                                    <TableCell className={cn("text-right @max-2xl:text-left", semPreco && "bg-amber-50")}>
                                                        <RotuloCelula>{cat === "madeiras" ? (estudio ? "Preço por metro" : "Preço (m)") : (estudio ? "Preço unitário" : "Preço (un)")}</RotuloCelula>
                                                        {ed ? (
                                                            <>
                                                                <Input
                                                                    id={idPreco}
                                                                    aria-label={`${cat === "madeiras" ? "Preço por metro" : "Preço unitário"} de ${rotulo}`}
                                                                    aria-invalid={semPreco || undefined}
                                                                    aria-describedby={semPreco ? `${idPreco}-aviso` : undefined}
                                                                    type="number"
                                                                    min={0}
                                                                    step={0.01}
                                                                    value={editData.preco}
                                                                    onChange={e => {
                                                                        const v = Math.max(0, Number(e.target.value))
                                                                        setEditData(d => ({ ...d, preco: Number.isFinite(v) ? v : 0, precoManual: true }))
                                                                    }}
                                                                    className="h-8 text-right"
                                                                />
                                                                {semPreco ? (
                                                                    <span id={`${idPreco}-aviso`} className="mt-0.5 block text-xs font-medium text-amber-900">
                                                                        Sem preço
                                                                    </span>
                                                                ) : null}
                                                            </>
                                                        ) : semPreco ? (
                                                            <span className="inline-flex items-center gap-1 font-medium text-amber-900">
                                                                <AlertTriangle aria-hidden className="size-3.5" />
                                                                Sem preço
                                                            </span>
                                                        ) : cat === "madeiras" && m.precoManual ? (
                                                            <span
                                                                className="inline-flex items-center gap-1"
                                                                title="Preço digitado à mão. A tabela do fornecedor não muda este valor."
                                                            >
                                                                {formatBR(m.preco)}
                                                                <Pencil className="size-3 text-muted-foreground" />
                                                            </span>
                                                        ) : (
                                                            formatBR(m.preco)
                                                        )}
                                                    </TableCell>

                                                    {/* Frete (só telhas) */}
                                                    {cat === "telhas" && (
                                                        <TableCell className="text-right @max-2xl:text-left">
                                                            <RotuloCelula>Frete</RotuloCelula>
                                                            {ed ? (
                                                                <Input
                                                                    aria-label={`Frete de ${rotulo}`}
                                                                    type="number"
                                                                    min={0}
                                                                    step={0.01}
                                                                    value={editData.frete ?? 0}
                                                                    onChange={e => {
                                                                        const v = Math.max(0, Number(e.target.value))
                                                                        setEditData(d => ({ ...d, frete: Number.isFinite(v) ? v : 0 }))
                                                                    }}
                                                                    className="h-8 text-right"
                                                                />
                                                            ) : (
                                                                formatBR(m.frete ?? 0)
                                                            )}
                                                        </TableCell>
                                                    )}

                                                    {/* Total */}
                                                    <TableCell className="text-right @max-2xl:text-left">
                                                        <RotuloCelula>Total</RotuloCelula>
                                                        {formatBR(total)}
                                                    </TableCell>

                                                    {/* Ações */}
                                                    <TableCell
                                                        className={cn(
                                                            "text-center @max-2xl:flex @max-2xl:items-end @max-2xl:justify-end",
                                                            cat !== "materiaisGerais" && "@max-2xl:col-span-2",
                                                        )}
                                                    >
                                                        {ed ? (
                                                            <Button size="icon" variant="ghost" className={btEstudio} onClick={saveEdit} aria-label={`Salvar ${rotulo}`} title="Salvar linha">
                                                                <Save className="h-4 w-4" />
                                                            </Button>
                                                        ) : (
                                                            <>
                                                                <Button size="icon" variant="ghost" className={btEstudio} onClick={() => startEdit(cat, m)} aria-label={`Editar ${rotulo}`} title="Editar linha">
                                                                    <Edit className="h-4 w-4" />
                                                                </Button>
                                                                <Button size="icon" variant="ghost" className={btEstudio} onClick={() => removeItem(cat, m.id)} aria-label={`Excluir ${rotulo}`} title="Excluir linha">
                                                                    <Trash className={cn("h-4 w-4", estudio ? "text-red-700" : "text-red-500")} />
                                                                </Button>
                                                            </>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            )
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    ))}
        </>
    )

    const blocoCabecalho = (
        <>
            {/* ---------------------------------------------------------------
       *                          Cabeçalho
       * --------------------------------------------------------------- */}
            <Card className="mb-4 shadow-md rounded-2xl">
                <CardHeader className="p-4">
                    <div className="flex items-center justify-between">
                        <CardTitle className="text-xl font-bold whitespace-nowrap">{pageTitle}</CardTitle>

                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={clearAll}
                            className="text-red-500 hover:text-red-700 whitespace-nowrap"
                        >
                            <Trash className="h-4 w-4 mr-1" />
                            Limpar
                        </Button>
                    </div>

                    <CardDescription className="text-sm text-muted-foreground mt-1">
                        Siga as quatro etapas abaixo.
                    </CardDescription>

                    {/* Título do orçamento */}
                    <div className="flex flex-col gap-1 mt-2">
                        <Label htmlFor="titulo" className="text-sm font-medium">
                            Título
                        </Label>
                        <Input
                            id="titulo"
                            type="text"
                            placeholder="ex.: Cobertura madeira 123"
                            value={titulo}
                            onChange={e => setTitulo(e.target.value)}
                            className="h-8 w-56 sm:w-64"
                        />
                    </div>

                    <Progress value={progresso} className="mt-3" />
                </CardHeader>
            </Card>
        </>
    )

    const blocoCliente = (
        <>
            {/* ---------------------------------------------------------------
 *                          ETAPA 1
 * --------------------------------------------------------------- */}
            <div className={cn("grid grid-cols-1 xl:grid-cols-2 gap-4", estudio && "mt-4")}>
                {/* Card: Dados Pessoais */}
                <DadosPessoaisCard
                    fieldIds={FIELD_IDS}
                    form={form}
                    onFormChange={onFormChange}
                    nomeBoxRef={nomeBoxRef}
                    telBoxRef={telBoxRef}
                    qNome={qNome}
                    setQNome={setQNome}
                    loadingNome={loadingNome}
                    resNome={resNome}
                    setResNome={setResNome}
                    qTel={qTel}
                    setQTel={setQTel}
                    loadingTel={loadingTel}
                    resTel={resTel}
                    setResTel={setResTel}
                    onPickCliente={onPickCliente}
                    clearEtapa1={clearEtapa1}
                    clienteId={clienteId}
                    openClienteModalCreate={openClienteModalCreate}
                    openClienteModalEdit={openClienteModalEdit}
                    isSavingClient={false}
                    cabecalho={estudio ? <TituloSecao n={4} titulo="Cliente" /> : undefined}
                />





                {/* Card: Observações (acompanha a Etapa 1; não é uma etapa própria) */}
                <Card className={estudio ? cartaoEstudio : undefined}>
                    <CardHeader className={estudio ? cabecalhoCartaoEstudio : "p-4"}>
                        <div className="flex justify-between items-start sm:items-center">
                            <div className="flex items-center gap-2">
                                {estudio ? <h2 className="text-base font-semibold text-[#2c201b]">Observações</h2> : (<>
                                <Badge variant="outline" className="text-xs">
                                    Opcional
                                </Badge>
                                <CardTitle className="text-lg">Observações</CardTitle>
                                </>)}
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setObservacoes("")}
                                className={estudio ? operationalListGhostButtonClass : "text-red-500 hover:text-red-700"}
                                title="Limpar observações"
                            >
                                <Trash className="h-4 w-4 mr-1" /> Limpar
                            </Button>
                        </div>
                        <CardDescription className="text-sm text-muted-foreground mt-1">
                            {estudio ? "Opcional. Notas internas: o cliente não vê." : "Campo opcional para notas internas do orçamento (não aparece para o cliente)."}
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="p-4">
                        <div className="flex flex-col gap-2">
                            <Label htmlFor="obs-textarea" className={estudio ? "sr-only" : undefined}>Observações</Label>
                            <Textarea
                                id="obs-textarea"
                                placeholder={estudio ? "Ex.: cliente prefere contato à tarde; entregar as telhas pela fornecedora X." : "Ex.: Cliente prefere contato à tarde; telhas devem ser entregues pela fornecedora X..."}
                                className={estudio
                                    ? "min-h-[132px] resize-y rounded-lg border border-input bg-white px-3 py-2 text-[#2c201b] focus-visible:ring-2 focus-visible:ring-[#393316]/15 focus-visible:outline-none"
                                    : "min-h-[180px] resize-y border-0 bg-cinza rounded-xl px-3 py-2 focus-visible:ring-2 focus-visible:ring-marromEscuro focus-visible:outline-none"}
                                value={observacoes}
                                onChange={(e) => setObservacoes(e.target.value)}
                            />
                            <div className="text-xs text-muted-foreground text-right">
                                {observacoes.length} caractere{observacoes.length === 1 ? "" : "s"}
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </>
    )

    const blocoMateriais = (
        <>
            {/* ---------------------------------------------------------------
       *                          ETAPA 2
       * --------------------------------------------------------------- */}
            <Card className="mt-4">
                <CardHeader className="p-4">
                    <div className="flex justify-between items-start sm:items-center">
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-xs">Etapa 2</Badge>
                            <CardTitle className="text-lg">Materiais</CardTitle>
                        </div>
                        <Button variant="ghost" size="sm" onClick={clearEtapa2} className="text-red-500 hover:text-red-700">
                            <Trash className="h-4 w-4 mr-1" /> Limpar
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="p-4 space-y-6">
                    {/* Filtros / parâmetros: quebram linha em vez de rolar (em 1366 com a
                        lateral aberta o "Calcular" ficava fora da tela); no celular, as
                        medidas ficam lado a lado e o resto ocupa a largura toda */}
                    <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4">
                        {!estudio && (<>
                        <div className="col-span-2 flex flex-col gap-1">
                            <Label htmlFor={FIELD_IDS.tipoObra}>Tipo de Obra</Label>
                            <Select key={obraResetKey} value={tipoObra ?? undefined} onValueChange={v => setTipoObra(v)}>
                                <SelectTrigger id={FIELD_IDS.tipoObra} className={cn("w-full sm:w-56", styleForTriggerId(selectedTipoId))}>
                                    <SelectValue placeholder="Selecione" />
                                </SelectTrigger>
                                <SelectContent>
                                    {tiposObra.map((t) => (
                                        <SelectItem
                                            key={t.id}
                                            value={t.tipo_obra}
                                            className={styleForItemId(t.id)}
                                        >
                                            {t.tipo_obra}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>



                        {isCobertaL ? (
                            ([
                                ["larguraMaior", "Largura maior"],
                                ["larguraMenor", "Largura menor"],
                                ["comprimentoMaior", "Comprimento maior"],
                                ["comprimentoMenor", "Comprimento menor"],
                            ] as const).map(([k, label]) => (
                                <div key={k} className="flex flex-col gap-1">
                                    <Label htmlFor={FIELD_IDS[k]}>{label} (m)</Label>
                                    <Input
                                        id={FIELD_IDS[k]}
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={dim[k]}
                                        onChange={e => {
                                            const v = Math.max(0, Number(e.target.value))
                                            setDim(p => ({ ...p, [k]: Number.isFinite(v) ? v : 0 }))
                                        }}
                                        className="w-full sm:w-32"
                                    />
                                </div>
                            ))
                        ) : (
                            ([
                                ["largura", "Largura"],
                                ["comprimento", "Comprimento"],
                            ] as const).map(([k, label]) => (
                                <div key={k} className="flex flex-col gap-1">
                                    <Label htmlFor={FIELD_IDS[k]}>{label} (m)</Label>
                                    <Input
                                        id={FIELD_IDS[k]}
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={dim[k]}
                                        onChange={e => {
                                            const v = Math.max(0, Number(e.target.value))
                                            setDim(p => ({ ...p, [k]: Number.isFinite(v) ? v : 0 }))
                                        }}
                                        className="w-full sm:w-32"
                                    />
                                </div>
                            ))
                        )}
                        </>)}

                        {campoFornecedor}
                        {campoStain}

                        {/* aria-disabled em vez de disabled: botão desabilitado perde o foco
                            e quem calcula pelo teclado ia parar no body */}
                        <Button
                            onClick={handleCalcular}
                            aria-disabled={loadingCalc}
                            className="col-span-2 w-full sm:w-auto sm:min-w-[132px] aria-disabled:cursor-progress aria-disabled:opacity-70"
                        >
                            {loadingCalc ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-1 animate-spin" /> Calculando…
                                </>
                            ) : (
                                <>
                                    <Calculator className="h-4 w-4 mr-1" /> Calcular
                                </>
                            )}
                        </Button>
                    </div>



                    {tabelasPorCategoria}
                </CardContent>
            </Card>
        </>
    )

    const blocoPreco = (
        <>
            {/* ---------------------------------------------------------------
       *                          ETAPA 3
       * --------------------------------------------------------------- */}
            <Card className={cn("mt-4", estudio && cartaoEstudio)}>
                <CardHeader className={estudio ? cabecalhoCartaoEstudio : "p-4"}>
                    {estudio ? <TituloSecao n={3} titulo="Preço e margem" /> : (
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">Etapa 3</Badge>
                        <CardTitle className="text-lg">Resumo do Pedido</CardTitle>
                    </div>
                    )}
                </CardHeader>

                <CardContent className={cn("p-4 grid grid-cols-1 gap-4", estudio ? "xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start" : "xl:grid-cols-2")}>
                    {/* Totais por Categoria */}
                    <Card className={estudio ? painelEstudio : "shadow-sm"}>
                        <CardHeader className="p-3">
                            <div className="flex justify-between items-center gap-2">
                                {estudio
                                    ? <h3 className="text-sm font-semibold text-[#2c201b]">Composição do preço</h3>
                                    : <CardTitle className="text-sm">Totais por Categoria</CardTitle>}

                                <div className="flex gap-1">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className={estudio ? operationalListIconButtonClass : "text-marromEscuro"}
                                        onClick={() => setHideTotals(p => !p)}
                                        aria-label={hideTotals ? "Mostrar valores" : "Ocultar valores"}
                                        title={hideTotals ? "Mostrar valores" : "Ocultar valores"}
                                    >
                                        {hideTotals ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </Button>

                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className={estudio ? cn(operationalListGhostButtonClass, "h-8 gap-1") : "flex items-center gap-1 bg-bege text-marromEscuro hover:bg-bege/70"}
                                        onClick={resetTotais}
                                        title={estudio ? "Refaz os valores a partir da lista de materiais" : undefined}
                                    >
                                        <RotateCcw className="h-4 w-4" /> {estudio ? "Recalcular pela lista" : "Resetar Valores"}
                                    </Button>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="p-3">
                            <Table>
                                <TableBody>
                                    {(Object.entries(totEdit) as [TotKey, number][]).map(([k]) => (
                                        <TableRow key={k}>
                                            {/* rótulo quebra linha no celular para o valor caber na tela */}
                                            <TableCell className="whitespace-normal">{estudio ? (ROTULO_TOTAL_ESTUDIO[k] ?? displayLabel[k]) : displayLabel[k]}</TableCell>

                                            <TableCell className="pr-0">
                                                {hideTotals ? (
                                                    <div className="text-right">••••••</div>
                                                ) : (
                                                    <div className="flex justify-end items-center gap-2">
                                                        <span className="text-muted-foreground">R$</span>
                                                        <input
                                                            inputMode="decimal"
                                                            aria-label={`${estudio ? (ROTULO_TOTAL_ESTUDIO[k] ?? displayLabel[k]) : displayLabel[k]} (R$)`}
                                                            className="w-28 sm:w-36 h-8 rounded-md border border-input px-2 text-right"
                                                            value={totEditStr[k] ?? ""}
                                                            onFocus={(e) => {
                                                                // Ao focar, tira qualquer formatação residual e volta para modo editável
                                                                const num = parseEditable(e.target.value)
                                                                setTotEditStr((p) => ({ ...p, [k]: toEditable(num) }))
                                                            }}
                                                            onChange={(e) => {
                                                                // Digitação NATURAL: aceita só dígitos e vírgula, sem milhar
                                                                const raw = e.target.value
                                                                const filtered = raw.replace(/[^\d,]/g, "")
                                                                setTotEditStr((p) => ({ ...p, [k]: filtered }))
                                                                // Atualiza o numérico em tempo real para manter os cálculos corretos
                                                                const num = parseEditable(filtered)
                                                                setTotEdit((p) => ({ ...p, [k]: num }))
                                                            }}
                                                            onBlur={(e) => {
                                                                // Ao sair, mostramos bonito (BRL) na string — opcional
                                                                // Se preferir manter SEM milhar também no blur, troque por toEditable(num).
                                                                const num = parseEditable(e.target.value)
                                                                setTotEditStr((p) => ({ ...p, [k]: formatBR(num) }))
                                                                setTotEdit((p) => ({ ...p, [k]: num }))
                                                            }}
                                                        />
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}

                                    <TableRow className="font-semibold border-t">
                                        <TableCell>{estudio ? "Total geral" : "Total Geral"}</TableCell>
                                        <TableCell className="text-right">
                                            {hideTotals ? "••••••" : formatBR(somaTotal)}
                                        </TableCell>
                                    </TableRow>

                                    {/* Margem Indicator */}
                                    <TableRow>
                                        <TableCell className="whitespace-normal font-medium text-muted-foreground">{estudio ? "Margem bruta estimada (meta 15%)" : "Margem Bruta (aprox)"}</TableCell>
                                        <TableCell className="text-right">
                                            {(() => {
                                                if (hideTotals) return "••••••"
                                                const vals = Object.values(telhaValores).flatMap(v => [v.pix, v.x10, v.x18])
                                                const maxVal = vals.length ? Math.max(...vals) : 0
                                                const margem = maxVal > 0 ? (totEdit.empresaGD / maxVal) : 0

                                                if (margem === 0) return estudio ? "—" : "-"

                                                const pct = Math.round(margem * 100)
                                                let color = estudio ? "text-red-700" : "text-red-600"
                                                if (pct >= 15) color = estudio ? "text-green-700" : "text-green-600"
                                                else if (pct >= 10) color = estudio ? "text-amber-700" : "text-yellow-600"

                                                return <span className={`font-bold ${color}`}>{pct}%</span>
                                            })()}
                                        </TableCell>
                                    </TableRow>
                                </TableBody>


                            </Table>

                            {/* item a R$ 0 baixa o custo e infla a margem: avisa junto dos totais */}
                            {totalSemPreco > 0 ? (
                                <p className="mt-3 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                    <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>
                                        {categoriasSemPreco.map(c => CATEGORIA_LABEL[c]).join(" e ")}{" "}
                                        {categoriasSemPreco.length > 1 ? "incluem" : "inclui"} {contarItens(totalSemPreco)} sem preço:
                                        a margem está maior do que a real.
                                    </span>
                                </p>
                            ) : null}
                        </CardContent>
                    </Card>

                    {/* Telhas – valores fixos */}
                    <Card className={estudio ? painelEstudio : "shadow-sm"}>
                        <CardHeader className="p-3">
                            {estudio ? (
                                <div>
                                    <h3 className="text-sm font-semibold text-[#2c201b]">Preço ao cliente por telha</h3>
                                    <p className="mt-0.5 text-xs text-[#7b705f]">
                                        A proposta leva o fornecedor marcado de cada telha. O mais barato já vem marcado.
                                    </p>
                                </div>
                            ) : (
                            <CardTitle className="text-sm">Telhas – valores fixos*</CardTitle>
                            )}
                        </CardHeader>
                        <CardContent className="p-3">
                            {(() => {
                                const telhasOrdenadas = [...materiais.telhas].sort((a, b) =>
                                    a.nome.trim().localeCompare(b.nome.trim(), "pt-BR")
                                )
                                return (
                                    <Table className={estudio ? "text-[13px] [&_td]:px-2 [&_th]:px-2" : undefined}>
                                        <TableHeader>
                                            <TableRow className={estudio ? cn(operationalListTableHeadClass, operationalListTableHeadRowClass) : "bg-bege"}>
                                                <TableHead className={cn(thEstudio, estudio ? "w-[5.5rem]" : "w-16")}>{estudio ? "Na proposta" : "Proposta"}</TableHead>
                                                <TableHead className={cn(thEstudio, estudio && "px-2")}>{estudio ? "Telha" : "Tipo"}</TableHead>
                                                <TableHead className={cn(thEstudio, estudio && "px-2")}>Fornecedor</TableHead>
                                                <TableHead className={cn(thEstudio, estudio && "px-2", "text-right")}>Pix</TableHead>
                                                <TableHead className={cn(thEstudio, estudio && "px-2", "text-right")}>10×</TableHead>
                                                <TableHead className={cn(thEstudio, estudio && "px-2", "text-right")}>18×</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {telhasOrdenadas.map((t, index) => {
                                                const selecionada = t.proposta !== false
                                                const v = makePagto(somaTotal, custoTelha({ quantidade: t.quantidade, preco: t.preco, frete: t.frete ?? 0 }))
                                                const primeiraDoTipo =
                                                    index === 0 || telhasOrdenadas[index - 1].nome.trim() !== t.nome.trim()
                                                const group = getTileGroup(t.nome)

                                                return (
                                                    <TableRow
                                                        key={`${t.nome}-${t.fornecedorId ?? "s/f"}`}
                                                        className={estudio ? (selecionada ? "bg-[#f6f2e7]" : "text-[#7b705f]") : selecionada ? "bg-green-50/60" : "opacity-60"}
                                                    >
                                                        <TableCell>
                                                            <Checkbox
                                                                checked={selecionada}
                                                                onCheckedChange={() =>
                                                                    setMateriais((m) => ({
                                                                        ...m,
                                                                        telhas: selecionarFornecedor(m.telhas as any, t.nome, t.fornecedorId ?? null) as any,
                                                                    }))
                                                                }
                                                                aria-label={`Usar ${t.fornecedorNome ?? "sem fornecedor"} para ${t.nome}`}
                                                            />
                                                        </TableCell>
                                                        <TableCell className="flex items-center gap-2">
                                                            {group && primeiraDoTipo && (
                                                                <div className={`w-3 h-3 rounded-full ${GROUP_CONFIG[group].color}`} title={`Grupo: ${group}`} />
                                                            )}
                                                            <span className={primeiraDoTipo ? "font-medium" : "text-muted-foreground text-xs"}>{t.nome}</span>
                                                        </TableCell>
                                                        <TableCell>{t.fornecedorNome ?? "—"}</TableCell>
                                                        <TableCell className="text-right">{formatBR(v.pix)}</TableCell>
                                                        <TableCell className="text-right">{formatBR(v.x10)}</TableCell>
                                                        <TableCell className="text-right">{formatBR(v.x18)}</TableCell>
                                                    </TableRow>
                                                )
                                            })}
                                        </TableBody>
                                    </Table>
                                )
                            })()}
                            {materiais.telhas.length === 0 && estudio ? (
                                <p className="px-2 py-4 text-center text-sm text-[#7b705f]">Os preços aparecem quando a lista tiver telhas.</p>
                            ) : null}
                            {!estudio && (
                            <p className="mt-2 text-xs text-marromEscuro/60">
                                * A proposta vai com o fornecedor marcado de cada telha (pré-marcado o mais barato).
                            </p>
                            )}
                        </CardContent>
                    </Card>
                </CardContent>
            </Card>
        </>
    )

    const blocoProposta = (
        <>
            {/* ---------------------------------------------------------------
       *                          ETAPA 4
       * --------------------------------------------------------------- */}
            <Card className={cn("mt-4", estudio && cartaoEstudio)}>
                <CardHeader className={estudio ? cabecalhoCartaoEstudio : "p-4"}>
                    {estudio ? <TituloSecao n={5} titulo="Proposta" /> : (
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">Etapa 4</Badge>
                        <CardTitle className="text-lg">Gerar Proposta</CardTitle>
                    </div>
                    )}
                    <CardDescription className={cn("text-sm mt-1", estudio ? "text-muted-foreground" : "text-black")}>
                        {estudio
                            ? "Gera o slide e o PDF e salva o orçamento. Os links aparecem aqui."
                            : "Ao gerar, a proposta será criada e os links aparecerão abaixo. O título pode ser automático ou manual."}
                    </CardDescription>
                </CardHeader>

                <CardContent className="p-4 space-y-5">
                    {estudio && (
                        <div className="flex max-w-md flex-col gap-1">
                            <Label htmlFor="titulo" className="text-sm font-medium">Título do orçamento</Label>
                            <Input
                                id="titulo"
                                type="text"
                                placeholder="Em branco, usa cliente e tipo de obra"
                                value={titulo}
                                onChange={e => setTitulo(e.target.value)}
                            />
                        </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <Button
                                className={cn("min-w-[140px]", estudio ? operationalListPrimaryButtonClass : "bg-bege text-marromEscuro hover:bg-marromEscuro/90")}
                                onClick={onClickGerarAgora}
                                disabled={loadingPDF}
                            >
                                {loadingPDF ? "Gerando…" : estudio ? "Gerar proposta" : "Gerar Proposta"}
                            </Button>

                            <span className={cn("text-xs", estudio ? "text-muted-foreground" : "text-marromEscuro/70")}>{estudio ? "Salva o orçamento junto" : "Salva automaticamente"}</span>

                        </div>
                    </div>

                    <div className={cn("grid gap-5", estudio && "sm:grid-cols-2 sm:gap-4")}>

                        {/* Link do Slide */}
                        <div className="grid gap-2">
                            <Label className="text-sm" htmlFor={estudio ? "link-slide" : undefined}>{estudio ? "Link do slide" : "Link do Slide"}</Label>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className={estudio ? cn(operationalListMutedButtonClass, "w-9 shrink-0 px-0") : "bg-bege text-marromEscuro hover:bg-bege/80"}
                                    disabled={!links.slide}
                                    aria-label="Abrir o slide em nova aba"
                                    title={links.slide ? "Abrir em nova aba" : estudio ? "Gere a proposta para ter o link" : "Sem link ainda"}
                                    onClick={() =>
                                        links.slide && window.open(links.slide, "_blank", "noopener,noreferrer")
                                    }
                                >
                                    <ArrowUpRight className="h-4 w-4" />
                                </Button>

                                <Input
                                    value={links.slide ?? ""}
                                    onChange={(e) => setLinks((prev) => ({ ...prev, slide: e.target.value }))}
                                    id={estudio ? "link-slide" : undefined}
                                    placeholder={estudio ? "Aparece aqui depois de gerar. Também dá para colar." : "Cole ou gere o link do slide"}
                                    className="flex-1"
                                />

                                {/* aqui usamos o botão reaproveitável */}
                                <CopyLinkButton value={links.slide ?? ""} label="Copiar link do Slide" className={estudio ? cn(operationalListMutedButtonClass, "w-9 shrink-0 px-0") : undefined} />
                            </div>
                        </div>

                        {/* Link do PDF */}
                        <div className="grid gap-2">
                            <Label className="text-sm" htmlFor={estudio ? "link-pdf" : undefined}>{estudio ? "Link do PDF" : "Link do PDF"}</Label>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className={estudio ? cn(operationalListMutedButtonClass, "w-9 shrink-0 px-0") : "bg-bege text-marromEscuro hover:bg-bege/80"}
                                    disabled={!links.pdf}
                                    aria-label="Abrir o PDF em nova aba"
                                    title={links.pdf ? "Abrir em nova aba" : estudio ? "Gere a proposta para ter o link" : "Sem link ainda"}
                                    onClick={() =>
                                        links.pdf && window.open(links.pdf, "_blank", "noopener,noreferrer")
                                    }
                                >
                                    <ArrowUpRight className="h-4 w-4" />
                                </Button>

                                <Input
                                    value={links.pdf ?? ""}
                                    onChange={(e) => setLinks((prev) => ({ ...prev, pdf: e.target.value }))}
                                    id={estudio ? "link-pdf" : undefined}
                                    placeholder={estudio ? "Aparece aqui depois de gerar. Também dá para colar." : "Cole ou gere o link do PDF"}
                                    className="flex-1"
                                />

                                {/* aqui também */}
                                <CopyLinkButton value={links.pdf ?? ""} label="Copiar link do PDF" className={estudio ? cn(operationalListMutedButtonClass, "w-9 shrink-0 px-0") : undefined} />
                            </div>
                        </div>


                    </div>
                </CardContent>
            </Card>
        </>
    )

    // ----- Estúdio: desenho primeiro, com o preço ao lado; cliente e proposta no fim -----
    const margemEstudio = (() => {
        const vals = Object.values(telhaValores).flatMap(v => [v.pix, v.x10, v.x18])
        const maior = vals.length ? Math.max(...vals) : 0
        return maior > 0 && totEdit.empresaGD > 0 ? Math.round((totEdit.empresaGD / maior) * 100) : null
    })()
    const temLista = materiais.madeiras.length > 0
    const rotuloTile = "text-[11px] font-medium uppercase tracking-[0.08em] text-[#7b705f]"
    const resumoEstudio = (
        <dl className="grid grid-cols-2 gap-2" aria-live="polite">
            <div className={cn(operationalListSubtlePanelClass, "px-3 py-2")}>
                <dt className={rotuloTile}>Total geral</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums text-[#2c201b]">
                    {!temLista ? "—" : hideTotals ? "••••••" : formatBR(somaTotal)}
                </dd>
            </div>
            <div className={cn(operationalListSubtlePanelClass, "px-3 py-2")}>
                <dt className={rotuloTile}>Margem bruta</dt>
                <dd className={cn(
                    "mt-0.5 text-lg font-semibold tabular-nums",
                    margemEstudio === null || hideTotals ? "text-[#2c201b]" : margemEstudio >= 15 ? "text-green-700" : margemEstudio >= 10 ? "text-amber-700" : "text-red-700",
                )}>
                    {margemEstudio === null ? "—" : hideTotals ? "••••••" : `${margemEstudio}%`}
                </dd>
            </div>
        </dl>
    )
    const qtdItens = materiais.madeiras.length + materiais.materiaisGerais.length
    const notaLista = !temLista
        ? null
        : `${qtdItens} ${qtdItens === 1 ? "item" : "itens"}${totalSemPreco > 0 ? ` · ${contarItens(totalSemPreco)} sem preço` : ""}`

    const cabecalhoEstudio = (
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 className="hidden text-2xl font-bold tracking-tight text-[#393316] sm:block">
                    {isEdit ? "Editar orçamento" : "Estúdio de orçamento"}
                </h1>
                <p className="text-sm text-muted-foreground sm:mt-1">Desenhe a coberta, confira a lista e gere a proposta.</p>
            </div>
            <Button variant="outline" size="sm" className={operationalListMutedButtonClass} onClick={clearAll}>
                <Trash className="mr-1 h-4 w-4" /> Limpar tudo
            </Button>
        </header>
    )

    const blocoProjetoEstudio = (
        <>
            <SecaoEstudio
                n={1}
                titulo="Projeto"
                acoes={
                    <Button variant="outline" size="sm" className={operationalListMutedButtonClass} onClick={clearEtapa2}>
                        <Trash className="mr-1 h-4 w-4" /> Limpar desenho
                    </Button>
                }
            >
                <EstudioPainel
                    projeto={projeto}
                    onChange={setProjeto}
                    status={statusLista}
                    onTentarDeNovo={() => { setChaveFalhou(null) }}
                    resumo={resumoEstudio}
                    extras={<>{campoFornecedor}{campoStain}</>}
                />
            </SecaoEstudio>

            <SecaoEstudio n={2} titulo="Lista de materiais" nota={notaLista}>
                <div
                    aria-busy={statusLista === "atualizando"}
                    className={cn("space-y-6 transition-opacity", temLista && statusLista !== "em-dia" && "opacity-50")}
                >
                    {!temLista && (
                        <p className="rounded-lg border border-dashed border-[#ddd7cc] px-4 py-6 text-center text-sm text-muted-foreground">
                            {statusLista === "sem-fornecedor"
                                ? "Escolha o fornecedor ao lado do desenho. A lista e o preço saem na hora."
                                : "Calculando a lista do desenho…"}
                        </p>
                    )}
                    {tabelasPorCategoria}
                </div>
            </SecaoEstudio>
        </>
    )

    return (
        <PageLayout
            links={[
                { label: "Home", href: "/" },
                { label: "Listar Orçamentos", href: "/orcamento" },
                { label: isEdit ? "Editar Orçamento" : estudio ? "Estúdio de orçamento" : "Gerar Orçamento", href: isEdit && orcamentoId ? `/Orcamento/edit/${orcamentoId}` : estudio ? "/orcamento/estudio" : "/Orcamento/new" },
            ]}
            headerActions={
                <>
                    {isEdit && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-8 min-w-[130px]"
                            onClick={abrirModalSalvarCopia}
                            disabled={loadingSave || loadingPDF}
                            title="Cria um novo orçamento a partir deste"
                        >
                            <Copy className="h-4 w-4 mr-1" />
                            Salvar Cópia
                        </Button>
                    )}

                    <Button
                        size="sm"
                        className={cn("h-8 min-w-[150px]", estudio ? operationalListPrimaryButtonClass : "bg-bege text-marromEscuro hover:bg-bege/80")}
                        onClick={isEdit ? showEditBlockedInfo : abrirModalSalvar}
                        disabled={loadingSave || loadingPDF}
                        title={
                            isEdit
                                ? "Edição temporariamente bloqueada. Use 'Salvar Cópia' para criar uma nova versão."
                                : "Salvar novo orçamento como rascunho"
                        }
                    >
                        <Save className="h-4 w-4 mr-1" />
                        {isEdit ? "Salvar Edição" : estudio ? "Salvar rascunho" : "Salvar Orçamento"}
                    </Button>
                </>
            }
        >



            {estudio ? (
                <>
                    {cabecalhoEstudio}
                    {blocoProjetoEstudio}
                    {blocoPreco}
                    {blocoCliente}
                    {blocoProposta}
                </>
            ) : (
                <>
                    {blocoCabecalho}
                    {blocoCliente}
                    {blocoMateriais}
                    {blocoPreco}
                    {blocoProposta}
                </>
            )}

            {/* ---------------------------------------------------------------
       *                       Botões finais + Modal
       * --------------------------------------------------------------- */}
            <div className="flex justify-between mt-4">
                <Button variant="secondary" onClick={() => router.push(estudio ? "/orcamento" : "/")}>
                    {estudio ? "Voltar para orçamentos" : "Voltar"}
                </Button>
            </div>

            {/* Modal de título / salvar / gerar / salvar_copia */}
            {showModal && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
                    <div className="bg-white p-6 rounded-xl shadow-lg w-full max-w-md space-y-4">
                        <h2 className="text-lg font-semibold">Confirme o título do orçamento</h2>

                        <div className="flex flex-col gap-1">
                            <Label>Título</Label>
                            <Input value={tituloTemporario} onChange={e => setTituloTemporario(e.target.value)} />
                        </div>

                        <div className="flex justify-end gap-2 pt-4">
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    setShowModal(false)
                                    setModalMode(null)
                                    setTituloTemporario("")
                                }}
                            >
                                Cancelar
                            </Button>

                            <Button
                                variant="success"
                                onClick={async () => {
                                    if (!tituloTemporario.trim()) return
                                    setTitulo(tituloTemporario)
                                    setShowModal(false)

                                    // CREATE: manter comportamento existente
                                    if (modalMode === "salvar" && !isEdit) {
                                        try {
                                            if (!ensureClienteAssociado()) return
                                            setLoadingSave(true)
                                            const telhaValoresAtual = calcTelhaValores(materiais.telhas, somaTotal)
                                            const payloadRascunho = {
                                                clienteId: Number(clienteId),
                                                cliente: form,
                                                parametros: (buildDbPayload().parametros as any),
                                                materiais,
                                                totais: totEdit,
                                                telhaValores: telhaValoresAtual,
                                                titulo: tituloTemporario,
                                                fornecedorId: fornecedorSel ? Number(fornecedorSel) : null,
                                                observacoes: (observacoes || "").trim() || null,
                                            }
                                            console.log("payload create (rascunho)", payloadRascunho)
                                            const novoId = await salvarRascunhoAPI(payloadRascunho)

                                            await logOrcamentoWebhook({
                                                acao: "CRIAR_RASCUNHO_ORCAMENTO",
                                                orcamentoId: novoId,
                                                titulo: tituloTemporario,
                                                cliente: buildClienteLog(),
                                                usuario: usuarioLog,
                                                dadosOrcamento: payloadRascunho,
                                            })

                                            toast.success("Rascunho salvo com sucesso!")
                                            setModalSucessoAberto(true)
                                        } catch (err: unknown) {
                                            const msg = err instanceof Error ? err.message : "Erro ao salvar rascunho"
                                            toast.error(msg)
                                        } finally {
                                            setLoadingSave(false)
                                        }
                                        return
                                    }

                                    // EDIT: salvar atualização (UPDATE)
                                    if (modalMode === "salvar" && isEdit) {
                                        try {
                                            if (!orcamentoId) throw new Error("ID do orçamento ausente.")
                                            setLoadingSave(true)
                                            const payloadUpdate: UpdateOrcamentoInput = {
                                                ...buildDbPayload(),
                                                titulo: tituloTemporario.trim(),
                                            }
                                            await updateOrcamentoAPI(orcamentoId, payloadUpdate)

                                            await logOrcamentoWebhook({
                                                acao: "EDITAR_ORCAMENTO",
                                                orcamentoId,
                                                titulo: tituloTemporario.trim(),
                                                cliente: buildClienteLog(),
                                                usuario: usuarioLog,
                                                dadosOrcamento: payloadUpdate,
                                            })

                                            toast.success("Orçamento atualizado com sucesso!")
                                        } catch (err: unknown) {
                                            const msg = err instanceof Error ? err.message : "Erro ao atualizar orçamento"
                                            toast.error(msg)
                                        } finally {
                                            setLoadingSave(false)
                                        }
                                        return
                                    }

                                    // EDIT: salvar cópia (INSERT novo) — agora com redirecionamento
                                    if (modalMode === "salvar_copia" && isEdit) {
                                        try {
                                            if (!ensureClienteAssociado()) return
                                            setLoadingSave(true)
                                            const telhaValoresAtual = calcTelhaValores(materiais.telhas, somaTotal)

                                            // se não tiver links, gravamos como rascunho; se tiver, como definitivo
                                            if (links.slide || links.pdf) {
                                                const payloadCopia = {
                                                    clienteId: Number(clienteId),
                                                    cliente: form,
                                                    parametros: (buildDbPayload().parametros as any),
                                                    materiais,
                                                    totais: totEdit,
                                                    telhaValores: telhaValoresAtual,
                                                    links: { slideUrl: links.slide ?? "", pdfUrl: links.pdf ?? "" },
                                                    titulo: tituloTemporario,
                                                    fornecedorId: fornecedorSel ? Number(fornecedorSel) : null,
                                                    observacoes: (observacoes || "").trim() || null,
                                                }
                                                const novoId = await salvarOrcamentoAPI(payloadCopia)

                                                await logOrcamentoWebhook({
                                                    acao: "CRIAR_COPIA_ORCAMENTO",
                                                    orcamentoId: novoId,
                                                    titulo: tituloTemporario,
                                                    cliente: buildClienteLog(),
                                                    usuario: usuarioLog,
                                                    dadosOrcamento: payloadCopia,
                                                })

                                                toast.success("Cópia salva como novo orçamento!")
                                                router.push(`/orcamento/edit/${novoId}`) // <<<<<< REDIRECIONA PARA A CÓPIA
                                            } else {
                                                const payloadCopiaRascunho = {
                                                    clienteId: Number(clienteId),
                                                    cliente: form,
                                                    parametros: (buildDbPayload().parametros as any),
                                                    materiais,
                                                    totais: totEdit,
                                                    telhaValores: telhaValoresAtual,
                                                    titulo: tituloTemporario,
                                                    fornecedorId: fornecedorSel ? Number(fornecedorSel) : null,
                                                    observacoes: (observacoes || "").trim() || null,
                                                }
                                                const novoId = await salvarRascunhoAPI(payloadCopiaRascunho)

                                                await logOrcamentoWebhook({
                                                    acao: "CRIAR_COPIA_ORCAMENTO",
                                                    orcamentoId: novoId,
                                                    titulo: tituloTemporario,
                                                    cliente: buildClienteLog(),
                                                    usuario: usuarioLog,
                                                    dadosOrcamento: payloadCopiaRascunho,
                                                })

                                                toast.success("Cópia salva como rascunho!")
                                                router.push(`/orcamento/edit/${novoId}`) // <<<<<< REDIRECIONA PARA A CÓPIA (rascunho)
                                            }

                                        } catch (err: unknown) {
                                            const msg = err instanceof Error ? err.message : "Erro ao salvar cópia"
                                            toast.error(msg)
                                        } finally {
                                            setLoadingSave(false)
                                        }
                                        return
                                    }


                                    if (modalMode === "gerar") {
                                        const rawTitle = tituloTemporario.trim().replace(/\s+/g, " ")
                                        const normForCompare = normalize(rawTitle)
                                        setTituloConfirmado(true)
                                        setTituloSnap(normForCompare)
                                        setAutoTituloSnap(normalize(gerarTituloAutomatico()))
                                        await handleGerarProposta(rawTitle)
                                    }

                                }}
                                disabled={!tituloTemporario.trim() || loadingSave || loadingPDF}
                            >
                                Confirmar
                            </Button>

                        </div>
                    </div>
                </div>
            )}

            <ClienteModal
                open={clienteModalOpen}
                mode={clienteModalMode}
                clienteId={clienteModalClienteId ?? undefined}
                prefill={clienteModalPrefill}
                cidades={cidades}
                onClose={() => setClienteModalOpen(false)}
                onSaved={onClienteSaved}
            />


            {/* Confirmação antes de gerar com item sem preço. O padrão (foco inicial,
                botão principal) é voltar e digitar; gerar assim mesmo fica de lado. */}
            <AlertDialog open={confirmSemPrecoAberto} onOpenChange={setConfirmSemPrecoAberto}>
                <AlertDialogContent
                    onCloseAutoFocus={focarCampoAoFechar}
                    className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>Gerar a proposta com itens sem preço?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {totalSemPreco === 1 ? "Este item entra" : `Estes ${totalSemPreco} itens entram`} com R$ 0
                            e a proposta sai mais barata do que deveria.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    <div className="space-y-3 text-sm">
                        {categoriasSemPreco.map(cat => (
                            <div key={cat}>
                                <p className="font-medium">
                                    {cat === "madeiras" && fornecedorNome ? `Madeiras — ${fornecedorNome}` : CATEGORIA_LABEL[cat]}
                                </p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                                    {semPrecoPorCategoria[cat].map(m => (
                                        <li key={m.id}>
                                            {cat === "madeiras"
                                                // espaço inquebrável: "4 × 3,5 m" não parte no celular
                                                ? `${m.componente || "Sem componente"} · ${m.nome} · ${m.quantidade} × ${formatTamanho(m.tamanho) || "?"} m`
                                                : `${m.nome}${cat === "telhas" && m.fornecedorNome ? ` (${m.fornecedorNome})` : ""} · qtd. ${m.quantidade}`}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>

                    <AlertDialogFooter>
                        <AlertDialogAction variant="secondary" onClick={seguirParaGerar}>
                            Gerar assim mesmo
                        </AlertDialogAction>
                        <AlertDialogCancel variant="default" onClick={voltarParaPrimeiraSemPreco}>
                            Voltar e digitar o preço
                        </AlertDialogCancel>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <ModalSucessoProposta
                open={modalSucessoAberto}
                onClose={() => setModalSucessoAberto(false)}
                slideUrl={links.slide}
                clearAll={clearAll}
            />

        </PageLayout>
    )
}
