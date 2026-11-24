"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { AlertTriangle, ArrowUpRight, ChevronDown, Info, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { MoneyInput } from "@/components/ui/money-input"
import { PageLayout } from "@/components/ui/pageLayout"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  operationalListGhostButtonClass,
  operationalListMutedButtonClass,
  operationalListPrimaryButtonClass,
  operationalListShellClass,
} from "@/components/ui/operational-list-styles"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import { formatarReais, reaisParaCentavos } from "@/lib/retiradas/calculo"
import type { ObraPainel, PainelRetiradas, RetiradaHistorico } from "@/lib/retiradas/dados"
import { cn } from "@/lib/utils"

import FecharFinanceiroDialog from "./FecharFinanceiroDialog"
import IncluirObraAntigaDialog from "./IncluirObraAntigaDialog"
import RetiradaDialog, { type ObraSelecionada } from "./RetiradaDialog"

const PAGINA = 50

type Props = { painel: PainelRetiradas; historico: RetiradaHistorico[] }

export default function RetiradasClient({ painel, historico }: Props) {
  const router = useRouter()
  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set())
  const [alvo, setAlvo] = useState<number | null>(null)
  const [retiradaAberta, setRetiradaAberta] = useState<null | { obras: ObraSelecionada[]; alvoC: number | null }>(null)
  const [fechandoObra, setFechandoObra] = useState<number | null>(null)
  const [incluirAberto, setIncluirAberto] = useState(false)
  const [mostrarSemSaldo, setMostrarSemSaldo] = useState(false)
  const [limite, setLimite] = useState(PAGINA)

  const { teto } = painel
  const liberadas = painel.liberadas
  const porId = useMemo(() => new Map(liberadas.map((o) => [o.obraId, o])), [liberadas])

  // Seleção some sozinha se a obra deixou de estar liberada depois de um refresh.
  const selecaoValida = useMemo(() => [...selecionadas].filter((id) => porId.has(id)), [selecionadas, porId])
  const totalSelecionadoC = selecaoValida.reduce((s, id) => s + (porId.get(id)?.saldo.disponivelC ?? 0), 0)
  const alvoC = alvo != null ? reaisParaCentavos(alvo) : null

  const paraDialogo = (o: ObraPainel): ObraSelecionada => ({
    obraId: o.obraId,
    titulo: o.titulo,
    cliente: o.cliente,
    dataConclusao: o.dataConclusao,
    disponivelC: o.saldo.disponivelC,
  })

  function abrirRetiradaSelecionadas() {
    setRetiradaAberta({ obras: selecaoValida.map((id) => paraDialogo(porId.get(id)!)), alvoC: null })
  }

  function abrirRetiradaPorValor() {
    if (!alvoC) return
    setRetiradaAberta({ obras: liberadas.map(paraDialogo), alvoC })
  }

  function alternar(id: number, marcado: boolean) {
    setSelecionadas((atual) => {
      const novo = new Set(atual)
      if (marcado) novo.add(id)
      else novo.delete(id)
      return novo
    })
  }

  function aposMudanca() {
    setSelecionadas(new Set())
    setAlvo(null)
    router.refresh()
  }

  const nadaFechado = liberadas.length === 0 && painel.semSaldo.length === 0
  const tudoRetirado = liberadas.length === 0 && painel.semSaldo.length > 0

  return (
    <PageLayout title="Retiradas" links={[{ label: "Home", href: "/" }]} pageBackground="bg-[#F7F4EE]">
      <div className="space-y-4 pb-28">
        <section className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-[#393316] md:text-2xl">Retirada de lucro</h1>
            <p className="text-sm text-[#6f6556]">
              Quanto pode sair agora sem faltar dinheiro para as contas do mês. Obras concluídas desde{" "}
              {formatDateOnlyPtBr(painel.dataCorte)}.
            </p>
          </div>
          <Button variant="outline" className={operationalListMutedButtonClass} onClick={() => setIncluirAberto(true)}>
            <Plus className="mr-1.5 size-4" />
            Incluir obra antiga
          </Button>
        </section>

        {/* Três números */}
        <section className="grid gap-3 md:grid-cols-3">
          <div className={cn(operationalListShellClass, "p-5 md:col-span-1")}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7b705f]">Pode retirar agora</p>
            <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-[#2c201b]">
              {formatarReais(teto.podeRetirarC)}
            </p>
            <p className="mt-2 text-xs text-[#6f6556]">
              O menor entre o liberado nas obras e o que sobra no caixa depois das contas do mês.
            </p>
          </div>
          <div className={cn(operationalListShellClass, "p-5")}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7b705f]">Liberado nas obras</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#2c201b]">{formatarReais(teto.disponivelObrasC)}</p>
            <p className="mt-2 text-xs text-[#6f6556]">
              {liberadas.length} obra{liberadas.length === 1 ? "" : "s"} fechada{liberadas.length === 1 ? "" : "s"} com saldo
            </p>
          </div>
          <div className={cn(operationalListShellClass, "p-5")}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7b705f]">Sobra no caixa</p>
            <p
              className={cn(
                "mt-2 font-mono text-2xl font-semibold",
                teto.tetoC < 0 ? "text-[#8f3f37]" : "text-[#2c201b]"
              )}
            >
              {formatarReais(teto.tetoC)}
            </p>
            <p className="mt-2 text-xs text-[#6f6556]">
              Caixa {formatarReais(teto.caixaC)} − contas até {formatDateOnlyPtBr(painel.fimDoMes)}{" "}
              {formatarReais(teto.aPagarMesC)}.{" "}
              <Link
                href="/contas-pagar?status=PENDENTE,PARCIAL,ATRASADO"
                className="font-medium text-[#393316] underline underline-offset-2"
              >
                Ver contas do mês
              </Link>
            </p>
          </div>
        </section>

        {/* Avisos */}
        <div className="space-y-2">
          {teto.tetoC < 0 && (
            <Aviso tom="perigo">
              O caixa não cobre as contas do mês. Faltam {formatarReais(-teto.tetoC)}. Retirar agora tira dinheiro das contas.
            </Aviso>
          )}
          {painel.recorrentesSemParcelaNoMes > 0 && (
            <Aviso tom="info">
              {painel.recorrentesSemParcelaNoMes} conta(s) recorrente(s) ainda não foram lançadas neste mês e não entram na
              sobra do caixa.
            </Aviso>
          )}
          {painel.atencao.map((o) => (
            <Aviso key={`at-${o.obraId}`} tom="atencao">
              <Link href={`/obras/${o.obraId}`} className="font-semibold underline underline-offset-2">
                {o.titulo}
              </Link>{" "}
              {o.reaberta && o.finalizada
                ? "teve o fechamento reaberto."
                : "saiu de Finalizado depois do fechamento. Ela não conta no liberado até voltar para Finalizado."}
            </Aviso>
          ))}
          {painel.retiradoAcima.map((o) => (
            <Aviso key={`ac-${o.obraId}`} tom="perigo">
              <Link href={`/obras/${o.obraId}`} className="font-semibold underline underline-offset-2">
                {o.titulo}
              </Link>{" "}
              teve {formatarReais(o.saldo.retiradoAcimaC)} retirado a mais do que tem liberado hoje. Entrou custo depois
              da retirada ou ainda falta receber.
            </Aviso>
          ))}
        </div>

        <Tabs defaultValue="retirar" className="space-y-3">
          <TabsList>
            <TabsTrigger value="retirar">Para retirar</TabsTrigger>
            <TabsTrigger value="feitas">Retiradas feitas ({historico.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="retirar" className="space-y-4">
            {/* Liberadas */}
            <section className={cn(operationalListShellClass, "overflow-hidden")}>
              <CabecalhoGrupo titulo="Liberadas para retirada" />
              {liberadas.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#6f6556]">
                  {nadaFechado
                    ? "Nenhuma obra fechada ainda. Feche uma obra finalizada para liberar o lucro."
                    : tudoRetirado
                      ? "Todo o lucro liberado já foi retirado."
                      : "Nada liberado agora."}
                </p>
              ) : (
                <>
                  <LinhaTitulos />
                  <ul>
                    {liberadas.slice(0, limite).map((o) => (
                      <LinhaObra
                        key={o.obraId}
                        obra={o}
                        selecionada={selecionadas.has(o.obraId)}
                        onSelecionar={(m) => alternar(o.obraId, m)}
                        onFechamento={() => setFechandoObra(o.obraId)}
                      />
                    ))}
                  </ul>
                  {liberadas.length > limite && (
                    <div className="border-t border-[#efe8dc] p-3 text-center">
                      <Button variant="ghost" className={operationalListGhostButtonClass} onClick={() => setLimite((l) => l + PAGINA)}>
                        Mostrar mais {Math.min(PAGINA, liberadas.length - limite)} obras
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Sem fechamento */}
            {painel.semFechamento.length > 0 && (
              <section className={cn(operationalListShellClass, "overflow-hidden")}>
                <CabecalhoGrupo
                  titulo="Finalizadas sem fechamento"
                  descricao="O lucro só fica liberado depois de fechar o financeiro da obra."
                />
                <ul>
                  {painel.semFechamento.map((o) => (
                    <li
                      key={o.obraId}
                      className="flex flex-col gap-2 border-t border-[#efe8dc] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <NomeObra obra={o} />
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-[#6f6556]">
                          Lucro hoje <span className="font-mono text-[#2c201b]">{formatarReais(o.saldo.lucroC)}</span>
                        </span>
                        <Button className={cn(operationalListPrimaryButtonClass, "h-9 rounded-lg")} onClick={() => setFechandoObra(o.obraId)}>
                          Fechar financeiro
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Sem saldo */}
            {painel.semSaldo.length > 0 && (
              <section className={cn(operationalListShellClass, "overflow-hidden")}>
                <button
                  type="button"
                  onClick={() => setMostrarSemSaldo((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                  aria-expanded={mostrarSemSaldo}
                >
                  <span className="text-sm font-semibold text-[#2c201b]">
                    Fechadas sem saldo ({painel.semSaldo.length})
                  </span>
                  <ChevronDown className={cn("size-4 text-[#7b705f] transition-transform", mostrarSemSaldo && "rotate-180")} />
                </button>
                {mostrarSemSaldo && (
                  <>
                    <LinhaTitulos />
                    <ul>
                      {painel.semSaldo.map((o) => (
                        <LinhaObra key={o.obraId} obra={o} onFechamento={() => setFechandoObra(o.obraId)} />
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
          </TabsContent>

          <TabsContent value="feitas">
            <Historico historico={historico} />
          </TabsContent>
        </Tabs>
      </div>

      {/* Rodapé fixo da seleção */}
      {liberadas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#ddd6c9] bg-[#f7f4ed]/95 backdrop-blur md:left-[var(--sidebar-width)]">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3 text-sm text-[#2c201b]">
              {selecaoValida.length > 0 ? (
                <>
                  <span>
                    {selecaoValida.length} obra{selecaoValida.length === 1 ? "" : "s"} ·{" "}
                    <span className="font-mono font-semibold">{formatarReais(totalSelecionadoC)}</span>
                  </span>
                  <Button className={cn(operationalListPrimaryButtonClass, "h-10 rounded-lg px-4")} onClick={abrirRetiradaSelecionadas}>
                    Retirar {formatarReais(totalSelecionadoC)}
                  </Button>
                </>
              ) : (
                <span className="text-[#6f6556]">Marque as obras ou digite quanto quer retirar.</span>
              )}
            </div>
            <form
              className="flex w-full items-center gap-2 md:w-auto"
              onSubmit={(e) => {
                e.preventDefault()
                abrirRetiradaPorValor()
              }}
            >
              <label htmlFor="alvo-retirada" className="sr-only whitespace-nowrap text-sm text-[#6f6556] sm:not-sr-only">
                Ou digite quanto quer retirar
              </label>
              <MoneyInput
                id="alvo-retirada"
                className="h-10 min-w-0 flex-1 bg-white sm:w-40 sm:flex-none"
                value={alvo}
                onValueChange={setAlvo}
                placeholder="Quanto quer retirar?"
              />
              <Button type="submit" variant="outline" className={operationalListMutedButtonClass} disabled={!alvoC}>
                Dividir
              </Button>
            </form>
          </div>
        </div>
      )}

      {retiradaAberta && (
        <RetiradaDialog
          aberto
          obras={retiradaAberta.obras}
          alvoC={retiradaAberta.alvoC}
          tetoC={teto.tetoC}
          hoje={painel.hoje}
          onFechar={() => setRetiradaAberta(null)}
          onConcluida={aposMudanca}
        />
      )}

      {fechandoObra != null && (
        <FecharFinanceiroDialog
          obraId={fechandoObra}
          onFechar={() => setFechandoObra(null)}
          onConcluido={aposMudanca}
        />
      )}

      <IncluirObraAntigaDialog aberto={incluirAberto} onFechar={() => setIncluirAberto(false)} onIncluida={aposMudanca} />
    </PageLayout>
  )
}

function Aviso({ tom, children }: { tom: "perigo" | "atencao" | "info"; children: React.ReactNode }) {
  const estilo = {
    perigo: "border-red-200 bg-red-50 text-red-900",
    atencao: "border-amber-200 bg-amber-50 text-amber-900",
    info: "border-[#e8e1d6] bg-white text-[#5b5347]",
  }[tom]
  const Icone = tom === "info" ? Info : AlertTriangle
  return (
    <div className={cn("flex items-start gap-2 rounded-xl border px-4 py-3 text-sm", estilo)} role={tom === "perigo" ? "alert" : undefined}>
      <Icone className="mt-0.5 size-4 shrink-0" />
      <p>{children}</p>
    </div>
  )
}

function CabecalhoGrupo({ titulo, descricao }: { titulo: string; descricao?: string }) {
  return (
    <div className="px-4 py-3">
      <h2 className="text-sm font-semibold text-[#2c201b]">{titulo}</h2>
      {descricao && <p className="text-xs text-[#6f6556]">{descricao}</p>}
    </div>
  )
}

const GRADE = "xl:grid xl:grid-cols-[1.5rem_minmax(0,1fr)_7.5rem_8rem_7rem_7.5rem] xl:items-center xl:gap-3"

function LinhaTitulos() {
  return (
    <div
      className={cn(
        GRADE,
        "hidden border-y border-[#e7e0d4] bg-[#faf8f3] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7b705f] xl:grid"
      )}
    >
      <span aria-hidden="true" />
      <span>Obra</span>
      <span className="text-right">Lucro</span>
      <span className="text-right">Travado</span>
      <span className="text-right">Retirado</span>
      <span className="text-right">Liberado</span>
    </div>
  )
}

function NomeObra({ obra }: { obra: ObraPainel }) {
  return (
    <div className="min-w-0">
      <Link
        href={`/obras/${obra.obraId}`}
        className="block truncate font-medium text-[#2c201b] hover:underline"
        title={obra.titulo}
      >
        {obra.titulo}
      </Link>
      <p className="truncate text-xs text-[#6f6556]" title={obra.cliente}>
        {obra.cliente}
        {obra.dataConclusao ? ` · concluída em ${formatDateOnlyPtBr(obra.dataConclusao)}` : ""}
        {obra.incluidaManual ? " · incluída à mão" : ""}
      </p>
    </div>
  )
}

function LinhaObra({
  obra,
  selecionada,
  onSelecionar,
  onFechamento,
}: {
  obra: ObraPainel
  selecionada?: boolean
  onSelecionar?: (marcado: boolean) => void
  onFechamento: () => void
}) {
  const s = obra.saldo
  return (
    <li className={cn(GRADE, "space-y-2 border-t border-[#efe8dc] px-4 py-3 xl:space-y-0", selecionada && "bg-[#f6f2e7]")}>
      <div className="flex items-center">
        {onSelecionar ? (
          <Checkbox
            checked={selecionada}
            onCheckedChange={(v) => onSelecionar(v === true)}
            aria-label={`Selecionar ${obra.titulo}`}
          />
        ) : null}
      </div>
      <NomeObra obra={obra} />
      <Valor rotulo="Lucro">
        <Link href={`/obras/${obra.obraId}/orcado-vs-realizado`} className="hover:underline" title="Ver previsto × realizado">
          {formatarReais(s.lucroC)}
        </Link>
      </Valor>
      <Valor rotulo="Travado">
        {s.travadoC > 0 || obra.contasAbertas > 0 ? (
          <button type="button" onClick={onFechamento} className="text-right hover:underline" title="Ver contas em aberto">
            {formatarReais(s.travadoC)}
            <span className="block text-[11px] text-[#6f6556]">
              {obra.contasAbertas} conta{obra.contasAbertas === 1 ? "" : "s"} em aberto
            </span>
          </button>
        ) : (
          <span className="text-[#9a8f7c]">—</span>
        )}
      </Valor>
      <Valor rotulo="Retirado">{s.retiradoC > 0 ? formatarReais(s.retiradoC) : <span className="text-[#9a8f7c]">—</span>}</Valor>
      <Valor rotulo="Liberado" forte>
        {formatarReais(s.disponivelC)}
      </Valor>
    </li>
  )
}

function Valor({ rotulo, forte, children }: { rotulo: string; forte?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 xl:block xl:text-right">
      <span className="text-xs text-[#6f6556] xl:hidden">{rotulo}</span>
      <span className={cn("font-mono text-sm", forte ? "font-semibold text-[#2c201b]" : "text-[#5b5347]")}>{children}</span>
    </div>
  )
}

function Historico({ historico }: { historico: RetiradaHistorico[] }) {
  if (historico.length === 0) {
    return (
      <div className={cn(operationalListShellClass, "px-4 py-10 text-center text-sm text-[#6f6556]")}>
        Nenhuma retirada feita ainda.
      </div>
    )
  }
  return (
    <div className={cn(operationalListShellClass, "overflow-hidden")}>
      <ul>
        {historico.map((r, i) => {
          const cancelada = r.contaStatus === "CANCELADO"
          return (
            <li key={r.id} className={cn("px-4 py-3", i > 0 && "border-t border-[#efe8dc]", cancelada && "opacity-60")}>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[#2c201b]">
                    Retirada #{r.id} · <span className="font-mono">{formatarReais(r.valorC)}</span>
                    {cancelada && <span className="ml-2 text-xs font-normal text-[#8f3f37]">cancelada</span>}
                  </p>
                  <p className="text-xs text-[#6f6556]">
                    Criada em {formatDateOnlyPtBr(r.criadoEm)} · vence {formatDateOnlyPtBr(r.contaVencimento)} ·{" "}
                    {r.obras.length} obra{r.obras.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Link
                  href={`/contas-pagar?highlight=${r.contaPagarId}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-[#393316] hover:underline"
                >
                  Ver conta a pagar <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5b5347]">
                {r.obras.map((o) => (
                  <li key={o.obraId}>
                    <Link href={`/obras/${o.obraId}`} className="hover:underline">
                      {o.titulo}
                    </Link>{" "}
                    <span className="font-mono">{formatarReais(o.valorC)}</span>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
