# console-api production image (DEVELOPER.md, Production Images). Build from the repository root:
#   podman build -f apps/console-api/Dockerfile -t console-api .
# Runs on Alpine Node as any UID: the app only reads /app. Secrets come from the environment at runtime.

FROM docker.io/library/node:26.15.1-slim AS base
ENV CI=true LEFTHOOK=0
# Same pnpm as the host: the version comes from devEngines in package.json.
COPY package.json /tmp/package.json
RUN npm install --global "pnpm@$(node -p "require('/tmp/package.json').devEngines.packageManager.version")" \
  && rm /tmp/package.json
WORKDIR /app

FROM base AS build
# Fetch from the lockfile alone, so this layer is reused until the lockfile changes.
# The store stays in this layer, not a cache mount: a layer restored from CI's registry
# cache must bring its store with it, or the offline install below has nothing to read.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --store-dir /pnpm/store
COPY . .
RUN pnpm install --offline --frozen-lockfile --store-dir /pnpm/store --filter "console-api..."
# pnpm builds the workspace packages console-api imports (server-core, bff-core and theirs) first, in topological order.
RUN pnpm --filter "console-api..." run build
# Self-contained /out: dist, production node_modules, and the workspace packages' published files.
RUN pnpm deploy --filter console-api --prod --store-dir /pnpm/store /out

FROM docker.io/library/alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
# Alpine's nodejs links the system ICU/OpenSSL: about half the size of an image with the official Node binary.
# Upgrades the base image's packages first (the pinned digest lags Alpine's security fixes).
# apk is removed so the final image can't install anything; OpenShift replaces the UID with an arbitrary one.
RUN apk upgrade --no-cache && apk add --no-cache "nodejs~26" && apk --purge del apk-tools
USER 1001
# NODE_ENV defaults to development in the env schema, which loads pino-pretty (a devDependency) and Swagger.
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build /out .
EXPOSE 3000
# The preload is a no-op unless OTEL_EXPORTER_OTLP_ENDPOINT is set (src/instrumentation.ts).
# The same image migrates the sessions as an initContainer: node dist/migrate.js (charts/console-api).
CMD ["node", "--import=./dist/instrumentation.js", "dist/main.js"]
