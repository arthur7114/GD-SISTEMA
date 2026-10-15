import { getServerSession } from "next-auth"
import Link from "next/link"
import { redirect } from "next/navigation"
import { KeyRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { authOptions } from "@/lib/auth"
import { validateAuthorizeRequest } from "@/lib/oauth/authorize"

import { decideAuthorization } from "./actions"

export const dynamic = "force-dynamic"

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const FORWARDED = ["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource", "response_type"]

export default async function AuthorizePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams
  const params = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])
  ) as Record<string, string | undefined>

  const session = await getServerSession(authOptions)
  if (!session?.user) {
    const query = new URLSearchParams(
      Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string")
    )
    redirect(`/login?${new URLSearchParams({ callbackUrl: `/oauth/authorize?${query}` })}`)
  }

  const checked = await validateAuthorizeRequest(params)
  if (!checked.ok && checked.redirectUri) {
    const url = new URL(checked.redirectUri)
    url.searchParams.set("error", "invalid_request")
    url.searchParams.set("error_description", checked.message)
    if (params.state) url.searchParams.set("state", params.state)
    redirect(url.toString())
  }

  const appName = checked.ok ? checked.clientName || "Um aplicativo" : null

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F4EE] px-4">
      <Card className="w-full max-w-md border border-[#2C201B]/10 bg-[#FFFCF7] shadow-sm">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2C201B]/8 bg-[#FAF3E0]">
            <KeyRound className="size-6 text-[#393316]" />
          </div>
          {checked.ok ? (
            <div className="space-y-2">
              <CardTitle className="text-2xl font-semibold text-[#2C201B]">Conectar ao Grandesign</CardTitle>
              <p className="text-sm text-[#2C201B]/64">
                <strong className="text-[#2C201B]">{appName}</strong> quer acessar o sistema como{" "}
                <strong className="text-[#2C201B]">{session.user.name ?? session.user.email}</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <CardTitle className="text-2xl font-semibold text-[#2C201B]">Pedido de acesso inválido</CardTitle>
              <p className="text-sm text-[#2C201B]/64">{checked.message}</p>
            </div>
          )}
        </CardHeader>
        {checked.ok ? (
          <CardContent className="space-y-5">
            <ul className="space-y-2 text-sm text-[#2C201B]/80">
              <li>• Consultar e lançar contas a pagar e a receber, dar baixa e anexar comprovantes.</li>
              <li>• Conferir extratos contra os lançamentos.</li>
              <li>• Consultar, criar e alterar pedidos de compra.</li>
            </ul>
            <p className="text-xs text-[#2C201B]/56">
              Vale só para os módulos que você já acessa. Tudo fica registrado no seu nome, e toda gravação pede
              confirmação antes. Dá para revogar quando quiser em{" "}
              <Link href="/conexoes" className="underline underline-offset-2">
                Conexões com o Claude
              </Link>
              .
            </p>
            <form action={decideAuthorization} className="flex gap-3">
              {FORWARDED.map((key) => (
                <input key={key} type="hidden" name={key} value={params[key] ?? ""} />
              ))}
              <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">
                Negar
              </Button>
              <Button type="submit" name="decision" value="allow" className="flex-1">
                Permitir
              </Button>
            </form>
          </CardContent>
        ) : null}
      </Card>
    </main>
  )
}
