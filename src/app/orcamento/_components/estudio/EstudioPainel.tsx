"use client"

import { useEffect, useId, useMemo, useState, type ReactNode } from "react"
import { AlertTriangle, ChevronDown, Loader2, Minus, Plus, RotateCcw, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import {
    MIN_APOIOS,
    PADRAO_AVANCADO,
    apoiosDoProjeto,
    calcularProjeto,
    type Apoio,
    type ApoioTraseiro,
    type LinhaApoio,
    type Espessura,
    type ParametrosAvancados,
    type Projeto,
    type TipoPeca,
} from "@/lib/estudio/motor"

import { ESTILO_PECA, EstudioDesenho, type Vista } from "./EstudioDesenho"

export const PROJETO_INICIAL: Projeto = {
    versao: 1,
    apoioTraseiro: "pranchao",
    apoio: "coluna",
    espessura: "15",
    largura: 6,
    comprimento: 4,
}

const ESTRUTURAS: { valor: string; rotulo: string; apoioTraseiro: ApoioTraseiro; apoio: Apoio }[] = [
    { valor: "pranchao|coluna", rotulo: "Coluna", apoioTraseiro: "pranchao", apoio: "coluna" },
    { valor: "pranchao|pontalete", rotulo: "Pontalete", apoioTraseiro: "pranchao", apoio: "pontalete" },
    { valor: "linha-parede|pontalete", rotulo: "Linha na Parede", apoioTraseiro: "linha-parede", apoio: "pontalete" },
    { valor: "linha-parede|coluna", rotulo: "Linha na Parede + Coluna", apoioTraseiro: "linha-parede", apoio: "coluna" },
]

type CampoAvancado = {
    chave: keyof ParametrosAvancados
    rotulo: string
    unidade: string
    passo: number
    minimo: number
    /** Fator entre o valor guardado (metros, fração) e o valor mostrado (cm, %). */
    fator?: number
    soDesenho?: boolean
}

const CAMPOS_AVANCADOS: CampoAvancado[] = [
    { chave: "comprimentoTerceiroPranchao", rotulo: "Pranchão a mais a partir de", unidade: "m", passo: 0.5, minimo: 1 },
    { chave: "colunasPorPranchao", rotulo: "Colunas por pranchão", unidade: "un", passo: 1, minimo: 2 },
    { chave: "pontaletesPorPranchao", rotulo: "Pontaletes por pranchão", unidade: "un", passo: 1, minimo: 2 },
    { chave: "espacamentoTerca", rotulo: "Espaço entre terças", unidade: "m", passo: 0.1, minimo: 0.3 },
    { chave: "espacamentoCaibro", rotulo: "Espaço entre caibros", unidade: "cm", passo: 1, minimo: 10, fator: 100 },
    { chave: "sobraTerca", rotulo: "Beiral (sobra da terça)", unidade: "m", passo: 0.1, minimo: 0 },
    { chave: "pecaColunaTraseira", rotulo: "Peça da coluna traseira", unidade: "m", passo: 0.5, minimo: 1 },
    { chave: "pecaColunaFrontal", rotulo: "Peça da coluna frontal", unidade: "m", passo: 0.5, minimo: 1 },
    { chave: "pecaPontalete", rotulo: "Peça do pontalete", unidade: "m", passo: 0.5, minimo: 0.5 },
    { chave: "inclinacao", rotulo: "Caimento", unidade: "%", passo: 1, minimo: 5, fator: 100, soDesenho: true },
    { chave: "alturaFrente", rotulo: "Altura na frente", unidade: "m", passo: 0.1, minimo: 1.8, soDesenho: true },
]

const MAO_FRANCESA = "mao-francesa"
const PERSONALIZADA = "personalizada"
const ROTULO_APOIO: Record<Apoio, string> = { coluna: "coluna", pontalete: "pontalete" }
const MAX_PECAS = 6
const ROTULO_SECAO = "text-[11px] font-medium uppercase tracking-wide text-muted-foreground"

/** "1 coluna · 2 pontaletes" */
const resumoPecas = (pecas: Apoio[]) => {
    const partes = (["coluna", "pontalete"] as const)
        .map((t) => ({ t, n: pecas.filter((p) => p === t).length }))
        .filter(({ n }) => n > 0)
        .map(({ t, n }) => `${n} ${ROTULO_APOIO[t]}${n > 1 ? "s" : ""}`)
    return partes.length ? partes.join(" · ") : "Pranchão sem apoio"
}

/** Traseiro, Meio e Frente, pela posição do apoio na lista. */
const nomeApoio = (i: number, total: number) => {
    if (i === 0) return "Traseiro"
    if (i === total - 1) return "Frente"
    return total === 3 ? "Meio" : `Meio ${i}`
}

const ORDEM_LEGENDA: TipoPeca[] = ["linha-parede", "mao-francesa", "coluna", "pontalete", "pranchao", "terca", "barrote", "caibro", "beiral"]

/**
 * Campo numérico que deixa digitar à vontade: só repassa o valor quando ele é
 * válido e, ao sair do campo, volta a mostrar o que está valendo.
 */
function CampoNumero({ valor, minimo, onValor, ...resto }: {
    valor: number
    minimo: number
    onValor: (v: number) => void
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type" | "min">) {
    const [texto, setTexto] = useState(String(valor))
    useEffect(() => { setTexto((t) => (Number(t) === valor ? t : String(valor))) }, [valor])
    return (
        <Input
            {...resto}
            type="number"
            inputMode="decimal"
            min={minimo}
            value={texto}
            onChange={(e) => {
                setTexto(e.target.value)
                const v = Number(e.target.value)
                if (e.target.value.trim() !== "" && Number.isFinite(v) && v >= minimo) onValor(v)
            }}
            onBlur={() => setTexto(String(valor))}
        />
    )
}

/** Escolha entre poucas opções, todas à vista. */
function Segmento({ rotulo, valor, opcoes, onValor, compacto }: {
    /** Id do elemento que nomeia o grupo, ou o próprio nome. */
    rotulo: string
    valor: string
    opcoes: { valor: string; rotulo: string }[]
    onValor: (v: string) => void
    compacto?: boolean
}) {
    const nome = rotulo.includes(" ") ? { "aria-label": rotulo } : { "aria-labelledby": rotulo }
    return (
        <div role="radiogroup" {...nome} className={cn("grid auto-cols-fr grid-flow-col rounded-md border border-[var(--border-control)] bg-white p-0.5", compacto && "shrink-0")}>
            {opcoes.map((o) => (
                <button
                    key={o.valor}
                    type="button"
                    role="radio"
                    aria-checked={valor === o.valor}
                    onClick={() => valor !== o.valor && onValor(o.valor)}
                    className={cn(
                        "rounded-[5px] font-medium transition-colors",
                        compacto ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm",
                        valor === o.valor ? "bg-marromEscuro text-white" : "text-muted-foreground hover:bg-cinza hover:text-foreground",
                    )}
                >
                    {o.rotulo}
                </button>
            ))}
        </div>
    )
}

/** Como a lista de materiais está em relação ao desenho. */
export type StatusLista = "em-dia" | "atualizando" | "sem-fornecedor" | "erro"

type Props = {
    projeto: Projeto
    /** Recebe uma função sobre o projeto atual, para dois ajustes seguidos não se atropelarem. */
    onChange: (atualizar: (atual: Projeto) => Projeto) => void
    status: StatusLista
    onTentarDeNovo?: () => void
    /** Total e margem, acima da bandeja. */
    resumo?: ReactNode
    /** Campos que também definem a lista (fornecedor, stain), dentro da bandeja. */
    extras?: ReactNode
}

export function EstudioPainel({ projeto, onChange, status, onTentarDeNovo, resumo, extras }: Props) {
    const uid = useId()
    const [vista, setVista] = useState<Vista>("aerea")
    const [destaque, setDestaque] = useState<TipoPeca | null>(null)
    const [avancadoAberto, setAvancadoAberto] = useState(false)

    const medidasOk = projeto.largura > 0 && projeto.comprimento > 0
    const resultado = useMemo(() => (medidasOk ? calcularProjeto(projeto) : null), [projeto, medidasOk])

    const avancado = projeto.avancado ?? {}
    const ajustar = (parcial: Partial<Projeto>) => onChange((atual) => ({ ...atual, ...parcial }))
    const setAvancado = (chave: keyof ParametrosAvancados, valor: number | null) =>
        onChange((atual) => {
            const proximo = { ...(atual.avancado ?? {}) }
            if (valor === null || valor === PADRAO_AVANCADO[chave]) delete proximo[chave]
            else proximo[chave] = valor
            return { ...atual, avancado: Object.keys(proximo).length ? proximo : undefined }
        })

    const maoFrancesa = projeto.estrutura === "mao-francesa"
    const apoiosNaMao = Boolean(projeto.apoios)
    const apoios = maoFrancesa ? [] : apoiosDoProjeto(projeto)
    const estruturaAtual = maoFrancesa ? MAO_FRANCESA : apoiosNaMao ? PERSONALIZADA : `${projeto.apoioTraseiro}|${projeto.apoio}`
    const contagem = (tipo: TipoPeca) => resultado?.pecas.filter((p) => p.tipo === tipo).length ?? 0

    // Qualquer mexida nos apoios parte dos que estão valendo e passa a valer no lugar da regra.
    const mudarApoios = (mudar: (lista: LinhaApoio[]) => LinhaApoio[]) =>
        onChange((atual) => ({ ...atual, apoios: mudar(apoiosDoProjeto(atual).map((a) => (a.tipo === "pranchao" ? { ...a, pecas: [...a.pecas] } : a))) }))
    const mudarApoio = (i: number, novo: LinhaApoio) => mudarApoios((lista) => lista.map((a, j) => (j === i ? novo : a)))
    const adicionarApoio = () =>
        mudarApoios((lista) => {
            const ultimo = [...lista].reverse().find((a) => a.tipo === "pranchao")
            return [...lista, { tipo: "pranchao", pecas: ultimo?.tipo === "pranchao" ? [...ultimo.pecas] : ["coluna", "coluna"] }]
        })

    // Parâmetro que não está em uso some do avançado, para não parecer que vale.
    const temPeca = (tipo: Apoio) => apoios.some((a) => a.tipo === "pranchao" && a.pecas.includes(tipo))
    const camposVisiveis = CAMPOS_AVANCADOS.filter((c) => {
        if (maoFrancesa) return c.chave === "espacamentoCaibro" || c.chave === "inclinacao" || c.chave === "alturaFrente"
        if (c.chave === "comprimentoTerceiroPranchao") return !apoiosNaMao
        if (c.chave === "colunasPorPranchao") return !apoiosNaMao && projeto.apoio === "coluna"
        if (c.chave === "pontaletesPorPranchao") return !apoiosNaMao && projeto.apoio === "pontalete"
        if (c.chave === "pecaColunaTraseira" || c.chave === "pecaColunaFrontal") return temPeca("coluna")
        if (c.chave === "pecaPontalete") return temPeca("pontalete")
        return true
    })
    const alterados = camposVisiveis.filter((c) => c.chave in avancado).length

    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            <div className="min-w-0 overflow-hidden rounded-lg border bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
                    <Tabs value={vista} onValueChange={(v) => setVista(v as Vista)}>
                        <TabsList>
                            <TabsTrigger value="aerea">Aérea</TabsTrigger>
                            <TabsTrigger value="frontal">Frontal</TabsTrigger>
                            <TabsTrigger value="lateral">Lateral</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    <span role="status" className="flex min-h-7 items-center text-xs">
                        {status === "atualizando" && (
                            <span className="flex items-center gap-1.5 text-muted-foreground">
                                <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> Atualizando a lista…
                            </span>
                        )}
                        {status === "sem-fornecedor" && (
                            <span className="flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-900">
                                <AlertTriangle aria-hidden className="h-3.5 w-3.5" /> Escolha o fornecedor para calcular a lista.
                            </span>
                        )}
                        {status === "erro" && (
                            <span className="flex items-center gap-2 rounded-md bg-red-50 px-2 py-1 font-medium text-red-800">
                                <AlertTriangle aria-hidden className="h-3.5 w-3.5" /> A lista não foi calculada.
                                {onTentarDeNovo && (
                                    <button type="button" onClick={onTentarDeNovo} className="rounded underline underline-offset-2 hover:no-underline">
                                        Tentar de novo
                                    </button>
                                )}
                            </span>
                        )}
                    </span>
                </div>

                <div className="overflow-x-auto">
                    {resultado ? (
                        <EstudioDesenho projeto={projeto} resultado={resultado} vista={vista} destaque={destaque} />
                    ) : (
                        <p className="px-3 py-16 text-center text-sm text-muted-foreground">Informe largura e comprimento para ver o desenho.</p>
                    )}
                </div>

                {resultado && (
                    <ul className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t px-2 py-2" aria-label="Peças do desenho">
                        {ORDEM_LEGENDA.filter((t) => contagem(t) > 0).map((tipo) => (
                            <li key={tipo}>
                                <button
                                    type="button"
                                    aria-pressed={destaque === tipo}
                                    onClick={() => setDestaque(destaque === tipo ? null : tipo)}
                                    className={cn(
                                        "flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors",
                                        destaque === tipo ? "bg-bege/50 font-medium text-foreground" : "text-muted-foreground hover:bg-cinza hover:text-foreground",
                                    )}
                                >
                                    <span aria-hidden className="h-2.5 w-2.5 rounded-[3px] ring-1 ring-black/15" style={{ backgroundColor: ESTILO_PECA[tipo].cor }} />
                                    {ESTILO_PECA[tipo].rotulo}
                                    <span className="tabular-nums font-medium text-foreground">{contagem(tipo)}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-3">
            {resumo}
            <div className="divide-y rounded-lg border bg-white [&>section]:p-3">
                <section className="space-y-3">
                    <div className="flex flex-col gap-1">
                        <Label htmlFor={`${uid}-estrutura`}>Estrutura</Label>
                        <Select
                            value={estruturaAtual}
                            onValueChange={(v) => {
                                if (v === MAO_FRANCESA) return ajustar({ estrutura: "mao-francesa", apoios: undefined })
                                const e = ESTRUTURAS.find((x) => x.valor === v)
                                if (e) ajustar({ estrutura: undefined, apoios: undefined, apoioTraseiro: e.apoioTraseiro, apoio: e.apoio })
                            }}
                        >
                            <SelectTrigger id={`${uid}-estrutura`} className="w-full bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {ESTRUTURAS.map((e) => <SelectItem key={e.valor} value={e.valor}>{e.rotulo}</SelectItem>)}
                                <SelectItem value={MAO_FRANCESA}>Mão Francesa</SelectItem>
                                {apoiosNaMao && <SelectItem value={PERSONALIZADA}>Personalizado</SelectItem>}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        {(["largura", "comprimento"] as const).map((k) => (
                            <div key={k} className="flex flex-col gap-1">
                                <Label htmlFor={`${uid}-${k}`}>{k === "largura" ? "Largura" : "Comprimento"} (m)</Label>
                                <CampoNumero id={`${uid}-${k}`} minimo={0.5} step={0.5} valor={projeto[k]} onValor={(v) => ajustar({ [k]: v })} className="tabular-nums" />
                            </div>
                        ))}
                    </div>

                    {!maoFrancesa && (
                        <div className="flex flex-col gap-1">
                            <span id={`${uid}-espessura`} className="text-sm font-medium leading-none">Espessura da coluna</span>
                            <Segmento
                                rotulo={`${uid}-espessura`}
                                valor={projeto.espessura}
                                opcoes={[{ valor: "15", rotulo: "15 cm" }, { valor: "11,5", rotulo: "11,5 cm" }]}
                                onValor={(v) => ajustar({ espessura: v as Espessura })}
                            />
                        </div>
                    )}
                </section>

                {extras && <section className="space-y-3 [&>div]:col-span-full">{extras}</section>}

                {!maoFrancesa && (
                    <section className="space-y-2">
                        <div className="flex h-6 items-center justify-between">
                            <h3 className={ROTULO_SECAO}>Apoios</h3>
                            {apoiosNaMao && (
                                <button
                                    type="button"
                                    onClick={() => ajustar({ apoios: undefined })}
                                    className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-marromEscuro hover:bg-cinza"
                                >
                                    <RotateCcw aria-hidden className="h-3 w-3" /> Voltar à regra
                                </button>
                            )}
                        </div>

                        <ol className="space-y-2">
                            {apoios.map((apoio, i) => {
                                const nome = nomeApoio(i, apoios.length)
                                const pecas = apoio.tipo === "pranchao" ? apoio.pecas : []
                                const setPecas = (novas: Apoio[]) => mudarApoio(i, { tipo: "pranchao", pecas: novas })
                                return (
                                    <li key={i} className="rounded-md border bg-[#FBF8F2]">
                                        <div className="flex items-center gap-2 py-1.5 pl-2.5 pr-1">
                                            <span className="mr-auto shrink-0 text-sm font-medium">{nome}</span>
                                            {i === 0 ? (
                                                <Segmento
                                                    compacto
                                                    rotulo={`Tipo do apoio ${nome}`}
                                                    valor={apoio.tipo}
                                                    opcoes={[{ valor: "pranchao", rotulo: "Pranchão" }, { valor: "linha-parede", rotulo: "Na parede" }]}
                                                    onValor={(v) =>
                                                        mudarApoio(i, v === "linha-parede"
                                                            ? { tipo: "linha-parede" }
                                                            : { tipo: "pranchao", pecas: [projeto.apoio, projeto.apoio] })
                                                    }
                                                />
                                            ) : <span className="text-xs text-muted-foreground">Pranchão</span>}
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-red-700"
                                                disabled={apoios.length <= MIN_APOIOS}
                                                title={apoios.length <= MIN_APOIOS ? "A coberta precisa de pelo menos dois apoios" : undefined}
                                                aria-label={`Remover apoio ${nome}`}
                                                onClick={() => mudarApoios((lista) => lista.filter((_, j) => j !== i))}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>

                                        {apoio.tipo === "linha-parede" ? (
                                            <div className="border-t px-2.5 py-2.5">
                                                <div aria-hidden className="h-1.5 rounded-full" style={{ backgroundColor: ESTILO_PECA["linha-parede"].cor }} />
                                                <p className="mt-2 text-xs text-muted-foreground">Linha presa na parede, sem peça de apoio.</p>
                                            </div>
                                        ) : (
                                            <div className="border-t px-2.5 pb-2 pt-3">
                                                {/* O pranchão visto de cima, com as peças na ordem em que ficam. */}
                                                <div className="relative flex h-8 items-center">
                                                    <div aria-hidden className="absolute inset-x-0 h-2 rounded-full" style={{ backgroundColor: ESTILO_PECA.pranchao.cor }} />
                                                    <div className={cn("relative flex w-full", pecas.length === 1 ? "justify-center" : "justify-between")}>
                                                        {pecas.map((peca, j) => {
                                                            const outra: Apoio = peca === "coluna" ? "pontalete" : "coluna"
                                                            return (
                                                                <button
                                                                    key={j}
                                                                    type="button"
                                                                    title={`Trocar para ${ROTULO_APOIO[outra]}`}
                                                                    aria-label={`Peça ${j + 1} do apoio ${nome}: ${ROTULO_APOIO[peca]}. Trocar para ${ROTULO_APOIO[outra]}`}
                                                                    onClick={() => setPecas(pecas.map((p, x) => (x === j ? outra : p)))}
                                                                    className={cn(
                                                                        "flex h-8 w-8 items-center justify-center border-2 border-[#FBF8F2] text-[11px] font-semibold text-white transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marromEscuro",
                                                                        peca === "coluna" ? "rounded-[5px]" : "rounded-full",
                                                                    )}
                                                                    style={{ backgroundColor: ESTILO_PECA[peca].cor }}
                                                                >
                                                                    {peca === "coluna" ? "C" : "P"}
                                                                </button>
                                                            )
                                                        })}
                                                    </div>
                                                </div>
                                                <div className="mt-2 flex items-center justify-between gap-2">
                                                    <span className={cn("text-xs", pecas.length ? "text-muted-foreground" : "font-medium text-amber-900")}>{resumoPecas(pecas)}</span>
                                                    <div className="flex items-center rounded-md border bg-white">
                                                        <button
                                                            type="button"
                                                            aria-label={`Tirar uma peça do apoio ${nome}`}
                                                            disabled={pecas.length === 0}
                                                            onClick={() => setPecas(pecas.slice(0, -1))}
                                                            className="flex h-7 w-7 items-center justify-center rounded-l-md hover:bg-cinza disabled:opacity-40"
                                                        >
                                                            <Minus aria-hidden className="h-3.5 w-3.5" />
                                                        </button>
                                                        <span className="w-6 text-center text-xs font-medium tabular-nums">{pecas.length}</span>
                                                        <button
                                                            type="button"
                                                            aria-label={`Pôr mais uma peça no apoio ${nome}`}
                                                            disabled={pecas.length >= MAX_PECAS}
                                                            onClick={() => setPecas([...pecas, pecas[pecas.length - 1] ?? projeto.apoio])}
                                                            className="flex h-7 w-7 items-center justify-center rounded-r-md hover:bg-cinza disabled:opacity-40"
                                                        >
                                                            <Plus aria-hidden className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </li>
                                )
                            })}
                        </ol>

                        <button
                            type="button"
                            onClick={adicionarApoio}
                            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-[var(--border-control)] text-xs font-medium text-marromEscuro hover:bg-cinza"
                        >
                            <Plus aria-hidden className="h-3.5 w-3.5" /> Adicionar apoio na frente
                        </button>
                        <p className="text-xs leading-snug text-muted-foreground">
                            Da parede para a frente. <span className="font-medium text-foreground">C</span> é coluna, <span className="font-medium text-foreground">P</span> é pontalete: clique na peça para trocar.
                        </p>
                    </section>
                )}

                <section>
                    <button
                        type="button"
                        aria-expanded={avancadoAberto}
                        aria-controls={`${uid}-avancado`}
                        onClick={() => setAvancadoAberto((v) => !v)}
                        className="-mx-1 flex w-[calc(100%+0.5rem)] items-center justify-between rounded-md px-1 py-1 hover:bg-cinza"
                    >
                        <span className="flex items-center gap-2">
                            <span className={ROTULO_SECAO}>Avançado</span>
                            {alterados > 0 && <span className="rounded bg-bege/60 px-1.5 py-0.5 text-xs">{alterados} {alterados === 1 ? "ajuste manual" : "ajustes manuais"}</span>}
                        </span>
                        <ChevronDown aria-hidden className={cn("h-4 w-4 text-muted-foreground transition-transform", avancadoAberto && "rotate-180")} />
                    </button>

                    {avancadoAberto && (
                        <div id={`${uid}-avancado`} className="mt-2 space-y-2">
                            {camposVisiveis.map((c) => {
                                const fator = c.fator ?? 1
                                const atual = avancado[c.chave] ?? PADRAO_AVANCADO[c.chave]
                                const mudou = c.chave in avancado
                                return (
                                    <div key={c.chave} className="grid grid-cols-[minmax(0,1fr)_5.5rem_1.75rem] items-center gap-2">
                                        <Label htmlFor={`${uid}-${c.chave}`} className="text-xs font-normal leading-tight">
                                            {maoFrancesa && c.chave === "espacamentoCaibro" ? "Espaço entre barrotes" : c.rotulo} ({c.unidade})
                                            {c.soDesenho && <span className="block text-muted-foreground">não altera a lista</span>}
                                        </Label>
                                        <CampoNumero
                                            id={`${uid}-${c.chave}`}
                                            minimo={c.minimo}
                                            step={c.passo}
                                            valor={Number((atual * fator).toFixed(2))}
                                            onValor={(v) => setAvancado(c.chave, Number((v / fator).toFixed(4)))}
                                            className={cn("h-8 tabular-nums", mudou && "border-marromEscuro bg-bege/20")}
                                        />
                                        {mudou ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                aria-label={`Voltar ${c.rotulo} ao padrão`}
                                                onClick={() => setAvancado(c.chave, null)}
                                            >
                                                <RotateCcw className="h-3.5 w-3.5" />
                                            </Button>
                                        ) : <span />}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </section>
            </div>
            </div>
        </div>
    )
}
