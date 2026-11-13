"use client"

import type { ReactNode } from "react"
import { MAO_FRANCESA, apoioDaFrente, type Peca, type Projeto, type ResultadoMotor, type TipoPeca } from "@/lib/estudio/motor"

export type Vista = "aerea" | "frontal" | "lateral"

export const ESTILO_PECA: Record<TipoPeca, { cor: string; rotulo: string; espessura: number }> = {
    "linha-parede": { cor: "#6B4428", rotulo: "Linha na parede", espessura: 0.12 },
    pranchao: { cor: "#8B5E3C", rotulo: "Pranchão", espessura: 0.16 },
    terca: { cor: "#B98A5E", rotulo: "Terça", espessura: 0.09 },
    caibro: { cor: "#D9B99B", rotulo: "Caibro", espessura: 0.05 },
    beiral: { cor: "#A47148", rotulo: "Beiral", espessura: 0.1 },
    coluna: { cor: "#4E3B2A", rotulo: "Coluna", espessura: 0.22 },
    pontalete: { cor: "#7A6A58", rotulo: "Pontalete", espessura: 0.16 },
    "mao-francesa": { cor: "#4E3B2A", rotulo: "Mão francesa", espessura: 0.15 },
    barrote: { cor: "#B98A5E", rotulo: "Barrote", espessura: 0.07 },
}

const PAPEL = "#FBF8F2"
const GRADE = "#EDE5D8"
const PAREDE = "url(#estudio-parede)"
const PAREDE_TRACO = "#A99F8F"
const COTA = "#5F564B"
const TELHA = "#B4553A"
const CONTORNO = "rgba(46, 33, 23, 0.4)"
// Halo da cor do papel: o texto continua legível por cima da grade e das peças.
const HALO = { stroke: PAPEL, strokeWidth: 4, paintOrder: "stroke", strokeLinejoin: "round" } as const
const W = 800
const H = 440
const MARGEM = { topo: 46, direita: 124, base: 58, esquerda: 84 }
// No celular o desenho rola de lado e o texto cresce, para a cota continuar legível.
const TXT = "text-[16px] sm:text-[13px]"
const TXT_MENOR = "text-[15px] sm:text-[12px]"
const m = (v: number) => `${v.toFixed(2).replace(".", ",")} m`

type Props = {
    projeto: Projeto
    resultado: ResultadoMotor
    vista: Vista
    /** Tipo de peça em destaque (vem da legenda). */
    destaque: TipoPeca | null
}

/** Escala que encaixa uma área de `larguraM` x `alturaM` metros no quadro do desenho. */
function encaixar(larguraM: number, alturaM: number) {
    const areaW = W - MARGEM.esquerda - MARGEM.direita
    const areaH = H - MARGEM.topo - MARGEM.base
    const k = Math.min(areaW / larguraM, areaH / alturaM)
    const ox = MARGEM.esquerda + (areaW - larguraM * k) / 2
    const oy = MARGEM.topo + (areaH - alturaM * k) / 2
    return { k, ox, oy }
}

function CotaH({ x1, x2, y, texto }: { x1: number; x2: number; y: number; texto: string }) {
    return (
        <g stroke={COTA} strokeWidth={1} fill="none">
            <line x1={x1} y1={y} x2={x2} y2={y} />
            {[x1, x2].map((x) => (
                <g key={x}>
                    <line x1={x} y1={y - 9} x2={x} y2={y + 4} strokeOpacity={0.6} />
                    <line x1={x - 4} y1={y + 4} x2={x + 4} y2={y - 4} strokeWidth={1.5} />
                </g>
            ))}
            <text x={(x1 + x2) / 2} y={y + 18} textAnchor="middle" className={`${TXT} tabular-nums`} fill={COTA} {...HALO}>{texto}</text>
        </g>
    )
}

function CotaV({ y1, y2, x, texto, lado = "direita" }: { y1: number; y2: number; x: number; texto: string; lado?: "direita" | "esquerda" }) {
    const chamada = lado === "direita" ? -9 : 9
    return (
        <g stroke={COTA} strokeWidth={1} fill="none">
            <line x1={x} y1={y1} x2={x} y2={y2} />
            {[y1, y2].map((y) => (
                <g key={y}>
                    <line x1={x + chamada} y1={y} x2={x - chamada / 2} y2={y} strokeOpacity={0.6} />
                    <line x1={x - 4} y1={y + 4} x2={x + 4} y2={y - 4} strokeWidth={1.5} />
                </g>
            ))}
            <text
                x={lado === "direita" ? x + 10 : x - 10}
                y={(y1 + y2) / 2 + 4}
                textAnchor={lado === "direita" ? "start" : "end"}
                className={`${TXT} tabular-nums`}
                fill={COTA}
                {...HALO}
            >
                {texto}
            </text>
        </g>
    )
}

/** Chão: linha firme com hachura embaixo, como em corte. */
function Chao({ x1, x2, y }: { x1: number; x2: number; y: number }) {
    return (
        <g stroke="none">
            <rect x={x1} y={y} width={x2 - x1} height={9} fill="url(#estudio-chao)" />
            <line x1={x1} y1={y} x2={x2} y2={y} stroke={COTA} strokeWidth={1.5} />
        </g>
    )
}

/**
 * Mão francesa: triângulo preso na parede (vertical, braço e diagonal), com o
 * barrote inclinado por cima e os barrotes de telha atravessados. É esquema:
 * os tamanhos de compra são os da lista, o encaixe exato é da obra.
 */
function MaoFrancesa({ projeto, resultado, vista, opacidade }: {
    projeto: Projeto
    resultado: ResultadoMotor
    vista: Vista
    opacidade: (tipo: TipoPeca) => number
}) {
    const { largura: L, comprimento: C } = projeto
    const par = resultado.parametros
    const z = (y: number) => par.alturaFrente + (C - y) * par.inclinacao
    const zParede = z(0)
    const yBraco = MAO_FRANCESA.horizontal * C
    const zBraco = z(yBraco)
    // Beiral: da ponta da mão francesa até a ponta da coberta (o trecho em balanço).
    const braco = Math.round(yBraco * 100) / 100
    const beiral = Math.round((C - braco) * 100) / 100
    const zPe = Math.max(0.1, zParede - MAO_FRANCESA.vertical * C)
    const maos = resultado.pecas.filter((p) => p.tipo === "mao-francesa")
    const barrotes = (prefixo: string) => resultado.pecas.filter((p) => p.id.startsWith(`barrote-${prefixo}`))
    const corMao = ESTILO_PECA["mao-francesa"].cor
    const corBarrote = ESTILO_PECA.barrote.cor

    if (vista === "aerea") {
        const { k, ox, oy } = encaixar(L, C)
        const px = (x: number) => ox + x * k
        const py = (y: number) => oy + y * k
        const eMao = Math.max(7, ESTILO_PECA["mao-francesa"].espessura * k)
        return (
            <>
                <rect x={px(0) - 14} y={py(0) - 16} width={L * k + 28} height={12} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} />
                <text x={px(0) - 14} y={py(0) - 22} className={TXT_MENOR} fill={COTA} {...HALO}>parede</text>
                <g opacity={opacidade("barrote")} fill={corBarrote}>
                    {barrotes("inclinado").map((p) => <rect key={p.id} x={px(p.x1) - 2.5} y={py(0)} width={5} height={C * k} />)}
                    {barrotes("telha").map((p) => <rect key={p.id} x={px(0)} y={py(p.y1) - 1} width={L * k} height={2} />)}
                    {barrotes("estrutural").map((p) => <rect key={p.id} x={px(0)} y={py(p.y1) - 3} width={L * k} height={6} />)}
                </g>
                <g opacity={opacidade("mao-francesa")} fill={corMao}>
                    {maos.map((p) => <rect key={p.id} x={px(p.x1) - eMao / 2} y={py(0)} width={eMao} height={yBraco * k} stroke="#fff" strokeWidth={1.5} />)}
                </g>
                <CotaH x1={px(0)} x2={px(L)} y={py(C) + 22} texto={`largura ${m(L)}`} />
                <CotaV y1={py(0)} y2={py(C)} x={px(0) - 24} texto={m(C)} lado="esquerda" />
                <CotaV y1={py(0)} y2={py(yBraco)} x={px(L) + 20} texto={m(braco)} />
                <CotaV y1={py(yBraco)} y2={py(C)} x={px(L) + 20} texto={`beiral ${m(beiral)}`} />
            </>
        )
    }

    const altura = zParede + 0.5
    if (vista === "frontal") {
        const { k, ox, oy } = encaixar(L, altura)
        const px = (x: number) => ox + x * k
        const pz = (v: number) => oy + (altura - v) * k
        const eMao = Math.max(8, ESTILO_PECA["mao-francesa"].espessura * k)
        return (
            <>
                <rect x={px(0) - 14} y={pz(zParede + 0.3)} width={L * k + 28} height={(zParede + 0.3) * k} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} opacity={0.5} />
                <text x={px(0) - 10} y={pz(zParede + 0.3) - 6} className={TXT_MENOR} fill={COTA} {...HALO}>parede, ao fundo</text>
                <g opacity={opacidade("mao-francesa")} fill={corMao}>
                    {maos.map((p) => <rect key={p.id} x={px(p.x1) - eMao / 2} y={pz(zParede)} width={eMao} height={(zParede - zPe) * k} />)}
                </g>
                <g opacity={opacidade("barrote")} fill={corBarrote}>
                    <rect x={px(0)} y={pz(zBraco) - 7} width={L * k} height={7} />
                    <rect x={px(0)} y={pz(z(C)) - 4} width={L * k} height={4} />
                </g>
                <Chao x1={px(0) - 30} x2={px(L) + 30} y={pz(0)} />
                <CotaH x1={px(0)} x2={px(L)} y={pz(0) + 20} texto={`largura ${m(L)}`} />
                <CotaV y1={pz(z(C))} y2={pz(0)} x={px(L) + 34} texto={m(z(C))} />
            </>
        )
    }

    const { k, ox, oy } = encaixar(C + 0.3, altura)
    const px = (y: number) => ox + (y + 0.3) * k
    const pz = (v: number) => oy + (altura - v) * k
    const eMao = Math.max(7, ESTILO_PECA["mao-francesa"].espessura * k)
    const eBarrote = Math.max(5, 0.1 * k)
    return (
        <>
            <rect x={px(-0.3)} y={pz(zParede + 0.4)} width={0.3 * k} height={(zParede + 0.4) * k} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} />
            <text x={px(-0.3) - 6} y={pz(zParede + 0.4) + 10} textAnchor="end" className={TXT_MENOR} fill={COTA} {...HALO}>parede</text>
            <g opacity={opacidade("mao-francesa")} stroke={corMao} strokeWidth={eMao} strokeLinecap="square" fill="none">
                <line x1={px(0) + eMao / 2} y1={pz(zParede)} x2={px(0) + eMao / 2} y2={pz(zPe)} />
                <line x1={px(0)} y1={pz(zBraco)} x2={px(yBraco)} y2={pz(zBraco)} />
                <line x1={px(0) + eMao / 2} y1={pz(zPe)} x2={px(yBraco)} y2={pz(zBraco)} />
            </g>
            <g opacity={opacidade("barrote")}>
                <line x1={px(0)} y1={pz(zParede) - eMao / 2 - eBarrote / 2} x2={px(C)} y2={pz(z(C)) - eMao / 2 - eBarrote / 2} stroke={corBarrote} strokeWidth={eBarrote} />
                {barrotes("telha").map((p) => (
                    <circle key={p.id} cx={px(p.y1)} cy={pz(z(p.y1)) - eMao / 2 - eBarrote - 3} r={2.5} fill={corBarrote} stroke="#8B5E3C" strokeWidth={0.5} />
                ))}
            </g>
            <line
                x1={px(-0.05)} y1={pz(z(-0.05)) - eMao / 2 - eBarrote - 9}
                x2={px(C)} y2={pz(z(C)) - eMao / 2 - eBarrote - 9}
                stroke={TELHA} strokeWidth={5} strokeLinecap="round"
            />
            <Chao x1={px(-0.3) - 10} x2={px(C) + 30} y={pz(0)} />
            <CotaH x1={px(0)} x2={px(yBraco)} y={pz(0) + 20} texto={`mão francesa ${m(braco)}`} />
            <CotaH x1={px(yBraco)} x2={px(C)} y={pz(0) + 20} texto={`beiral ${m(beiral)}`} />
            <CotaV y1={pz(zParede)} y2={pz(0)} x={px(-0.3) - 16} texto={m(zParede)} lado="esquerda" />
            <CotaV y1={pz(z(C))} y2={pz(0)} x={px(C) + 18} texto={m(z(C))} />
            <text x={px(C * 0.62)} y={pz(z(C * 0.62)) - eMao / 2 - eBarrote - 30} textAnchor="middle" className={TXT} fill={COTA} {...HALO}>
                caimento {Math.round(par.inclinacao * 100)}%
            </text>
        </>
    )
}

export function EstudioDesenho({ projeto, resultado, vista, destaque }: Props) {
    const { largura: L, comprimento: C } = projeto
    const par = resultado.parametros
    // O comprimento vai até a ponta da coberta; o apoio da frente fica recuado pelo beiral.
    const pontaTerca = C
    const yApoioFrente = apoioDaFrente(C, par.sobraTerca)
    const beiral = Math.round((C - yApoioFrente) * 100) / 100
    // Altura do topo da estrutura: cai da parede para a frente, beiral incluído.
    const z = (y: number) => par.alturaFrente + (yApoioFrente - y) * par.inclinacao
    const zParede = z(0)
    const opacidade = (tipo: TipoPeca) => (destaque && destaque !== tipo ? 0.18 : 1)
    const doTipo = (tipo: TipoPeca) => resultado.pecas.filter((p) => p.tipo === tipo)
    const emPe = [...doTipo("coluna"), ...doTipo("pontalete")]
    // Pontalete não vai ao chão: apoia em muro ou laje que já existe.
    const basePontalete = (topo: number) => Math.max(0, topo - 0.9)

    let conteudo: ReactNode

    if (projeto.estrutura === "mao-francesa") {
        conteudo = <MaoFrancesa projeto={projeto} resultado={resultado} vista={vista} opacidade={opacidade} />
    } else if (vista === "aerea") {
        const { k, ox, oy } = encaixar(L, pontaTerca)
        const px = (x: number) => ox + x * k
        const py = (y: number) => oy + y * k
        const esp = (tipo: TipoPeca, minimo: number) => Math.max(minimo, ESTILO_PECA[tipo].espessura * k)
        const barraH = (p: Peca, minimo: number) => {
            const e = esp(p.tipo, minimo)
            return <rect key={p.id} x={px(p.x1)} y={py(p.y1) - e / 2} width={(p.x2 - p.x1) * k} height={e} fill={ESTILO_PECA[p.tipo].cor} opacity={opacidade(p.tipo)} />
        }
        const barraV = (p: Peca, minimo: number) => {
            const e = esp(p.tipo, minimo)
            return <rect key={p.id} x={px(p.x1) - e / 2} y={py(p.y1)} width={e} height={(p.y2 - p.y1) * k} fill={ESTILO_PECA[p.tipo].cor} opacity={opacidade(p.tipo)} />
        }
        conteudo = (
            <>
                <rect x={px(0) - 14} y={py(0) - 16} width={L * k + 28} height={12} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} />
                <text x={px(0) - 14} y={py(0) - 22} className={TXT_MENOR} fill={COTA} {...HALO}>parede</text>
                {doTipo("pranchao").map((p) => barraH(p, 6))}
                {doTipo("terca").map((p) => barraV(p, 3))}
                {doTipo("caibro").map((p) => barraH(p, 1.5))}
                {doTipo("linha-parede").map((p) => barraH(p, 5))}
                {doTipo("beiral").map((p) => barraH(p, 4))}
                {emPe.map((p) => {
                    const e = esp(p.tipo, 9)
                    return <rect key={p.id} x={px(p.x1) - e / 2} y={py(p.y1) - e / 2} width={e} height={e} fill={ESTILO_PECA[p.tipo].cor} stroke="#fff" strokeWidth={1.5} opacity={opacidade(p.tipo)} />
                })}
                <CotaH x1={px(0)} x2={px(L)} y={py(pontaTerca) + 22} texto={`largura ${m(L)}`} />
                <CotaV y1={py(0)} y2={py(C)} x={px(0) - 24} texto={m(C)} lado="esquerda" />
                <CotaV y1={py(0)} y2={py(yApoioFrente)} x={px(L) + 20} texto={m(yApoioFrente)} />
                <CotaV y1={py(yApoioFrente)} y2={py(C)} x={px(L) + 20} texto={`beiral ${m(beiral)}`} />
            </>
        )
    } else if (vista === "frontal") {
        const altura = zParede + 0.5
        const { k, ox, oy } = encaixar(L, altura)
        const px = (x: number) => ox + x * k
        const pz = (v: number) => oy + (altura - v) * k
        const yFrente = Math.max(...doTipo("pranchao").map((p) => p.y1), 0)
        const naFrente = emPe.filter((p) => p.y1 === yFrente)
        const hPranchao = Math.max(8, 0.3 * k)
        const zFrente = z(yFrente)
        conteudo = (
            <>
                <rect x={px(0) - 14} y={pz(zParede + 0.3)} width={L * k + 28} height={(zParede + 0.3) * k} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} opacity={0.5} />
                <text x={px(0) - 10} y={pz(zParede + 0.3) - 6} className={TXT_MENOR} fill={COTA} {...HALO}>parede, ao fundo</text>
                {naFrente.map((p) => {
                    const e = Math.max(8, ESTILO_PECA[p.tipo].espessura * k)
                    const base = p.tipo === "pontalete" ? basePontalete(zFrente) : 0
                    return <rect key={p.id} x={px(p.x1) - e / 2} y={pz(zFrente)} width={e} height={(zFrente - base) * k} fill={ESTILO_PECA[p.tipo].cor} opacity={opacidade(p.tipo)} />
                })}
                {naFrente.some((p) => p.tipo === "pontalete") && (
                    <g>
                        <line x1={px(0) - 14} y1={pz(basePontalete(zFrente))} x2={px(L) + 14} y2={pz(basePontalete(zFrente))} stroke={COTA} strokeDasharray="5 4" />
                        <text x={px(L) + 14} y={pz(basePontalete(zFrente)) + 16} textAnchor="end" className={TXT_MENOR} fill={COTA} {...HALO}>apoio existente</text>
                    </g>
                )}
                <rect x={px(0)} y={pz(zFrente) - hPranchao} width={L * k} height={hPranchao} fill={ESTILO_PECA.pranchao.cor} opacity={opacidade("pranchao")} />
                {doTipo("terca").map((p) => {
                    const e = Math.max(4, ESTILO_PECA.terca.espessura * k)
                    return <rect key={p.id} x={px(p.x1) - e / 2} y={pz(zFrente) - hPranchao - e * 1.6} width={e} height={e * 1.6} fill={ESTILO_PECA.terca.cor} opacity={opacidade("terca")} />
                })}
                <rect x={px(0)} y={pz(zFrente) - hPranchao - Math.max(4, 0.09 * k) * 1.6 - 4} width={L * k} height={4} fill={ESTILO_PECA.caibro.cor} opacity={opacidade("caibro")} />
                <rect x={px(0) - 6} y={pz(zFrente) - hPranchao - Math.max(4, 0.09 * k) * 1.6 - 10} width={L * k + 12} height={6} rx={2} fill={TELHA} opacity={destaque ? 0.18 : 1} />
                <Chao x1={px(0) - 30} x2={px(L) + 30} y={pz(0)} />
                <CotaH x1={px(0)} x2={px(L)} y={pz(0) + 20} texto={`largura ${m(L)}`} />
                <CotaV y1={pz(zFrente)} y2={pz(0)} x={px(L) + 34} texto={m(zFrente)} />
            </>
        )
    } else {
        const altura = zParede + 0.5
        const { k, ox, oy } = encaixar(pontaTerca + 0.3, altura)
        const px = (y: number) => ox + (y + 0.3) * k
        const pz = (v: number) => oy + (altura - v) * k
        const eTerca = Math.max(5, 0.12 * k)
        conteudo = (
            <>
                <rect x={px(-0.3)} y={pz(zParede + 0.4)} width={0.3 * k} height={(zParede + 0.4) * k} fill={PAREDE} stroke={PAREDE_TRACO} strokeWidth={1} />
                <text x={px(-0.3) - 6} y={pz(zParede + 0.4) + 10} textAnchor="end" className={TXT_MENOR} fill={COTA} {...HALO}>parede</text>
                {[...new Map(emPe.map((p) => [`${p.y1}|${p.tipo}`, p])).values()].map((p) => {
                    const e = Math.max(8, ESTILO_PECA[p.tipo].espessura * k)
                    const topo = z(p.y1)
                    const base = p.tipo === "pontalete" ? basePontalete(topo) : 0
                    return (
                        <g key={p.id} opacity={opacidade(p.tipo)}>
                            <rect x={px(p.y1) - e / 2} y={pz(topo)} width={e} height={(topo - base) * k} fill={ESTILO_PECA[p.tipo].cor} />
                            {p.tipo === "pontalete" && <line x1={px(p.y1) - 22} y1={pz(base)} x2={px(p.y1) + 22} y2={pz(base)} stroke={COTA} strokeDasharray="5 4" />}
                        </g>
                    )
                })}
                {doTipo("pranchao").map((p) => {
                    const e = Math.max(10, 0.3 * k)
                    return <rect key={p.id} x={px(p.y1) - e / 4} y={pz(z(p.y1)) - e} width={e / 2} height={e} fill={ESTILO_PECA.pranchao.cor} opacity={opacidade("pranchao")} />
                })}
                {doTipo("linha-parede").map((p) => (
                    <rect key={p.id} x={px(0)} y={pz(zParede) - 12} width={8} height={14} fill={ESTILO_PECA["linha-parede"].cor} opacity={opacidade("linha-parede")} />
                ))}
                <line
                    x1={px(0)} y1={pz(zParede) - Math.max(10, 0.3 * k) - eTerca / 2}
                    x2={px(pontaTerca)} y2={pz(z(pontaTerca)) - Math.max(10, 0.3 * k) - eTerca / 2}
                    stroke={ESTILO_PECA.terca.cor} strokeWidth={eTerca} opacity={opacidade("terca")}
                />
                {doTipo("caibro").map((p) => (
                    <circle key={p.id} cx={px(p.y1)} cy={pz(z(p.y1)) - Math.max(10, 0.3 * k) - eTerca - 3} r={2.5} fill={ESTILO_PECA.caibro.cor} stroke="#8B5E3C" strokeWidth={0.5} opacity={opacidade("caibro")} />
                ))}
                <line
                    x1={px(-0.05)} y1={pz(z(-0.05)) - Math.max(10, 0.3 * k) - eTerca - 9}
                    x2={px(pontaTerca)} y2={pz(z(pontaTerca)) - Math.max(10, 0.3 * k) - eTerca - 9}
                    stroke={TELHA} strokeWidth={5} strokeLinecap="round" opacity={destaque ? 0.18 : 1}
                />
                <Chao x1={px(-0.3) - 10} x2={px(pontaTerca) + 30} y={pz(0)} />
                <CotaH x1={px(0)} x2={px(yApoioFrente)} y={pz(0) + 20} texto={m(yApoioFrente)} />
                <CotaH x1={px(yApoioFrente)} x2={px(C)} y={pz(0) + 20} texto={`beiral ${m(beiral)}`} />
                <CotaV y1={pz(zParede)} y2={pz(0)} x={px(-0.3) - 16} texto={m(zParede)} lado="esquerda" />
                <CotaV y1={pz(z(yApoioFrente))} y2={pz(0)} x={px(pontaTerca) + 18} texto={m(z(yApoioFrente))} />
                <text x={px(C * 0.62)} y={pz(z(C * 0.62)) - Math.max(10, 0.3 * k) - eTerca - 30} textAnchor="middle" className={TXT} fill={COTA} {...HALO}>
                    caimento {Math.round(par.inclinacao * 100)}%
                </text>
            </>
        )
    }

    const titulo = { aerea: "Vista aérea", frontal: "Vista frontal", lateral: "Vista lateral" }[vista]
    return (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${titulo} da coberta de ${m(L)} por ${m(C)}`} className="block h-auto w-full min-w-[600px] sm:min-w-0">
            <defs>
                <pattern id="estudio-grade" width={20} height={20} patternUnits="userSpaceOnUse">
                    <path d="M20 0H0V20" fill="none" stroke={GRADE} strokeWidth={1} />
                </pattern>
                <pattern id="estudio-parede" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width={7} height={7} fill="#E4DDD0" />
                    <line x1={0} y1={0} x2={0} y2={7} stroke={PAREDE_TRACO} strokeWidth={1.2} />
                </pattern>
                <pattern id="estudio-chao" width={8} height={9} patternUnits="userSpaceOnUse">
                    <line x1={8} y1={0} x2={2} y2={9} stroke={COTA} strokeWidth={1} strokeOpacity={0.55} />
                </pattern>
            </defs>
            <rect width={W} height={H} fill={PAPEL} />
            <rect width={W} height={H} fill="url(#estudio-grade)" />
            {/* Toda peça ganha um contorno fino, para madeira clara não sumir no papel. */}
            <g stroke={CONTORNO} strokeWidth={0.75}>{conteudo}</g>
        </svg>
    )
}
