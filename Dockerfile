# syntax=docker/dockerfile:1

# A ordem importa: o que muda pouco vem antes, para o servidor reaproveitar entre deploys.
FROM node:20-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

# Só refaz quando muda pacote ou schema. Nenhum ARG aqui: valor novo invalidaria a camada.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY prisma ./prisma
RUN npx prisma generate

FROM deps AS builder
# Estes dois vão para dentro do JavaScript do navegador. As demais variáveis o serviço entrega ao rodar.
ARG NEXT_PUBLIC_ENDPOINT_GERAR_PDF
ARG NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO
ENV NEXT_PUBLIC_ENDPOINT_GERAR_PDF=$NEXT_PUBLIC_ENDPOINT_GERAR_PDF \
    NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO=$NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO \
    NEXT_OUTPUT=standalone
RUN test -n "$NEXT_PUBLIC_ENDPOINT_GERAR_PDF" && test -n "$NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO" \
  || { echo "Faltam NEXT_PUBLIC_ENDPOINT_GERAR_PDF ou NEXT_PUBLIC_ENDPOINT_LOGS_ORCAMENTO no build"; exit 1; }
COPY . .
RUN --mount=type=cache,id=gd-next,target=/app/.next/cache npm run build

FROM base AS runner
# TZ: o servidor standalone não executa o next.config.ts, que é quem define o fuso no `next start`.
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 TZ=America/Sao_Paulo
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
EXPOSE 3000
CMD ["node", "server.js"]
