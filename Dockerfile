# syntax=docker/dockerfile:1
#
# RoNa como contenedor (rama sin WebView).
#
# Sólo servidor: en esta rama no hay interfaz web que servir. La imagen expone
# la API y el proxy de medios para un cliente nativo o para otro servidor.
# No incluye proveedores: se montan en `/data/config/rona/providers/`.

ARG BUN_VERSION=1.4.5

# --- 1. Sólo las dependencias de producción ---------------------------------
FROM oven/bun:${BUN_VERSION} AS runtime-deps

WORKDIR /app

COPY package.json bun.lock ./
COPY packages ./packages
COPY patches ./patches
RUN bun install --frozen-lockfile --production

# --- 2. Runtime mínimo -------------------------------------------------------
FROM oven/bun:${BUN_VERSION}-slim AS runtime

WORKDIR /app

LABEL org.opencontainers.image.title="RoNa" \
      org.opencontainers.image.description="Servidor de RoNa para LAN/NAS" \
      org.opencontainers.image.source="https://github.com/zxuru/rona" \
      org.opencontainers.image.licenses="MIT"

ENV NODE_ENV=production \
    RONA_HOST=0.0.0.0 \
    RONA_PORT=8080 \
    RONA_NO_OPEN=1 \
    XDG_DATA_HOME=/data \
    XDG_CONFIG_HOME=/data/config \
    XDG_CACHE_HOME=/data/cache

COPY --from=runtime-deps /app/node_modules ./node_modules
COPY package.json ./
# Cada paquete se copia de la etapa de dependencias: Bun deja las dependencias
# de cada workspace en su propio `node_modules` y el contexto las excluye.
COPY --from=runtime-deps /app/packages/core ./packages/core
COPY --from=runtime-deps /app/packages/catalog-store ./packages/catalog-store
COPY --from=runtime-deps /app/packages/media-proxy ./packages/media-proxy
COPY --from=runtime-deps /app/packages/provider-sdk ./packages/provider-sdk
COPY --from=runtime-deps /app/packages/recsys ./packages/recsys
COPY --from=runtime-deps /app/packages/server ./packages/server
COPY --from=runtime-deps /app/packages/cli ./packages/cli

RUN mkdir -p /data && chown -R bun:bun /data

VOLUME ["/data"]
EXPOSE 8080
STOPSIGNAL SIGTERM
USER bun

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["bun", "-e", "const port = process.env.RONA_PORT ?? '8080'; const raw = process.env.RONA_HOST; const host = !raw || raw === '0.0.0.0' || raw === '::' ? '127.0.0.1' : raw.includes(':') ? `[${raw}]` : raw; fetch(`http://${host}:${port}/healthz`).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

ENTRYPOINT ["bun", "run", "packages/cli/src/index.ts"]
