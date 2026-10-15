"use client"

import { useState } from "react"
import { Loader2, Paperclip } from "lucide-react"
import { toast } from "sonner"

type Anexo = { nome: string; key: string; tamanho?: number; enviado_em?: string; observacao?: string | null }

function parse(raw: string | null | undefined): Anexo[] {
    if (!raw?.trim()) return []
    try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((a) => a && typeof a.nome === "string") : []
    } catch {
        return [{ nome: raw.slice(0, 200), key: "" }]
    }
}

function formatSize(bytes?: number) {
    if (!bytes) return ""
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Anexos de uma conta (comprovantes enviados pelo conector de IA ou pelo sistema). */
export function ContaAnexos({ anexos }: { anexos?: string | null }) {
    const lista = parse(anexos)
    const [abrindo, setAbrindo] = useState<string | null>(null)

    if (lista.length === 0) return null

    async function abrir(key: string) {
        setAbrindo(key)
        try {
            const res = await fetch(`/api/s3/presign?key=${encodeURIComponent(key)}`)
            const body = await res.json().catch(() => null)
            if (!res.ok || !body?.url) throw new Error(body?.error || "Não foi possível abrir o anexo")
            window.open(body.url, "_blank", "noopener,noreferrer")
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Não foi possível abrir o anexo")
        } finally {
            setAbrindo(null)
        }
    }

    return (
        <ul className="space-y-1.5">
            {lista.map((anexo, index) => (
                <li
                    key={`${anexo.key}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#e7e0d4] bg-white px-3 py-2 text-sm"
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <Paperclip className="size-4 shrink-0 text-[#8a7f70]" />
                        <div className="min-w-0">
                            <p className="truncate font-medium text-[#2c201b]">{anexo.nome}</p>
                            {anexo.observacao || anexo.tamanho ? (
                                <p className="truncate text-xs text-[#8a7f70]">
                                    {[anexo.observacao, formatSize(anexo.tamanho)].filter(Boolean).join(" · ")}
                                </p>
                            ) : null}
                        </div>
                    </div>
                    {anexo.key ? (
                        <button
                            type="button"
                            onClick={() => abrir(anexo.key)}
                            disabled={abrindo === anexo.key}
                            className="shrink-0 text-xs font-medium text-[#393316] underline-offset-2 hover:underline disabled:opacity-60"
                        >
                            {abrindo === anexo.key ? <Loader2 className="size-3.5 animate-spin" /> : "Abrir"}
                        </button>
                    ) : null}
                </li>
            ))}
        </ul>
    )
}
