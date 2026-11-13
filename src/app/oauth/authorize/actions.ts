"use server"

import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"

import { authOptions } from "@/lib/auth"
import { AUTH_CODE_TTL_S, randomToken, sha256Hex } from "@/lib/oauth/core"
import { validateAuthorizeRequest } from "@/lib/oauth/authorize"
import { prisma } from "@/lib/prisma"

function withParams(uri: string, params: Record<string, string | undefined>) {
  const url = new URL(uri)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
  }
  return url.toString()
}

export async function decideAuthorization(formData: FormData) {
  const params = Object.fromEntries(
    ["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource", "response_type"].map(
      (key) => [key, String(formData.get(key) ?? "")]
    )
  )

  const checked = await validateAuthorizeRequest(params)
  if (!checked.ok) throw new Error(checked.message)

  const session = await getServerSession(authOptions)
  const userId = Number((session?.user as { id?: unknown } | undefined)?.id)
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("Sessão expirada. Entre de novo.")

  if (formData.get("decision") !== "allow") {
    redirect(withParams(checked.redirectUri, { error: "access_denied", state: params.state }))
  }

  const code = randomToken()
  await prisma.oAuthCode.create({
    data: {
      code_hash: sha256Hex(code),
      client_id: checked.clientId,
      user_id: userId,
      redirect_uri: checked.redirectUri,
      code_challenge: checked.codeChallenge,
      scope: checked.scope,
      resource: checked.resource,
      expires_at: new Date(Date.now() + AUTH_CODE_TTL_S * 1000),
    },
  })

  redirect(withParams(checked.redirectUri, { code, state: params.state }))
}
