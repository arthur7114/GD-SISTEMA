"use client"
import {CamposComerciais, type Identificacao} from "./CamposComerciais"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { salvar } from "./actions"
import { origens, porOrcamento, rotulos, type Acao } from "./model"

type Opcao = { id: number; nome: string }
type Props = {
  lead: number
  versao: string
  acoes: Acao[]
  orcamentos: (Opcao & { aberto: boolean })[]
  motivos: Opcao[]
  candidatos: Opcao[]
  pendencias: { id: string; nome: string }[]
}
const select = "block mt-1 w-full min-w-0 rounded-lg border bg-background p-2 text-sm"
export default function Registro({ lead, versao, acoes, orcamentos, motivos, candidatos, pendencias }: Props) {
  const [tipo, escolher] = useState(acoes[0])
  const [historico, revisar] = useState(pendencias[0]?.id || "")
  const [salvando, marcar] = useState(false)
  const [erro, avisar] = useState("")
  const [comercial,setComercial]=useState<Identificacao>({})
  if (!tipo) return null
  const opcoes = tipo === "ORCAMENTO_CRIADO" ? candidatos : orcamentos.filter(o => o.aberto || tipo !== "PROPOSTA_ENVIADA")
  const visita = tipo === "VISITA_AGENDADA"
  return (
    <form className="space-y-3 text-sm" onSubmit={async e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      marcar(true)
      try {
        const r = await salvar(form)
        if (r.erro) avisar(r.erro)
        else toast.success("Registro salvo.")
      } catch {
        avisar("Falha de conexão. Confira o histórico antes de repetir.")
      } finally { marcar(false) }
    }}>
      <input type="hidden" name="lead" value={lead} />
      <input type="hidden" name="versao" value={versao} />
      <label className="block">Ação
        <select name="tipo" className={select} value={tipo} onChange={e => { escolher(e.target.value as Acao); avisar("") }}>
          {acoes.map(x => <option key={x} value={x}>{rotulos[x]}</option>)}
        </select>
      </label>
      <div key={tipo} className="space-y-3">
        {(tipo==="ATENDIMENTO_INICIADO" || tipo==="ORCAMENTO_CRIADO" || (tipo==="PROPOSTA_ENVIADA" && !historico)) &&
          <CamposComerciais oportunidade={lead} valor={comercial} alterar={setComercial}/>}
        {tipo === "PROPOSTA_ENVIADA" && pendencias.length > 0 &&
          <label className="block">Envio a confirmar
            <select name="historico" className={select} value={historico} onChange={e => revisar(e.target.value)}>
              {pendencias.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value="">Novo envio feito agora</option>
            </select>
          </label>}
        {tipo === "ORIGEM_CORRIGIDA" && <label className="block">Origem confirmada
          <select required name="origem" defaultValue="" className={select}><option value="">Selecione</option>
            {Object.entries(origens).filter(([k]) => k !== "NAO_INFORMADA").map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>}
        {tipo === "PROXIMA_ACAO" && <label className="block">Quem deve agir
          <select name="responsavel" className={select}><option>Equipe</option><option>Cliente</option><option>Edson</option></select>
        </label>}
        {tipo === "PERDIDO" && <label className="block">Motivo da perda
          <select name="motivo" required defaultValue="" className={select}><option value="">Selecione</option>
            {motivos.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>}
        {porOrcamento.includes(tipo) && <label className="block">Orçamento
          <select name="orcamento" required defaultValue="" className={select}><option value="">Selecione</option>
            {opcoes.map(o => <option key={o.id} value={o.id}>#{o.id} · {o.nome}</option>)}
          </select>
        </label>}
        {(visita || ["PROXIMA_ACAO", "PERDIDO", "AGUARDANDO_CLIENTE"].includes(tipo)) &&
          <label className="block">{visita ? "Data da visita" : "Retorno opcional"} (Fortaleza)
            <Input id="data-comercial" className="mt-1" name="data" type="datetime-local" required={visita} />
          </label>}
        <label className="block">{tipo === "PROXIMA_ACAO" ? "Próximo passo" : tipo === "ORIGEM_CORRIGIDA" ? "Como confirmou a origem?" : "Observação"}
          <Input id="detalhe-comercial" className="mt-1" name="detalhe" maxLength={250} required={["PROXIMA_ACAO", "ORIGEM_CORRIGIDA"].includes(tipo)} />
        </label>
        <label key={historico} className="flex items-start gap-2"><input id="confirmar-comercial" type="checkbox" required className="mt-1" name="confirmar" value="sim" />
          {tipo === "PROPOSTA_ENVIADA" && historico ? "Li a conversa e confirmei o envio anterior deste orçamento. Apenas conciliar, sem reiniciar lembretes." :
            tipo === "PROPOSTA_ENVIADA" ? "Confirmei o envio desta versão agora. O registro inicia o acompanhamento da proposta." :
            tipo === "PERDIDO" ? "Confirmo a perda do lead e dos seus orçamentos abertos." :
              "Conferi os dados e confirmo este registro."}
        </label>
      </div>
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      <Button disabled={salvando} type="submit">{salvando ? "Salvando…" : "Salvar registro"}</Button>
    </form>
  )
}
