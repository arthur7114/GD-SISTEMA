"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { AlertTriangle, ArrowUpRight, ChevronDown, Info, Loader2, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { MoneyInput } from "@/components/ui/money-input"
import { PageLayout } from "@/components/ui/pageLayout"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  operationalListGhostButtonClass,
  operationalListMutedButtonClass,
  operationalListShellClass,
} from "@/components/ui/operational-list-styles"
import { desligarRetiradaPaga } from "@/actions/retiradas/retiradas"
import { formatDateOnlyPtBr } from "@/lib/date-only"
import { formatarReais, reaisParaCentavos, type Teto } from "@/lib/retiradas/calculo"
import type { ObraEmAndamento, ObraPainel, PainelRetiradas, ResumoMes, RetiradaHistorico, RetiradaSemObra } from "@/lib/retiradas/dados"
import { cn } from "@/lib/utils"

import { botaoPrimario, numero, vermelho } from "./estilos"
import FecharFinanceiroDialog from "./FecharFinanceiroDialog"
import IncluirObraAntigaDialog from "./IncluirObraAntigaDialog"
import ResumoDoMes from "./ResumoDoMes"
import RetiradaDialog, { type ObraSelecionada } from "./RetiradaDialog"
import VincularRetiradaDialog from "./VincularRetiradaDialog"

const PAGINA = 50

type Aba = "retirar" | "feitas" | "mes"
type Props = { painel: PainelRetiradas; historico: RetiradaHistorico[]; resumo: ResumoMes; abaInicial: Aba }

export default function RetiradasClient({ painel, historico, resumo, abaInicial }: Props) {
  const router = useRouter()
  const [aba, setAba] = useState<Aba>(abaInicial)
  const [selecionadas, setSelecionadas] = useState<Set<number>>(new Set())
  const [alvo, setAlvo] = useState<number | null>(null)
  const [retiradaAberta, setRetiradaAberta] = useState<null | { obras: ObraSelecionada[]; alvoC: number | null }>(null)
  const [fechandoObra, setFechandoObra] = useState<number | null>(null)
  const [incluirAberto, setIncluirAberto] = useState(false)
  const [ligando, setLigando] = useState<RetiradaSemObra | null>(null)
  const [mostrarSemSaldo, setMostrarSemSaldo] = useState(false)
  const [limite, setLimite] = useState(PAGINA)
  const [filtroObra, setFiltroObra] = useState<null | { obraId: number; titulo: string }>(null)

  const { teto } = painel
  const liberadas = painel.liberadas
  const porId = useMemo(() => new Map(liberadas.map((o) => [o.obraId, o])), [liberadas])

  // Seleção some sozinha se a obra deixou de estar liberada depois de um refresh.
  const selecaoValida = useMemo(() => [...selecionadas].filter((id) => porId.has(id)), [selecionadas, porId])
  const totalSelecionadoC = selecaoValida.reduce((s, id) => s + (porId.get(id)?.saldo.disponivelC ?? 0), 0)
  const todasMarcadas = liberadas.length > 0 && selecaoValida.length === liberadas.length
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

  function abrirRetiradaPorValor(valorC: number | null) {
    if (!valorC) return
    setRetiradaAberta({ obras: liberadas.map(paraDialogo), alvoC: valorC })
  }

  function alternar(id: number, marcado: boolean) {
    setSelecionadas((atual) => {
      const novo = new Set(atual)
      if (marcado) novo.add(id)
      else novo.delete(id)
      return novo
    })
  }

  function marcarTodas() {
    setSelecionadas(todasMarcadas ? new Set() : new Set(liberadas.map((o) => o.obraId)))
  }

  function verRetiradasDa(o: ObraPainel) {
    setFiltroObra({ obraId: o.obraId, titulo: o.titulo })
    setAba("feitas")
  }

  function aposMudanca() {
    setSelecionadas(new Set())
    setAlvo(null)
    router.refresh()
  }

  const nadaFechado = liberadas.length === 0 && painel.semSaldo.length === 0
  const tudoRetirado = liberadas.length === 0 && painel.semSaldo.length > 0
  const aguardandoReceber = painel.retiradoAcima.filter(cobreComAReceber).length
  const aDescoberto = painel.retiradoAcima.length - aguardandoReceber
  const temAvisos =
    painel.pagasSemObra.length > 0 ||
    painel.recorrentesSemParcelaNoMes > 0 || painel.atencao.length > 0 || painel.retiradoAcima.length > 0

  return (
    <PageLayout title="Retiradas" links={[{ label: "Home", href: "/" }]} pageBackground="bg-[#F7F4EE]">
      <div className="space-y-4 pb-36 md:pb-24">
        <Resumo
          teto={teto}
          emAndamento={painel.emAndamento}
          despesaFixaMediaC={painel.despesaFixaMediaC}
          retiradasAPagarC={painel.retiradasAPagarC}
          nLiberadas={liberadas.length}
          nSemFechamento={painel.semFechamento.length}
          onRetirar={() => abrirRetiradaPorValor(teto.podeRetirarC)}
        />

        {temAvisos && (
          <div className="space-y-2">
            {painel.pagasSemObra.length > 0 && <AvisoPagasSemObra contas={painel.pagasSemObra} onLigar={setLigando} />}
            {painel.recorrentesSemParcelaNoMes > 0 && (
              <Aviso tom="info">
                {painel.recorrentesSemParcelaNoMes} conta(s) recorrente(s) ainda não foram lançadas neste mês e não entram no
                dinheiro da GD.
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
              <AvisoRetiradoAMais key={`ac-${o.obraId}`} obra={o} onVerContas={() => setFechandoObra(o.obraId)} />
            ))}
          </div>
        )}

        <Tabs value={aba} onValueChange={(v) => setAba(v as Aba)} className="space-y-3">
          <TabsList>
            <TabsTrigger value="retirar">Para retirar</TabsTrigger>
            <TabsTrigger value="feitas">Retiradas feitas ({historico.length})</TabsTrigger>
            <TabsTrigger value="mes">Por mês</TabsTrigger>
          </TabsList>

          <TabsContent value="retirar" className="space-y-4">
            {/* Liberadas */}
            <section className={cn(operationalListShellClass, "overflow-hidden")}>
              <CabecalhoGrupo
                titulo="Liberadas para retirada"
                acao={
                  liberadas.length > 1 ? (
                    <Button variant="ghost" className={operationalListGhostButtonClass} onClick={marcarTodas}>
                      {todasMarcadas ? "Desmarcar todas" : `Marcar todas (${liberadas.length})`}
                    </Button>
                  ) : null
                }
              />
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
                        onVerRetiradas={() => verRetiradasDa(o)}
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
                          Lucro hoje{" "}
                          <span className={cn(numero, "font-medium", o.saldo.lucroC < 0 ? vermelho : "text-[#2c201b]")}>
                            {formatarReais(o.saldo.lucroC)}
                          </span>
                        </span>
                        <Button className={cn(botaoPrimario, "h-9 rounded-lg")} onClick={() => setFechandoObra(o.obraId)}>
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
                  className="flex w-full items-center justify-between px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#393316]"
                  aria-expanded={mostrarSemSaldo}
                >
                  <span className="text-sm font-semibold text-[#2c201b]">
                    Fechadas sem saldo ({painel.semSaldo.length})
                    {aguardandoReceber > 0 && (
                      <span className="ml-2 text-xs font-medium text-amber-800">
                        {aguardandoReceber} aguardando receber
                      </span>
                    )}
                    {aDescoberto > 0 && (
                      <span className={cn("ml-2 text-xs font-medium", vermelho)}>{aDescoberto} com retirado a mais</span>
                    )}
                  </span>
                  <ChevronDown className={cn("size-4 text-[#7b705f] transition-transform", mostrarSemSaldo && "rotate-180")} />
                </button>
                {mostrarSemSaldo && (
                  <>
                    <LinhaTitulos />
                    <ul>
                      {painel.semSaldo.map((o) => (
                        <LinhaObra
                          key={o.obraId}
                          obra={o}
                          onFechamento={() => setFechandoObra(o.obraId)}
                          onVerRetiradas={() => verRetiradasDa(o)}
                        />
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}

            <p className="px-1 text-sm text-[#6f6556]">
              O painel mostra obras concluídas a partir de {formatDateOnlyPtBr(painel.dataCorte)}.{" "}
              <button
                type="button"
                onClick={() => setIncluirAberto(true)}
                className="font-medium text-[#393316] underline underline-offset-2 hover:text-[#2c201b]"
              >
                Incluir obra anterior
              </button>
            </p>
          </TabsContent>

          <TabsContent value="feitas">
            <Historico
              historico={historico}
              filtro={filtroObra}
              onLimparFiltro={() => setFiltroObra(null)}
              onMudou={aposMudanca}
            />
          </TabsContent>

          <TabsContent value="mes">
            <ResumoDoMes resumo={resumo} hoje={painel.hoje} onLigar={setLigando} />
          </TabsContent>
        </Tabs>
      </div>

      {/* Rodapé fixo da seleção: só na aba de retirar */}
      {aba === "retirar" && liberadas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#ddd6c9] bg-[#f7f4ed]/95 backdrop-blur md:left-[var(--sidebar-width)]">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:justify-between">
            <div className="flex min-h-10 items-center gap-3 text-sm text-[#2c201b]">
              {selecaoValida.length > 0 ? (
                <>
                  <span>
                    {selecaoValida.length} obra{selecaoValida.length === 1 ? "" : "s"} ·{" "}
                    <span className={cn(numero, "font-semibold")}>{formatarReais(totalSelecionadoC)}</span>
                  </span>
                  <Button className={cn(botaoPrimario, "h-10 rounded-lg px-4")} onClick={abrirRetiradaSelecionadas}>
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
                abrirRetiradaPorValor(alvoC)
              }}
            >
              <label
                htmlFor="alvo-retirada"
                className="sr-only text-sm text-[#6f6556] lg:not-sr-only lg:whitespace-nowrap"
              >
                Ou digite quanto quer retirar
              </label>
              <MoneyInput
                id="alvo-retirada"
                className="h-10 min-w-0 flex-1 bg-white sm:w-40 sm:flex-none"
                value={alvo}
                onValueChange={setAlvo}
                placeholder="Quanto quer retirar?"
              />
              <Button type="submit" variant="outline" className={cn(operationalListMutedButtonClass, "h-10")} disabled={!alvoC}>
                Montar retirada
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

      {ligando && (
        <VincularRetiradaDialog
          key={ligando.contaPagarId}
          conta={ligando}
          obras={liberadas.map(paraDialogo)}
          onFechar={() => setLigando(null)}
          onMudou={aposMudanca}
        />
      )}

      <IncluirObraAntigaDialog
        aberto={incluirAberto}
        dataCorte={painel.dataCorte}
        onFechar={() => setIncluirAberto(false)}
        onIncluida={aposMudanca}
      />
    </PageLayout>
  )
}

// ─── Resumo: a resposta para "quanto posso tirar?" ─────────────────────────

function frasePrincipal(teto: Teto, nLiberadas: number, nSemFechamento: number): { texto: string; perigo: boolean } {
  if (nLiberadas === 0) {
    return {
      texto:
        nSemFechamento > 0
          ? "Nenhum lucro liberado. Feche o financeiro das obras finalizadas abaixo para liberar."
          : "Nenhum lucro liberado agora.",
      perigo: false,
    }
  }
  if (teto.tetoC <= 0) {
    return {
      texto: "O dinheiro do caixa já tem dono: é das obras em andamento ou de contas já lançadas. Retirar agora usa esse dinheiro.",
      perigo: true,
    }
  }
  if (teto.disponivelObrasC <= teto.tetoC) {
    return {
      texto: `É todo o lucro liberado nas obras. Depois dele ainda sobram ${formatarReais(teto.tetoC - teto.disponivelObrasC)} de dinheiro da GD no caixa.`,
      perigo: false,
    }
  }
  return {
    texto: `O caixa limita: as obras têm ${formatarReais(teto.disponivelObrasC)} liberado, mas só ${formatarReais(teto.tetoC)} do caixa é da GD. O resto é das obras em andamento ou de contas já lançadas.`,
    perigo: false,
  }
}

function Resumo({
  teto,
  emAndamento,
  despesaFixaMediaC,
  retiradasAPagarC,
  nLiberadas,
  nSemFechamento,
  onRetirar,
}: {
  teto: Teto
  emAndamento: ObraEmAndamento[]
  despesaFixaMediaC: number
  retiradasAPagarC: number
  nLiberadas: number
  nSemFechamento: number
  onRetirar: () => void
}) {
  const frase = frasePrincipal(teto, nLiberadas, nSemFechamento)
  const outrasContasC = teto.outrasContasC - retiradasAPagarC
  return (
    <section
      aria-labelledby="pode-retirar"
      className={cn(operationalListShellClass, "grid overflow-hidden lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]")}
    >
      <div className="space-y-3 p-5 md:p-6">
        <h2 id="pode-retirar" className="text-sm font-medium text-[#6f6556]">
          Pode retirar agora
        </h2>
        <p className={cn(numero, "text-4xl font-semibold tracking-tight text-[#2c201b] md:text-5xl")}>
          {formatarReais(teto.podeRetirarC)}
        </p>
        <p className={cn("max-w-prose text-sm", frase.perigo ? vermelho : "text-[#5b5347]")}>{frase.texto}</p>
        {teto.podeRetirarC > 0 && (
          <Button className={cn(botaoPrimario, "h-11 rounded-lg px-5 text-base")} onClick={onRetirar}>
            Retirar {formatarReais(teto.podeRetirarC)}
          </Button>
        )}
      </div>

      <dl className="divide-y divide-[#efe8dc] border-t border-[#efe8dc] bg-[#faf8f3] text-sm lg:border-l lg:border-t-0">
        <div className="space-y-1 p-5">
          <dt className="text-[#6f6556]">Liberado nas obras</dt>
          <dd className={cn(numero, "text-xl font-semibold text-[#2c201b]")}>{formatarReais(teto.disponivelObrasC)}</dd>
          <dd className="text-xs text-[#6f6556]">
            {nLiberadas} obra{nLiberadas === 1 ? "" : "s"} fechada{nLiberadas === 1 ? "" : "s"} com saldo
          </dd>
        </div>
        <div className="space-y-1 p-5">
          <dt className="text-[#6f6556]">Dinheiro da GD no caixa</dt>
          <dd className={cn(numero, "text-xl font-semibold", teto.tetoC < 0 ? vermelho : "text-[#2c201b]")}>
            {formatarReais(teto.tetoC)}
          </dd>
          <dd className="text-xs text-[#6f6556]">
            Caixa <span className={numero}>{formatarReais(teto.caixaC)}</span> − obras em andamento{" "}
            <span className={numero}>{formatarReais(teto.reservaObrasC)}</span>
            {outrasContasC > 0 && (
              <>
                {" "}
                − outras contas a pagar <span className={numero}>{formatarReais(outrasContasC)}</span>
              </>
            )}
            {retiradasAPagarC > 0 && (
              <>
                {" "}
                − suas retiradas ainda sem baixa <span className={numero}>{formatarReais(retiradasAPagarC)}</span>
              </>
            )}
            .
          </dd>
          {despesaFixaMediaC > 0 && (
            <dd className="text-xs text-[#6f6556]">
              Não guarda a despesa fixa, em média <span className={numero}>{formatarReais(despesaFixaMediaC)}</span> por mês.
            </dd>
          )}
          {emAndamento.length > 0 && (
            <dd>
              <details className="text-xs text-[#5b5347]">
                <summary className="w-fit cursor-pointer py-1 font-medium text-[#393316] underline underline-offset-2">
                  Ver obras em andamento ({emAndamento.length})
                </summary>
                <p className="mt-1 text-[#6f6556]">Recebido do cliente e ainda não gasto. Negativo: a GD adiantou.</p>
                <ul className="mt-1 divide-y divide-[#efe8dc]">
                  {emAndamento.map((o) => (
                    <li key={o.obraId} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate" title={o.titulo}>
                        {o.titulo}
                      </span>
                      <span className={cn(numero, "shrink-0", o.reservaC < 0 && vermelho)}>{formatarReais(o.reservaC)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </dd>
          )}
          {(outrasContasC > 0 || retiradasAPagarC > 0) && (
            <dd className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {outrasContasC > 0 && (
                <Link
                  href="/contas-pagar?status=PENDENTE,PARCIAL,ATRASADO"
                  className="whitespace-nowrap font-medium text-[#393316] underline underline-offset-2"
                >
                  Ver contas a pagar
                </Link>
              )}
              {retiradasAPagarC > 0 && (
                <Link
                  href={`/contas-pagar?status=PENDENTE,PARCIAL,ATRASADO&search=${encodeURIComponent("Retirada de lucro")}`}
                  className="whitespace-nowrap font-medium text-[#393316] underline underline-offset-2"
                >
                  Dar baixa nas retiradas
                </Link>
              )}
            </dd>
          )}
        </div>
      </dl>
    </section>
  )
}

// ─── Avisos ─────────────────────────────────────────────────────────────────

function Aviso({ tom, children }: { tom: "perigo" | "atencao" | "info"; children: React.ReactNode }) {
  const estilo = {
    perigo: "border-red-200 bg-red-50 text-red-900",
    atencao: "border-amber-200 bg-amber-50 text-amber-900",
    info: "border-[#e8e1d6] bg-white text-[#5b5347]",
  }[tom]
  const Icone = tom === "info" ? Info : AlertTriangle
  return (
    <div className={cn("flex items-start gap-2 rounded-xl border px-4 py-3 text-sm", estilo)}>
      <Icone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  )
}

/** Dinheiro que já saiu e o painel não descontou de obra nenhuma: o liberado está maior do que devia. */
function AvisoPagasSemObra({ contas, onLigar }: { contas: RetiradaSemObra[]; onLigar: (c: RetiradaSemObra) => void }) {
  const totalC = contas.reduce((s, c) => s + c.valorC, 0)
  return (
    <section
      aria-labelledby="pagas-sem-obra"
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <h2 id="pagas-sem-obra" className="font-semibold">
            {contas.length === 1 ? "1 retirada já paga" : `${contas.length} retiradas já pagas`} sem obra:{" "}
            <span className={numero}>{formatarReais(totalC)}</span>
          </h2>
          <p>O painel ainda não descontou esse valor do liberado. Ligue às obras antes de fazer outra retirada.</p>
        </div>
      </div>
      <ul className="mt-2 max-h-64 overflow-y-auto sm:pl-6">
        {contas.map((c) => (
          <li key={c.contaPagarId} className="flex items-center justify-between gap-3 border-t border-amber-200 py-2">
            <div className="min-w-0">
              <p className={cn(numero, "font-medium")}>{formatarReais(c.valorC)}</p>
              <p className="truncate text-xs" title={c.descricao}>
                Paga em {formatDateOnlyPtBr(c.pagaEm)} · {c.descricao}
              </p>
            </div>
            <Button
              variant="outline"
              className={cn(operationalListMutedButtonClass, "h-10 shrink-0")}
              onClick={() => onLigar(c)}
              aria-label={`Ligar às obras a retirada de ${formatarReais(c.valorC)} paga em ${formatDateOnlyPtBr(c.pagaEm)}`}
            >
              Ligar às obras
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Retirado a mais que o a receber cobre: é espera, não erro. */
function cobreComAReceber(obra: ObraPainel) {
  return obra.saldo.retiradoAcimaC > 0 && obra.saldo.travadoC >= obra.saldo.retiradoAcimaC
}

function AvisoRetiradoAMais({ obra, onVerContas }: { obra: ObraPainel; onVerContas: () => void }) {
  const s = obra.saldo
  const cobre = cobreComAReceber(obra)
  return (
    <Aviso tom={cobre ? "atencao" : "perigo"}>
      <Link href={`/obras/${obra.obraId}`} className="font-semibold underline underline-offset-2">
        {obra.titulo}
      </Link>{" "}
      {cobre ? (
        <>
          teve {formatarReais(s.retiradoAcimaC)} retirado antes de receber. Volta ao normal quando entrar o que falta
          receber ({formatarReais(obra.aReceberAbertoC)}).
        </>
      ) : (
        <>
          teve {formatarReais(s.retiradoAcimaC)} retirado a mais do que o lucro dela. Entrou custo depois da retirada.
          {s.travadoC > 0 && ` Mesmo depois de receber o que falta, ficam ${formatarReais(s.retiradoAcimaC - s.travadoC)} a descoberto.`}
        </>
      )}{" "}
      <button type="button" onClick={onVerContas} className="font-semibold underline underline-offset-2">
        Ver contas da obra
      </button>
    </Aviso>
  )
}

// ─── Lista de obras ─────────────────────────────────────────────────────────

function CabecalhoGrupo({ titulo, descricao, acao }: { titulo: string; descricao?: string; acao?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div>
        <h2 className="text-sm font-semibold text-[#2c201b]">{titulo}</h2>
        {descricao && <p className="text-xs text-[#6f6556]">{descricao}</p>}
      </div>
      {acao}
    </div>
  )
}

// No celular: caixa + nome na mesma linha e os valores embaixo do nome. No xl: tabela.
const GRADE =
  "grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 xl:grid-cols-[1.25rem_minmax(0,1fr)_8.5rem_8rem_7rem_8.5rem] xl:items-center xl:gap-y-0"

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

const botaoValor =
  "rounded-sm text-right hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#393316] focus-visible:ring-offset-2"

function Chip({ children, tom = "neutro" }: { children: React.ReactNode; tom?: "neutro" | "perigo" | "espera" }) {
  return (
    <span
      className={cn(
        "ml-1.5 inline-block rounded-md border px-1.5 py-px align-middle text-[11px] font-medium",
        {
          neutro: "border-[#ddd7cc] bg-[#f6f4ef] text-[#5f584c]",
          perigo: "border-red-200 bg-red-50 text-[#8f3f37]",
          espera: "border-amber-200 bg-amber-50 text-amber-900",
        }[tom]
      )}
    >
      {children}
    </span>
  )
}

function LinhaObra({
  obra,
  selecionada,
  onSelecionar,
  onFechamento,
  onVerRetiradas,
}: {
  obra: ObraPainel
  selecionada?: boolean
  onSelecionar?: (marcado: boolean) => void
  onFechamento: () => void
  onVerRetiradas: () => void
}) {
  const s = obra.saldo
  const prejuizo = s.lucroC < 0
  return (
    <li
      className={cn(
        GRADE,
        "border-t border-[#efe8dc] px-4 py-3",
        onSelecionar && "cursor-pointer hover:bg-[#faf8f4]",
        selecionada && "bg-[#f6f2e7] hover:bg-[#f3ecdc]"
      )}
      onClick={
        onSelecionar
          ? (e) => {
              // Clique na linha marca a obra; links e botões dentro dela seguem o próprio caminho.
              if ((e.target as HTMLElement).closest("a,button,input")) return
              onSelecionar(!selecionada)
            }
          : undefined
      }
    >
      <div className="pt-0.5 xl:pt-0">
        {onSelecionar ? (
          <Checkbox
            checked={selecionada}
            onCheckedChange={(v) => onSelecionar(v === true)}
            aria-label={`Selecionar ${obra.titulo}`}
            className="size-5 rounded border-[#8f8473] bg-white focus-visible:ring-[#393316] data-[state=checked]:!border-[#2c201b] data-[state=checked]:!bg-[#2c201b] data-[state=checked]:text-white"
          />
        ) : null}
      </div>
      <NomeObra obra={obra} />
      <Valor rotulo="Lucro">
        <button
          type="button"
          onClick={onFechamento}
          className={cn(botaoValor, prejuizo && vermelho)}
          aria-label={`Ver como chegou no lucro de ${obra.titulo}: ${formatarReais(s.lucroC)}`}
        >
          {formatarReais(s.lucroC)}
        </button>
        {prejuizo && <Chip tom="perigo">prejuízo</Chip>}
      </Valor>
      <Valor rotulo="Travado">
        {s.travadoC > 0 ? (
          <button
            type="button"
            onClick={onFechamento}
            className={botaoValor}
            aria-label={`Ver contas a receber de ${obra.titulo}: ${formatarReais(s.travadoC)} travado`}
          >
            {formatarReais(s.travadoC)}
            <span className="block text-[11px] text-[#6f6556]">
              {obra.contasReceberAbertas} a receber
            </span>
          </button>
        ) : (
          <span className="text-[#6f6556]" aria-label="Nada travado">—</span>
        )}
      </Valor>
      <Valor rotulo="Retirado">
        {s.retiradoC > 0 ? (
          <button
            type="button"
            onClick={onVerRetiradas}
            className={botaoValor}
            aria-label={`Ver retiradas de ${obra.titulo}: ${formatarReais(s.retiradoC)}`}
          >
            {formatarReais(s.retiradoC)}
          </button>
        ) : (
          <span className="text-[#6f6556]" aria-label="Nada retirado">—</span>
        )}
      </Valor>
      <Valor rotulo="Liberado" forte>
        {s.retiradoAcimaC > 0 ? (
          cobreComAReceber(obra) ? (
            <>
              <span className="text-amber-800">−{formatarReais(s.retiradoAcimaC)}</span>
              <Chip tom="espera">aguardando receber</Chip>
            </>
          ) : (
            <>
              <span className={vermelho}>−{formatarReais(s.retiradoAcimaC)}</span>
              <Chip tom="perigo">retirado a mais</Chip>
            </>
          )
        ) : (
          formatarReais(s.disponivelC)
        )}
      </Valor>
    </li>
  )
}

function Valor({ rotulo, forte, children }: { rotulo: string; forte?: boolean; children: React.ReactNode }) {
  return (
    <div className="col-start-2 flex items-baseline justify-between gap-2 xl:col-start-auto xl:block xl:text-right">
      <span className="text-xs text-[#6f6556] xl:hidden">{rotulo}</span>
      <span className={cn(numero, "text-sm", forte ? "font-semibold text-[#2c201b]" : "text-[#5b5347]")}>{children}</span>
    </div>
  )
}

// ─── Histórico ──────────────────────────────────────────────────────────────

function situacaoConta(status: string): { texto: string; classe: string } {
  switch (status) {
    case "PAGO":
      return { texto: "paga", classe: "border-[#cfe3d6] bg-[#eef6f1] text-[#2f6b4a]" }
    case "PARCIAL":
      return { texto: "paga em parte", classe: "border-amber-200 bg-amber-50 text-amber-900" }
    case "ATRASADO":
      return { texto: "atrasada", classe: "border-red-200 bg-red-50 text-[#8f3f37]" }
    case "CANCELADO":
      return { texto: "cancelada", classe: "border-[#ddd7cc] bg-[#f6f4ef] text-[#5f584c]" }
    default:
      return { texto: "a pagar", classe: "border-[#ddd7cc] bg-white text-[#393316]" }
  }
}

function Historico({
  historico,
  filtro,
  onLimparFiltro,
  onMudou,
}: {
  historico: RetiradaHistorico[]
  filtro: null | { obraId: number; titulo: string }
  onLimparFiltro: () => void
  onMudou: () => void
}) {
  const lista = filtro ? historico.filter((r) => r.obras.some((o) => o.obraId === filtro.obraId)) : historico

  if (historico.length === 0) {
    return (
      <div className={cn(operationalListShellClass, "px-4 py-10 text-center text-sm text-[#6f6556]")}>
        Nenhuma retirada feita ainda.
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {filtro && (
        <div className="flex items-center gap-2 text-sm text-[#5b5347]">
          <span>
            Retiradas de <span className="font-medium text-[#2c201b]">{filtro.titulo}</span>
          </span>
          <Button variant="ghost" className={cn(operationalListGhostButtonClass, "h-8 px-2")} onClick={onLimparFiltro}>
            <X className="mr-1 size-3.5" aria-hidden="true" />
            Ver todas
          </Button>
        </div>
      )}
      <div className={cn(operationalListShellClass, "overflow-hidden")}>
        {lista.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-[#6f6556]">Nenhuma retirada desta obra nas últimas 50.</p>
        ) : (
          <ul>
            {lista.map((r, i) => {
              const cancelada = r.contaStatus === "CANCELADO"
              const situacao = situacaoConta(r.contaStatus)
              return (
                <li key={r.id} className={cn("px-4 py-3", i > 0 && "border-t border-[#efe8dc]")}>
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-[#2c201b]">
                        <span>
                          Retirada <span className="font-mono">#{r.id}</span> ·{" "}
                          <span className={cn(numero, cancelada && "text-[#6f6556] line-through")}>
                            {formatarReais(r.valorC)}
                          </span>
                        </span>
                        <span className={cn("rounded-md border px-1.5 py-px text-[11px] font-medium", situacao.classe)}>
                          {situacao.texto}
                        </span>
                      </p>
                      <p className="text-xs text-[#6f6556]">
                        {r.vinculada
                          ? `Paga em ${formatDateOnlyPtBr(r.pagaEm)} · ligada às obras em ${formatDateOnlyPtBr(r.criadoEm)}`
                          : `Criada em ${formatDateOnlyPtBr(r.criadoEm)} · vence ${formatDateOnlyPtBr(r.contaVencimento)}`}{" "}
                        · {r.obras.length} obra{r.obras.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <Link
                      href={`/contas-pagar?highlight=${r.contaPagarId}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-[#393316] hover:underline"
                    >
                      Ver conta a pagar <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5b5347]">
                    {r.obras.map((o) => (
                      <li key={o.obraId}>
                        <Link href={`/obras/${o.obraId}`} className="hover:underline">
                          {o.titulo}
                        </Link>{" "}
                        <span className={numero}>{formatarReais(o.valorC)}</span>
                      </li>
                    ))}
                  </ul>
                  {r.vinculada && <DesfazerLigacao retiradaId={r.id} onDesfeita={onMudou} />}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

function DesfazerLigacao({ retiradaId, onDesfeita }: { retiradaId: number; onDesfeita: () => void }) {
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function desfazer() {
    if (enviando) return
    setEnviando(true)
    try {
      const r = await desligarRetiradaPaga(retiradaId)
      if (!r.ok) {
        toast.error(r.erro)
        return
      }
      toast.success("Ligação desfeita. O valor voltou para o liberado das obras.")
      onDesfeita()
    } catch {
      toast.error("Não deu para desfazer. Confira a conexão e tente de novo.")
    } finally {
      setEnviando(false)
    }
  }

  if (!confirmando) {
    return (
      <Button
        variant="ghost"
        className={cn(operationalListGhostButtonClass, "-ml-2 mt-1 px-2")}
        onClick={() => setConfirmando(true)}
      >
        Desfazer ligação
      </Button>
    )
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#2c201b]">
      <span>Desfazer? A conta continua paga e o valor volta para o liberado das obras.</span>
      <Button variant="outline" className={operationalListMutedButtonClass} onClick={desfazer} disabled={enviando}>
        {enviando && <Loader2 className="mr-2 size-4 animate-spin" />}
        Sim, desfazer
      </Button>
      <Button variant="ghost" className={operationalListGhostButtonClass} onClick={() => setConfirmando(false)} disabled={enviando}>
        Não
      </Button>
    </div>
  )
}
