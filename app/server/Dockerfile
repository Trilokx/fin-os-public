# Achterkant van de Fin OS-app. Bouwen vanuit de repository-root:
#   DOCKER_BUILDKIT=0 docker compose -f actual/docker-compose.yml build app_server
# (de klassieke builder werkt ook waar buildx ontbreekt.)
#
# Three stages: build (installs everything, tests and bundles the server),
# runtime-deps (installs production dependencies with the build toolchain) and
# runtime (contains only what actually runs).
ARG NODE=docker.io/library/node@sha256:43ac6c60b8f89723f746e8a92ce91abd5017e627ce1ddfe4238355d3a30b772c

FROM ${NODE} AS bouwen
WORKDIR /repo/app
# better-sqlite3 rebuilds with node-gyp when no prebuilt binary can be
# downloaded; keep the compiler toolchain out of the runtime image.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
# Eerst alleen de pakketbestanden: zolang die niet veranderen blijft de dure
# installatiestap uit de cache.
COPY app/package.json app/package-lock.json ./
COPY app/shared/package.json shared/
COPY app/server/package.json server/
COPY app/frontend/package.json frontend/
RUN npm ci --workspace @finos/server --workspace @finos/shared --include-workspace-root
COPY app/tsconfig.base.json ./
COPY app/shared shared
COPY app/server server
RUN npm run typecheck --workspace @finos/shared --workspace @finos/server \
 && npm run test --workspace @finos/server \
 && npm run build --workspace @finos/server

FROM ${NODE} AS runtime-deps
WORKDIR /repo/app
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY app/package.json app/package-lock.json ./
COPY app/shared/package.json shared/
COPY app/server/package.json server/
COPY app/frontend/package.json frontend/
RUN npm ci --omit=dev --workspace @finos/server && npm cache clean --force

FROM ${NODE}
WORKDIR /app
COPY app/package.json app/package-lock.json ./
COPY app/shared/package.json shared/
COPY app/server/package.json server/
COPY app/frontend/package.json frontend/
COPY --from=runtime-deps /repo/app/node_modules node_modules
COPY --from=bouwen /repo/app/server/dist server/dist
RUN mkdir -p /cache /data && chown node:node /cache /data

USER node
WORKDIR /app/server
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=10s --start-period=90s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/gezond').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/server.mjs"]
