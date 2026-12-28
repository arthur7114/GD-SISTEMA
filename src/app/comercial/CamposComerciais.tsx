"use client"

import { useState, useEffect } from "react"
import { opcoesComerciais } from "./opcoes"
import { origens } from "./model"

export type Identificacao = { vendedorId?: number; origemComercial?: string }
export function CamposComerciais({
  sufixo = "",
  oportunidade,
  cliente,
  orcamento,
  valor,
  alterar,
}: {
  sufixo?: string
  oportunidade?: number
  cliente?: number
  orcamento?: number
  valor: Identificacao
  alterar: (v: Identificacao) => void
}) {
  const [opcoes, set] = useState<Awaited<ReturnType<typeof opcoesComerciais>>>()
  const [falhou, erro] = useState(false)
  const [tentativa, repetir] = useState(0)
  useEffect(() => {
    let ativo = true
    set(undefined)
    erro(false)
    alterar({})
    opcoesComerciais(cliente, orcamento, oportunidade)
      .then((d) => {
        if (ativo) {
          set(d)
          alterar({ vendedorId: d.vendedorId, origemComercial: d.origem })
        }
      })
      .catch(() => {
        if (ativo) erro(true)
      })
    return () => {
      ativo = false
    }
  }, [cliente, orcamento, oportunidade, alterar, tentativa])
  if (falhou)
    return (
      <p role="alert">
        Não foi possível carregar os dados comerciais.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => repetir((v) => v + 1)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") e.stopPropagation()
          }}
        >
          Tentar novamente
        </button>
      </p>
    )
  if (!opcoes) return <p role="status">Consultando atendimento…</p>
  const estilo = "mt-1 block min-h-11 w-full rounded-md border bg-background px-3 text-sm"
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <input type="hidden" name="origem" value={valor.origemComercial ?? ""} />
      <label htmlFor={"vendedorId" + sufixo}>
        Vendedor responsável
        <select
          className={estilo}
          required
          id={"vendedorId" + sufixo}
          name="vendedorId"
          value={valor.vendedorId ?? ""}
          onChange={(e) => alterar({ ...valor, vendedorId: Number(e.target.value) || undefined })}
        >
          <option value="">Selecione o vendedor</option>
          {opcoes.vendedores.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label htmlFor={"origemComercial" + sufixo}>
        Como o cliente chegou à GD?
        <select
          className={estilo}
          required
          id={"origemComercial" + sufixo}
          disabled={!!opcoes.origem}
          value={valor.origemComercial ?? ""}
          onChange={(e) => alterar({ ...valor, origemComercial: e.target.value })}
        >
          <option value="">Selecione a origem</option>
          {Object.entries(origens)
            .filter(([k]) => k !== "NAO_INFORMADA")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </label>
      {opcoes.origem && (
        <p className="text-xs text-muted-foreground">
          Origem registrada no atendimento. Para revisá-la, consulte o Comercial.
        </p>
      )}
    </div>
  )
}
