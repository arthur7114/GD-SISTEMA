import { corsPreflight, oauthJson } from "@/lib/oauth/core"
import { authorizationServerMetadata } from "@/lib/oauth/metadata"

export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return oauthJson(authorizationServerMetadata(req))
}

export function OPTIONS() {
  return corsPreflight()
}
