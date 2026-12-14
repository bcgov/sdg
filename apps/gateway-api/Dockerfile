# gateway-api production image (DEVELOPER.md, Production Images). Build from the repository root:
#   podman build -f apps/gateway-api/Dockerfile -t gateway-api .
# Runs on Alpine Node as any UID: the app only reads /app. It holds no secrets.

FROM docker.io/library/node:26.14.0-slim AS base
ENV CI=true LEFTHOOK=0
# Same pnpm as the host: the version comes from devEngines in package.json.
COPY package.json /tmp/package.json
RUN npm install --global "pnpm@$(node -p "require('/tmp/package.json').devEngines.packageManager.version")" \
  && rm /tmp/package.json
WORKDIR /app

FROM base AS build
# Fetch from the lockfile alone, so this layer is reused until the lockfile changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch --store-dir /pnpm/store
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --offline --frozen-lockfile --store-dir /pnpm/store --filter "gateway-api..."
# pnpm builds the workspace package gateway-api imports (server-core) first.
RUN pnpm --filter "gateway-api..." run build
# Self-contained /out: dist, production node_modules, and the workspace packages' published files.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm deploy --filter gateway-api --prod --store-dir /pnpm/store /out

FROM docker.io/library/alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
# Alpine's nodejs links the system ICU/OpenSSL: about half the size of an image with the official Node binary.
# Upgrades the base image's packages first (the pinned digest lags Alpine's security fixes).
# apk is removed so the final image can't install anything; OpenShift replaces the UID with an arbitrary one.
RUN apk upgrade --no-cache && apk add --no-cache "nodejs~24" && apk --purge del apk-tools
USER 1001
# NODE_ENV defaults to development in the env schema, which loads pino-pretty (a devDependency) and Swagger.
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build /out .
EXPOSE 3000
# The preload is a no-op unless OTEL_EXPORTER_OTLP_ENDPOINT is set (src/instrumentation.ts).
CMD ["node", "--import=./dist/instrumentation.js", "dist/main.js"]
