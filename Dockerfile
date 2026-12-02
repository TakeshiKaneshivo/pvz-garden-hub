# Stage 1: Generate Simplified Chinese bitmap fonts and split game asset bundles
FROM python:3.12-slim AS assets-builder

WORKDIR /build

COPY tools/requirements.txt ./tools/requirements.txt
RUN pip install --no-cache-dir -r tools/requirements.txt

COPY tools/ ./tools/
COPY assets-i18n/ ./assets-i18n/
COPY assets-zh-overlay/ ./assets-zh-overlay/
COPY vendor/pvz-garden.zip vendor/pvz-garden.sha256 ./vendor/
COPY modern/pvz-goty.zip ./modern/pvz-goty.zip

RUN python3 tools/gen-zh-fonts.py && python3 tools/build-assets.py

# Stage 2: Build Vue 3 frontend and Express + TypeScript backend
FROM node:22-bookworm-slim AS node-builder

RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /build

COPY web/package*.json ./web/
RUN cd web && npm ci

COPY web/ ./web/
RUN cd web && npm run build

COPY server/package*.json ./server/
RUN cd server && npm ci

COPY server/ ./server/
RUN cd server && npm run build && npm prune --omit=dev

# Stage 3: Minimal production runtime
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

COPY --from=node-builder /build/server/package*.json ./server/
COPY --from=node-builder /build/server/node_modules ./server/node_modules
COPY --from=node-builder /build/server/dist ./server/dist
COPY --from=node-builder /build/web/dist ./web/dist
COPY --from=assets-builder /build/dist-assets ./dist-assets
COPY licenses/ ./licenses/
COPY assets-i18n/fonts/OFL.txt ./licenses/OFL.txt

RUN mkdir -p /data && chown -R node:node /app /data

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    STATIC_DIR=/app/web/dist \
    ASSETS_DIR=/app/dist-assets \
    DEFAULT_LANG=zh

VOLUME ["/data"]
USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]
