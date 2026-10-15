import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"
import { Plug } from "lucide-react"

import { ConfigurationPageIntro } from "@/components/configuracoes/ConfigurationChrome"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import CopyLinkButton from "@/components/ui/CopyLinkButton"
import { operationalListShellClass } from "@/components/ui/operational-list-styles"
import { PageLayout } from "@/components/ui/pageLayout"
import { authOptions } from "@/lib/auth"
import { listMcpConnections } from "@/lib/oauth/connections"
import { mcpResourceUrl } from "@/lib/oauth/core"
import { cn } from "@/lib/utils"

import { RevokeConnectionButton } from "./_components/RevokeConnectionButton"

export const dynamic = "force-dynamic"

const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
})

export default async function ConexoesPage() {
  const session = await getServerSession(authOptions)
  const userId = Number(session?.user?.id)
  if (!Number.isSafeInteger(userId) || userId <= 0) redirect("/login?callbackUrl=/conexoes")

  const roles = session?.user?.roles ?? []
  const isAdmin = roles.includes("ADMIN") || roles.includes("DEV")
  const conexoes = await listMcpConnections(isAdmin ? {} : { userId })
  const urlConector = mcpResourceUrl()

  return (
    <PageLayout title="Conexões de IA">
      <div className="space-y-6">
        <ConfigurationPageIntro
          eyebrow="Conector MCP"
          title="Conexões de IA"
          description={
            isAdmin
              ? "Assistentes de IA autorizados a operar o sistema em nome de cada usuário. Revogar corta o acesso na hora."
              : "Assistentes de IA que você autorizou a operar o sistema em seu nome. Revogar corta o acesso na hora."
          }
        />

        <Card className={cn(operationalListShellClass, "overflow-hidden")}>
          <CardHeader className="border-b border-[#2C201B]/5 bg-[#FAFAFA] px-6 py-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-[#2C201B]">
              <Plug className="size-4" />
              {isAdmin ? "Conexões ativas" : "Suas conexões"}
              <span className="text-sm font-normal text-[#2C201B]/50">({conexoes.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {conexoes.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-[#2C201B]/55">
                {isAdmin ? "Nenhuma conexão ativa no momento." : "Você não tem nenhuma conexão ativa."}
              </p>
            ) : (
              <ul className="divide-y divide-[#2C201B]/5">
                {conexoes.map((c) => (
                  <li
                    key={`${c.userId}:${c.clientId}`}
                    className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-semibold text-[#2C201B]">
                        {c.clientName}
                        {isAdmin ? <span className="font-normal text-[#2C201B]/60"> · {c.userName}</span> : null}
                      </p>
                      <p className="text-xs text-[#2C201B]/55">
                        {c.autorizadaEm ? `Autorizada em ${dataHora.format(c.autorizadaEm)} · ` : ""}
                        Último uso {dataHora.format(c.ultimoUso)} · Expira em {dataHora.format(c.expiraEm)} se não for usada
                      </p>
                    </div>
                    <RevokeConnectionButton
                      userId={c.userId}
                      clientId={c.clientId}
                      clientName={c.clientName}
                      userName={c.userName}
                      propria={c.userId === userId}
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className={cn(operationalListShellClass, "overflow-hidden")}>
          <CardHeader className="border-b border-[#2C201B]/5 bg-[#FAFAFA] px-6 py-4">
            <CardTitle className="text-base font-semibold text-[#2C201B]">Como conectar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-6 text-sm text-[#2C201B]/80">
            <p>
              No Claude, no ChatGPT ou em outro assistente com suporte a MCP, adicione um{" "}
              <strong>conector personalizado</strong> com o endereço abaixo. O assistente abre o login do sistema e
              pede a sua autorização.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-[#2C201B]/10 bg-white px-3 py-2 text-[#2C201B]">
                {urlConector}
              </code>
              <CopyLinkButton value={urlConector} label="Endereço" />
            </div>
            <p className="text-xs text-[#2C201B]/55">
              O conector só enxerga os módulos que você já acessa, e tudo o que ele grava fica registrado no seu nome.
            </p>
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  )
}
