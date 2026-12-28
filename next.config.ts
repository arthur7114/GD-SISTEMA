// next.config.ts
import type { NextConfig } from "next"

process.env.TZ = process.env.TZ || "America/Sao_Paulo"

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // Ligado só no Dockerfile: leva para a imagem apenas o que o servidor usa.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,

  // async redirects() {
  //   return [
  //     { source: "/Orcamento", destination: "/orcamento", permanent: true },
  //     { source: "/Orcamento/:path*", destination: "/orcamento/:path*", permanent: true },

  //     { source: "/gerar-orcamento", destination: "/orcamento", permanent: true },
  //     { source: "/gerar-orcamento/:path*", destination: "/orcamento/:path*", permanent: true },
  //   ]
  // },
}

export default nextConfig
