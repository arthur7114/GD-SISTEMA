import { ChevronDown } from "lucide-react"

import {
  indiceMes,
  mesDoIndice,
  rotuloMes,
  rotuloMesCurto,
  situacaoRecorde,
  UM_MILHAO,
  type ContadorMilhaoDTO,
  type MarcoMilhao,
} from "@/lib/marcos/contador-milhao"
import { INICIO_CADASTRO_COMPLETO, INICIO_GD } from "@/lib/marcos/historico-faturamento"
import { cn, formatCurrency } from "@/lib/utils"

import { barlowCondensada } from "./fonte-gd"

/**
 * A régua mostra os milhões fechados mais recentes; os anteriores viram um "+N".
 * No celular cabem menos colunas antes de os selos se atropelarem.
 */
const FECHADOS_NA_REGUA = 5
const FECHADOS_NA_REGUA_CELULAR = 3

function meses(n: number) {
  return `${n} ${n === 1 ? "mês" : "meses"}`
}

/** Valor redondo para ler de relance ("R$ 3,63 milhões", "R$ 374 mil"); o exato vai no title. */
function valorCurto(valor: number) {
  const absoluto = Math.abs(valor)
  if (absoluto >= UM_MILHAO) {
    const milhoes = valor / UM_MILHAO
    const texto = milhoes.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
    return `R$ ${texto} ${Math.abs(milhoes) < 2 ? "milhão" : "milhões"}`
  }
  if (absoluto >= 1_000) {
    const mil = valor / 1_000
    return `R$ ${mil.toLocaleString("pt-BR", { maximumFractionDigits: absoluto >= 100_000 ? 0 : 1 })} mil`
  }
  return formatCurrency(valor)
}

function Valor({ valor, className }: { valor: number; className?: string }) {
  return (
    <span className={className} title={formatCurrency(valor)}>
      <span aria-hidden>{valorCurto(valor)}</span>
      <span className="sr-only">{formatCurrency(valor)}</span>
    </span>
  )
}

function Destaque({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-gd-creme">{children}</strong>
}

function FraseRecorde({ contador }: { contador: ContadorMilhaoDTO }) {
  const situacao = situacaoRecorde(contador, contador.mesAtual)
  if (situacao.tipo === "sem-recorde") return null

  const proximo = `o ${contador.proximo.numero}º milhão`
  const prazo = (ate: string) => (ate === contador.mesAtual ? "ainda em" : "até")
  // Com um milhão só, o "recorde" é o tempo dele.
  const recorde =
    contador.marcos.length === 1 ? `os ${meses(situacao.recorde.meses)} do 1º milhão` : `o recorde de ${meses(situacao.recorde.meses)}`

  return (
    <p className="mt-6 max-w-[62ch] text-sm leading-relaxed text-gd-creme-suave text-pretty">
      {situacao.tipo === "segue" ? (
        <>
          O recorde segue com o <Destaque>{situacao.recorde.numero}º milhão</Destaque>, feito em{" "}
          {meses(situacao.recorde.meses)}.
        </>
      ) : (
        <>
          Para {situacao.tipo === "bater" ? "bater" : "empatar"} <Destaque>{recorde}</Destaque>, {proximo} precisa sair{" "}
          {prazo(situacao.ate)} <Destaque>{rotuloMes(situacao.ate)}</Destaque>.
        </>
      )}
    </p>
  )
}

function SegmentoFechado({
  marco,
  recorde,
  igualou,
  acabouDeVirar,
  soNoDesktop,
}: {
  marco: MarcoMilhao
  recorde: boolean
  igualou: boolean
  acabouDeVirar: boolean
  soNoDesktop: boolean
}) {
  return (
    <li className={cn("min-w-0", soNoDesktop && "hidden sm:block")}>
      <div
        aria-hidden
        className={cn("h-2.5 bg-gd-bronze", acabouDeVirar && "origin-left animate-regua motion-reduce:animate-none")}
      />
      <div aria-hidden className="mt-2.5 pr-2 font-cond leading-tight">
        <p className="text-[15px] font-semibold">
          {marco.numero}º<span className="hidden sm:inline"> milhão</span>
        </p>
        <p className="text-[13px] text-gd-creme-suave tabular-nums">
          <span className="block sm:inline">{meses(marco.meses)}</span>
          <span className="hidden sm:inline"> · </span>
          <span className="block sm:inline">{rotuloMesCurto(marco.mes)}</span>
        </p>
        {(recorde || igualou) && (
          <span className="mt-1.5 inline-block rounded-md border border-gd-bronze px-1.5 font-sans text-[11px] font-medium leading-4">
            {recorde ? "recorde" : "igualou"}
          </span>
        )}
      </div>
      <span className="sr-only">
        {marco.numero}º milhão, batido em {rotuloMes(marco.mes)}, em {meses(marco.meses)}
        {recorde ? ", o recorde" : igualou ? ", igualando o recorde" : ""}.
      </span>
    </li>
  )
}

function SegmentoAtual({ contador }: { contador: ContadorMilhaoDTO }) {
  const { numero, progresso, mesesAteAgora } = contador.proximo
  // floor: não mostra 100% enquanto faltar dinheiro.
  const porcento = Math.min(99, Math.floor(progresso * 100))
  const noMilhao = progresso * UM_MILHAO
  const comeca = mesDoIndice(indiceMes(contador.mesAtual) + 1)

  return (
    <li className="min-w-0">
      <div
        role="progressbar"
        aria-label={`${numero}º milhão, em andamento`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcento}
        aria-valuetext={`${formatCurrency(noMilhao)} de ${formatCurrency(UM_MILHAO)}, ${porcento}%`}
        className="relative h-2.5 outline outline-1 -outline-offset-1 outline-gd-creme-suave"
      >
        <div
          className="absolute inset-y-0 left-0 origin-left bg-gd-creme animate-regua motion-reduce:animate-none"
          style={{ width: `${progresso * 100}%` }}
        />
      </div>
      <div aria-hidden className="mt-2.5 pr-2 font-cond leading-tight">
        <p className="text-[15px] font-semibold">
          {numero}º<span className="hidden sm:inline"> milhão</span>
        </p>
        <p className="text-[13px] text-gd-creme-suave tabular-nums">
          <span className="block sm:inline">{mesesAteAgora > 0 ? `${mesesAteAgora}º mês` : `começa em ${rotuloMesCurto(comeca)}`}</span>
          <span className="hidden sm:inline"> · </span>
          <span className="block sm:inline">{porcento}%</span>
        </p>
      </div>
    </li>
  )
}

function Regua({ contador }: { contador: ContadorMilhaoDTO }) {
  const { marcos, recorde, mesAtual } = contador
  const visiveis = marcos.slice(-FECHADOS_NA_REGUA)
  const noCelular = Math.min(visiveis.length, FECHADOS_NA_REGUA_CELULAR)
  const ocultos = marcos.length - visiveis.length
  const ocultosNoCelular = marcos.length - noCelular
  // "Recorde" com um milhão só não diz nada.
  const marcarRecorde = marcos.length >= 2
  const anteriores = (n: number) => `+ ${n} ${n === 1 ? "milhão anterior" : "milhões anteriores"}`

  return (
    <div className="mt-7">
      {ocultosNoCelular > 0 && (
        <p className={cn("mb-2 font-cond text-[13px] text-gd-creme-suave", ocultos === 0 && "sm:hidden")}>
          <span className="sm:hidden">{anteriores(ocultosNoCelular)}</span>
          {ocultos > 0 && <span className="hidden sm:inline">{anteriores(ocultos)}</span>}
        </p>
      )}
      <ol
        aria-label="Milhões da GD"
        className="grid grid-cols-[repeat(var(--colunas),minmax(0,1fr))] gap-x-[3px] gap-y-4 sm:grid-cols-[repeat(var(--colunas-sm),minmax(0,1fr))]"
        style={{ "--colunas": noCelular + 1, "--colunas-sm": visiveis.length + 1 } as React.CSSProperties}
      >
        {visiveis.map((marco, indice) => (
          <SegmentoFechado
            key={marco.numero}
            marco={marco}
            recorde={marcarRecorde && recorde?.numero === marco.numero}
            igualou={marcarRecorde && recorde != null && recorde.numero !== marco.numero && recorde.meses === marco.meses}
            acabouDeVirar={marco.mes === mesAtual}
            soNoDesktop={indice < visiveis.length - noCelular}
          />
        ))}
        <SegmentoAtual contador={contador} />
      </ol>
    </div>
  )
}

function Cabecalho({ contador }: { contador: ContadorMilhaoDTO }) {
  const { milhoes, marcos, recorde, mesAtual, proximo } = contador
  const inicio = contador.inicio ?? INICIO_GD
  const ultimo = marcos.at(-1)
  const virouAgora = ultimo?.mes === mesAtual

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0">
        <h2 id="contador-milhao-titulo" className="font-cond leading-none">
          <span className="sr-only">Contador do milhão: </span>
          {milhoes > 0 ? (
            <>
              <span className="text-[52px] font-extrabold tracking-[-0.02em] tabular-nums sm:text-[64px]">{milhoes}</span>{" "}
              <span className="text-2xl font-semibold sm:text-[28px]">{milhoes === 1 ? "milhão" : "milhões"}</span>
            </>
          ) : (
            <Valor valor={contador.total} className="text-[40px] font-extrabold tracking-[-0.02em] sm:text-5xl" />
          )}
        </h2>
        <p className="mt-2.5 text-sm text-gd-creme-suave">
          {milhoes > 0 ? (
            <>
              <Valor valor={contador.total} className="font-semibold text-gd-creme" /> faturados desde {rotuloMes(inicio)}
            </>
          ) : (
            <>faturados desde {rotuloMes(inicio)}, rumo ao 1º milhão</>
          )}
        </p>
        {virouAgora && ultimo && (
          <p className="mt-1.5 text-sm font-semibold text-gd-creme">
            O {ultimo.numero}º milhão saiu este mês, em {meses(ultimo.meses)}
            {marcos.length >= 2 && recorde?.numero === ultimo.numero
              ? ": novo recorde."
              : marcos.length >= 2 && recorde?.meses === ultimo.meses
                ? ", igualando o recorde."
                : "."}
          </p>
        )}
      </div>
      <p className="font-cond">
        <Valor valor={proximo.falta} className="block text-[28px] font-bold leading-none text-gd-bronze tabular-nums sm:text-[32px]" />
        <span className="mt-1.5 block font-sans text-sm text-gd-creme-suave">faltam para o {proximo.numero}º milhão</span>
      </p>
    </div>
  )
}

function ContadorObras({ contador }: { contador: ContadorMilhaoDTO }) {
  const { total, proximo, marcos, recorde } = contador.centenas
  const ritmo = situacaoRecorde(contador.centenas, contador.mesAtual)
  const feitas = 100 - proximo.falta
  return (
    <section aria-label="Contador de obras" className="mt-7 border-t border-gd-linha pt-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-cond text-3xl font-bold tabular-nums">{total} {total === 1 ? "obra" : "obras"}</h3>
          <p className="text-xs text-gd-creme-suave">Por data de abertura desde {rotuloMes(INICIO_CADASTRO_COMPLETO)}</p>
        </div>
        <p className="text-sm font-semibold">
          {proximo.falta === 1 ? "Falta 1 obra" : `Faltam ${proximo.falta} obras`} para chegar a {proximo.meta}
        </p>
      </div>
      <div role="progressbar" aria-label="Obras na centena atual" aria-valuenow={feitas}
        aria-valuetext={`${feitas} de 100 obras`} className="my-3 h-2 overflow-hidden rounded-full bg-gd-creme/15">
        <div className="h-full bg-gd-bronze" style={{ width: `${feitas}%` }} />
      </div>
      {recorde ? (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Recorde de 100 obras em {meses(recorde.meses)} · {rotuloMes(recorde.mes)}
            {ritmo.tipo === "bater" && ` · Para superar, chegue a ${proximo.meta} até ${rotuloMes(ritmo.ate)}`}
            {ritmo.tipo === "empatar" && ` · Para empatar, chegue a ${proximo.meta} até ${rotuloMes(ritmo.ate)}`}
            {ritmo.tipo === "segue" && ` · Centena atual em andamento há ${meses(proximo.mesesAteAgora)}`}
          </summary>
          <ol className="mt-2 space-y-1 text-gd-creme-suave">
            {marcos.map(m => (
              <li key={m.numero}>{m.numero * 100} obras · {rotuloMes(m.mes)} · {meses(m.meses)} nesta centena</li>
            ))}
          </ol>
        </details>
      ) : <p className="text-sm text-gd-creme-suave">As primeiras 100 obras vão definir o tempo a bater.</p>}
    </section>
  )
}

function RodapeLucro({ lucro }: { lucro: ContadorMilhaoDTO["lucroFinalizadas"] }) {
  const base = `abertas a partir de ${rotuloMes(lucro.desde)}`
  const margem = lucro.receita > 0 ? Math.round((lucro.total / lucro.receita) * 100) : null

  return (
    <div className="mt-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-t border-gd-linha pt-5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gd-creme">Lucro das obras finalizadas</p>
        <p className="mt-0.5 text-xs text-gd-creme-suave">
          {lucro.obras > 0 ? `${base} · ${lucro.obras} ${lucro.obras === 1 ? "obra" : "obras"}` : `nenhuma obra ${base} foi finalizada ainda`}
        </p>
      </div>
      {lucro.obras > 0 && (
        <p className="sm:text-right">
          <span className="block font-cond text-2xl font-bold leading-tight tabular-nums">
            {lucro.total < 0 && <span className="mr-1.5 font-sans text-sm font-semibold">prejuízo de</span>}
            <Valor valor={Math.abs(lucro.total)} />
          </span>
          {margem != null && (
            <span className="block text-xs text-gd-creme-suave">margem de {margem}% sobre o recebido</span>
          )}
        </p>
      )}
    </div>
  )
}

function ComoContamos() {
  const ultimoDaPlanilha = rotuloMes(mesDoIndice(indiceMes(INICIO_CADASTRO_COMPLETO) - 1))
  const doSistema = rotuloMes(INICIO_CADASTRO_COMPLETO)

  return (
    <details className="group mt-4 text-xs text-gd-creme-suave">
      <summary className="inline-flex min-h-6 cursor-pointer list-none items-center gap-1 rounded-sm underline decoration-gd-creme-suave/50 underline-offset-4 hover:text-gd-creme focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gd-bronze pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        Como o contador conta
        <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="mt-3 max-w-[56ch] space-y-1.5 leading-relaxed text-pretty">
        <p>
          Faturamento é o valor de cada obra, no mês em que ela foi aberta. Um acréscimo entra no mês em que foi lançado.
        </p>
        <p>
          Até {ultimoDaPlanilha}, os meses vêm da planilha financeira, e a linha repetida (mesmo cliente, mesmo valor, no
          mesmo mês) conta uma vez. De {doSistema} em diante, vêm do sistema.
        </p>
        <p>Cada milhão conta do primeiro mês até o mês em que virou, os dois inclusive. O mês atual já conta inteiro.</p>
        <p>O lucro é o recebido menos os custos das obras abertas a partir de {doSistema} que já foram finalizadas.</p>
      </div>
    </details>
  )
}

function SemHistorico({ contador }: { contador: ContadorMilhaoDTO }) {
  return (
    <div>
      <h2 id="contador-milhao-titulo" className="font-cond leading-none">
        <span className="sr-only">Contador do milhão: </span>
        <Valor valor={contador.total} className="text-[40px] font-extrabold tracking-[-0.02em] sm:text-5xl" />
      </h2>
      <p className="mt-2.5 text-sm text-gd-creme-suave">
        faturados no sistema desde {rotuloMes(contador.inicio ?? INICIO_CADASTRO_COMPLETO)}, em {contador.obrasNoSistema}{" "}
        {contador.obrasNoSistema === 1 ? "obra" : "obras"}
      </p>
      <p className="mt-6 max-w-[62ch] text-sm leading-relaxed text-gd-creme-suave text-pretty">
        Os milhões e o recorde aparecem quando o histórico de {rotuloMes(INICIO_GD)} em diante estiver completo.
      </p>
    </div>
  )
}

export function ContadorMilhaoCard({ contador }: { contador: ContadorMilhaoDTO }) {
  return (
    <article
      aria-labelledby="contador-milhao-titulo"
      className={cn(
        barlowCondensada.variable,
        "recorte-gd bg-gd-espresso px-5 pb-5 pt-6 text-gd-creme sm:px-8 sm:pb-6 sm:pt-7",
      )}
    >
      {contador.completo ? (
        <>
          <Cabecalho contador={contador} />
          <Regua contador={contador} />
          <FraseRecorde contador={contador} />
        </>
      ) : (
        <SemHistorico contador={contador} />
      )}
      <ContadorObras contador={contador} />
      <RodapeLucro lucro={contador.lucroFinalizadas} />
      <ComoContamos />
    </article>
  )
}
