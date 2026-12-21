# shared-ui production image (DEVELOPER.md, Production Images): the header's loaders and release bundle on a stock
# Caddy static server. The signed manifest is mounted at /manifest by the chart, not built in.
# The edge (apps/portal-web/caddy) fronts it at /shared-ui/ with the WAF and security headers. A header release rebuilds
# only this image. Build from the repository root:
#   podman build -f packages/shared-ui/Dockerfile -t shared-ui .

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
RUN pnpm install --offline --frozen-lockfile --store-dir /pnpm/store --filter "@repo/shared-ui..."
RUN pnpm --filter "@repo/shared-ui..." run build

# Build Caddy with xcaddy so its Go dependencies can be moved to fixed versions before Caddy releases them (Trivy
# release scan, docs/devsecops.md). XCADDY_SETCAP=0: OpenShift drops every capability, and exec of a binary that
# requests one (the builder's default cap_net_bind_service) then fails.
# The three OpenTelemetry --with modules are already Caddy's; naming them makes `go get` move the whole otel family
# (exporters, sdk, sdk/log, ...) to one release together, which per-module --replace pins would let skew.
FROM docker.io/library/caddy:2.11.9-builder-alpine AS caddy
RUN XCADDY_SETCAP=0 xcaddy build \
  --with go.opentelemetry.io/contrib/exporters/autoexport@v0.73.0 \
  --with go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp@v0.73.0 \
  --with go.opentelemetry.io/contrib/propagators/autoprop@v0.73.0 \
  --with github.com/go-chi/chi/v5@v5.5.0 \
  --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.21.0 \
  --replace golang.org/x/net=golang.org/x/net@v0.65.0 \
  --replace golang.org/x/crypto=golang.org/x/crypto@v0.61.0 \
  && ! getcap /usr/bin/caddy | grep -q .

FROM docker.io/library/alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
# mailcap provides /etc/mime.types (Content-Type for types Go doesn't know). The base image's packages are
# upgraded first (the pinned digest lags Alpine's security fixes), then apk is removed.
RUN apk upgrade --no-cache && apk add --no-cache mailcap && apk --purge del apk-tools
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
# Group 0 and g=u so OpenShift's arbitrary UID (always in group 0) can write Caddy's state dirs.
RUN mkdir -p /config /data && chgrp -R 0 /config /data && chmod -R g=u /config /data
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY packages/shared-ui/Caddyfile /etc/caddy/Caddyfile
# dist/cdn holds v<major>/bundles/shared-ui-<hash>.js. COPY keeps the build's mtime, which Caddy's ETag needs
# (it omits the ETag for an mtime of 0 or 1, as reproducible-build tools set).
COPY --from=build /app/packages/shared-ui/dist/cdn /srv
# Committed loaders live outside /srv so only the active SHARED_UI_KEYSET is served via /v1/loader.js.
COPY packages/shared-ui/loaders /loaders
# What the signer reads from this image: bundle path, integrity and build sequence. Outside /srv, never served.
COPY --from=build /app/packages/shared-ui/dist/release.json /release/release.json
USER 1001
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
