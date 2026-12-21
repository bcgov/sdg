# database migrator image (DEVELOPER.md, Production Images): applies the core schema migrations as an initContainer.
# Build from the repository root:
#   podman build -f packages/database/Dockerfile -t database .
# Needs DATABASE_URL (the core login). Exits 0 once every committed migration is applied, 1 otherwise.

FROM docker.io/library/node:26.15.0-slim AS base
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
RUN pnpm install --offline --frozen-lockfile --store-dir /pnpm/store --filter "@repo/database..."
RUN pnpm --filter "@repo/database..." run build
# Self-contained /out: dist, migrations (the package's files) and production node_modules (pg, drizzle-orm).
RUN pnpm deploy --filter @repo/database --prod --store-dir /pnpm/store /out

FROM docker.io/library/alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
# Alpine's nodejs links the system ICU/OpenSSL: about half the size of an image with the official Node binary.
# Upgrades the base image's packages first (the pinned digest lags Alpine's security fixes).
# apk is removed so the final image can't install anything; OpenShift replaces the UID with an arbitrary one.
RUN apk upgrade --no-cache && apk add --no-cache "nodejs~26" && apk --purge del apk-tools
USER 1001
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
CMD ["node", "dist/migrate.js"]
