"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { AlertTriangle, ChevronDown, Plus, RotateCcw, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import {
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
const ROTULO_APOIO: Record<Apoio, string> = { coluna: "Coluna", pontalete: "Pontalete" }

/** Traseiro, Meio e Frente, pela posição do apoio na lista. */
const nomeApoio = (i: number, total: number) => {
    if (i === 0) return total === 1 ? "Apoio" : "Traseiro"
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

type Props = {
    projeto: Projeto
    /** Recebe uma função sobre o projeto atual, para dois ajustes seguidos não se atropelarem. */
    onChange: (atualizar: (atual: Projeto) => Projeto) => void
    /** A lista de materiais na tela foi calculada com outro desenho. */
    desatualizado: boolean
}

export function EstudioPainel({ projeto, onChange, desatualizado }: Props) {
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
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="min-w-0 rounded-lg border bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
                    <Tabs value={vista} onValueChange={(v) => setVista(v as Vista)}>
                        <TabsList>
                            <TabsTrigger value="aerea">Aérea</TabsTrigger>
                            <TabsTrigger value="frontal">Frontal</TabsTrigger>
                            <TabsTrigger value="lateral">Lateral</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    {desatualizado && (
                        <span role="status" className="flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
                            <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
                            O desenho mudou. Calcule de novo para atualizar a lista.
                        </span>
                    )}
                </div>

                <div className="overflow-x-auto px-2 py-3">
                    {resultado ? (
                        <EstudioDesenho projeto={projeto} resultado={resultado} vista={vista} destaque={destaque} />
                    ) : (
                        <p className="px-3 py-16 text-center text-sm text-muted-foreground">Informe largura e comprimento para ver o desenho.</p>
                    )}
                </div>

                {resultado && (
                    <ul className="flex flex-wrap gap-1.5 border-t px-3 py-2" aria-label="Peças do desenho">
                        {ORDEM_LEGENDA.filter((t) => contagem(t) > 0).map((tipo) => (
                            <li key={tipo}>
                                <button
                                    type="button"
                                    aria-pressed={destaque === tipo}
                                    onClick={() => setDestaque(destaque === tipo ? null : tipo)}
                                    className={cn(
                                        "flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors",
                                        destaque === tipo ? "border-marromEscuro bg-bege/40 font-medium" : "bg-white hover:bg-cinza",
                                    )}
                                >
                                    <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: ESTILO_PECA[tipo].cor }} />
                                    {ESTILO_PECA[tipo].rotulo}
                                    <span className="tabular-nums text-muted-foreground">{contagem(tipo)}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="space-y-3 rounded-lg border bg-white p-3">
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
                            {apoiosNaMao && <SelectItem value={PERSONALIZADA}>Apoios montados à mão</SelectItem>}
                        </SelectContent>
                    </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    {(["largura", "comprimento"] as const).map((k) => (
                        <div key={k} className="flex flex-col gap-1">
                            <Label htmlFor={`${uid}-${k}`}>{k === "largura" ? "Largura" : "Comprimento"} (m)</Label>
                            <CampoNumero id={`${uid}-${k}`} minimo={0.5} step={0.5} valor={projeto[k]} onValor={(v) => ajustar({ [k]: v })} />
                        </div>
                    ))}
                </div>

                {!maoFrancesa && (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">Apoios</span>
                            {apoiosNaMao && (
                                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => ajustar({ apoios: undefined })}>
                                    <RotateCcw className="h-3.5 w-3.5" /> Voltar à regra
                                </Button>
                            )}
                        </div>
                        <ol className="space-y-2">
                            {apoios.map((apoio, i) => {
                                const nome = nomeApoio(i, apoios.length)
                                return (
                                    <li key={i} className="space-y-1.5 rounded-md border p-2">
                                        <div className="flex items-center gap-2">
                                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{nome}</span>
                                            {i === 0 ? (
                                                <Select
                                                    value={apoio.tipo}
                                                    onValueChange={(v) =>
                                                        mudarApoio(i, v === "linha-parede"
                                                            ? { tipo: "linha-parede" }
                                                            : { tipo: "pranchao", pecas: [projeto.apoio, projeto.apoio] })
                                                    }
                                                >
                                                    <SelectTrigger aria-label={`Tipo do apoio ${nome}`} className="h-7 w-[8.5rem] bg-white text-xs"><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="pranchao">Pranchão</SelectItem>
                                                        <SelectItem value="linha-parede">Linha na parede</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            ) : <span className="text-xs text-muted-foreground">Pranchão</span>}
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 shrink-0"
                                                disabled={apoios.length === 1}
                                                aria-label={`Remover apoio ${nome}`}
                                                onClick={() => mudarApoios((lista) => lista.filter((_, j) => j !== i))}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                        {apoio.tipo === "pranchao" && (
                                            <div className="flex flex-wrap items-center gap-1">
                                                {apoio.pecas.map((peca, j) => (
                                                    <button
                                                        key={j}
                                                        type="button"
                                                        aria-label={`Remover ${ROTULO_APOIO[peca].toLowerCase()} ${j + 1} do apoio ${nome}`}
                                                        onClick={() => mudarApoio(i, { tipo: "pranchao", pecas: apoio.pecas.filter((_, x) => x !== j) })}
                                                        className="flex items-center gap-1 rounded border bg-white px-1.5 py-0.5 text-xs hover:bg-cinza"
                                                    >
                                                        <span aria-hidden className="h-2 w-2 rounded-sm" style={{ backgroundColor: ESTILO_PECA[peca].cor }} />
                                                        {ROTULO_APOIO[peca]}
                                                        <X aria-hidden className="h-3 w-3 text-muted-foreground" />
                                                    </button>
                                                ))}
                                                {apoio.pecas.length === 0 && <span className="text-xs text-amber-900">Pranchão sem apoio.</span>}
                                                {(["coluna", "pontalete"] as const).map((peca) => (
                                                    <button
                                                        key={peca}
                                                        type="button"
                                                        onClick={() => mudarApoio(i, { tipo: "pranchao", pecas: [...apoio.pecas, peca] })}
                                                        className="flex items-center gap-0.5 rounded border border-dashed px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-cinza hover:text-foreground"
                                                    >
                                                        <Plus aria-hidden className="h-3 w-3" />
                                                        {ROTULO_APOIO[peca]}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </li>
                                )
                            })}
                        </ol>
                        <Button type="button" variant="outline" size="sm" className="h-8 w-full text-xs" onClick={adicionarApoio}>
                            <Plus className="h-3.5 w-3.5" /> Adicionar apoio na frente
                        </Button>
                    </div>
                )}

                {!maoFrancesa && (
                    <div className="flex flex-col gap-1">
                        <Label htmlFor={`${uid}-espessura`}>Espessura</Label>
                        <Select value={projeto.espessura} onValueChange={(v) => ajustar({ espessura: v as Espessura })}>
                            <SelectTrigger id={`${uid}-espessura`} className="w-full bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="15">15 cm</SelectItem>
                                <SelectItem value="11,5">11,5 cm</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                )}

                <div className="border-t pt-2">
                    <button
                        type="button"
                        aria-expanded={avancadoAberto}
                        aria-controls={`${uid}-avancado`}
                        onClick={() => setAvancadoAberto((v) => !v)}
                        className="flex w-full items-center justify-between rounded-md px-1 py-1.5 text-sm font-medium hover:bg-cinza"
                    >
                        <span>
                            Avançado
                            {alterados > 0 && <span className="ml-2 rounded bg-bege/60 px-1.5 py-0.5 text-xs font-normal">{alterados} fora do padrão</span>}
                        </span>
                        <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", avancadoAberto && "rotate-180")} />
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
                                            {c.rotulo} ({c.unidade})
                                            {c.soDesenho && <span className="block text-muted-foreground">só no desenho</span>}
                                        </Label>
                                        <CampoNumero
                                            id={`${uid}-${c.chave}`}
                                            minimo={c.minimo}
                                            step={c.passo}
                                            valor={Number((atual * fator).toFixed(2))}
                                            onValor={(v) => setAvancado(c.chave, Number((v / fator).toFixed(4)))}
                                            className={cn("h-8", mudou && "border-marromEscuro bg-bege/20")}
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
                </div>
            </div>
        </div>
    )
}
