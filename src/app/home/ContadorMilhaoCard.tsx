import { Trophy } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { rotuloMes, type ContadorMilhaoDTO } from "@/lib/marcos/contador-milhao"
import { INICIO_GD } from "@/lib/marcos/historico-faturamento"
import { formatCurrency } from "@/lib/utils"

function meses(n: number) {
  return `${n} ${n === 1 ? "mês" : "meses"}`
}

function Cabecalho({ desde, milhoes }: { desde: string | null; milhoes: number }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Trophy className="w-5 h-5" style={{ color: "#2c201b" }} />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">Contador do milhão</p>
          {desde && <p className="text-xs text-muted-foreground">desde {desde}</p>}
        </div>
      </div>
      {milhoes > 0 && (
        <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground whitespace-nowrap">
          {milhoes} {milhoes === 1 ? "milhão" : "milhões"}
        </span>
      )}
    </div>
  )
}

function Lucro({ total, desde }: { total: number; desde: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">
        Lucro das obras concluídas{desde ? ` desde ${rotuloMes(desde)}` : ""}
      </p>
      <p className="text-lg font-bold text-foreground">{formatCurrency(total)}</p>
    </div>
  )
}

export function ContadorMilhaoCard({ contador }: { contador: ContadorMilhaoDTO }) {
  const desde = contador.inicio ? rotuloMes(contador.inicio) : null

  if (!contador.completo) {
    const faltando = contador.historicoFaltando
    return (
      <Card className="bg-card border-border shadow-sm">
        <CardContent className="p-5 space-y-4">
          <Cabecalho desde={desde} milhoes={0} />
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <p className="text-2xl font-bold text-foreground">{formatCurrency(contador.total)}</p>
              <p className="text-xs text-muted-foreground">
                faturados em {contador.obrasNoSistema} {contador.obrasNoSistema === 1 ? "obra" : "obras"}
              </p>
            </div>
            <Lucro total={contador.lucro.total} desde={contador.lucro.desde} />
          </div>
          <p className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            O contador conta desde {rotuloMes(INICIO_GD)}. Faltam {meses(faltando.length)} da planilha
            {faltando.length > 0 ? ` (${rotuloMes(faltando[0])} a ${rotuloMes(faltando[faltando.length - 1])})` : ""} para
            mostrar os milhões, o recorde e quanto falta para o próximo.
          </p>
        </CardContent>
      </Card>
    )
  }

  const { proximo, recorde } = contador
  const progresso = Math.round(proximo.progresso * 100)

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardContent className="p-5 space-y-5">
        <Cabecalho desde={desde} milhoes={contador.milhoes} />

        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <div className="space-y-3">
            <div>
              <p className="text-3xl font-bold text-foreground">{formatCurrency(contador.total)}</p>
              <p className="text-xs text-muted-foreground">faturados até agora</p>
            </div>

            <div
              role="progressbar"
              aria-label={`Caminho até o ${proximo.numero}º milhão`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progresso}
              className="h-3 rounded-full bg-muted overflow-hidden"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${progresso}%` }} />
            </div>

            <div>
              <p className="text-sm text-foreground">
                Faltam <strong>{formatCurrency(proximo.falta)}</strong> para o {proximo.numero}º milhão
              </p>
              <p className="text-xs text-muted-foreground">
                {meses(proximo.mesesAteAgora)} neste milhão
                {recorde ? ` · recorde: ${meses(recorde.meses)}` : ""}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <Lucro total={contador.lucro.total} desde={contador.lucro.desde} />

            {contador.marcos.length > 0 && (
              <ul className="space-y-1">
                {contador.marcos.map((marco) => (
                  <li key={marco.numero} className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-foreground">
                      {marco.numero}º milhão
                      {recorde?.numero === marco.numero && (
                        <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                          recorde
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground whitespace-nowrap">
                      {rotuloMes(marco.mes)} · {meses(marco.meses)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
