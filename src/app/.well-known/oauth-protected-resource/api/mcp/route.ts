import { corsPreflight, oauthJson } from "@/lib/oauth/core"
import { protectedResourceMetadata } from "@/lib/oauth/metadata"

export const dynamic = "force-dynamic"

export function GET(req: Request) {
  return oauthJson(protectedResourceMetadata(req))
}

export function OPTIONS() {
  return corsPreflight()
}
