"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cadastrarOportunidade } from "./actions"
import { CamposComerciais, type Identificacao } from "./CamposComerciais"

export default function NovaOportunidade({ orcamento, cliente }: { orcamento: number; cliente: number }) {
  const router = useRouter()
  const [aberto, abrir]=useState(false)
  const [comercial,setComercial]=useState<Identificacao>({})
  const [erro, avisar] = useState("")
  const [salvando, marcar] = useState(false)
  return <details onToggle={e=>abrir(e.currentTarget.open)} className="sm:col-span-3">
    <summary className="cursor-pointer font-medium">Cadastrar oportunidade para #{orcamento}</summary>
    <form className="mt-3 grid max-w-lg gap-3 rounded-xl border p-4" onSubmit={async e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      marcar(true)
      try {
        const r = await cadastrarOportunidade(form)
        if (r.erro) avisar(r.erro)
        else if (r.leadId) {
          toast.success("Oportunidade vinculada.")
          router.push("/comercial?lead=" + r.leadId)
        }
      } catch {
        avisar("Confira a conexão e atualize a lista antes de repetir.")
      } finally { marcar(false) }
    }}>
      <input type="hidden" name="orcamento" value={orcamento} />
      <input type="hidden" name="cliente" value={cliente} />
      {aberto && <CamposComerciais sufixo={"-"+orcamento} valor={comercial} alterar={setComercial}/>}
      <label>Como confirmou a origem?
        <Input className="mt-1" id={"fonte-" + orcamento} name="detalhe" required maxLength={250} />
      </label>
      <label><input type="checkbox" id={"confirma-" + orcamento} name="confirmar" value="sim" required /> Revisei o cliente e não encontrei outro atendimento correspondente.</label>
      {erro && <p className="text-destructive" role="alert">{erro}</p>}
      <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Cadastrar e vincular"}</Button>
    </form>
  </details>
}
