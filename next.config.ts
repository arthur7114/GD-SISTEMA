// next.config.ts
import type { NextConfig } from "next"

process.env.TZ = process.env.TZ || "America/Sao_Paulo"

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },

  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }]
  },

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
