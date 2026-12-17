# Edge: Caddy with the Coraza WAF in front of portal-web and portal-api. Runs Caddyfile (production) by default;
# compose.yaml mounts and runs Caddyfile.dev.
FROM docker.io/library/caddy:2.11.9-builder-alpine AS builder
# The builder image sets XCADDY_SETCAP=1, which grants the binary cap_net_bind_service. OpenShift drops every
# capability, and exec of a binary that requests one then fails; the production ports (3000, 3003) need none.
# Caddy's Go dependencies are moved past its own versions for fixed CVEs (docs/devsecops.md).
# The three OpenTelemetry --with modules are already Caddy's; naming them makes `go get` move the whole otel family
# (exporters, sdk, sdk/log, ...) to one release together, which per-module --replace pins would let skew.
RUN XCADDY_SETCAP=0 xcaddy build --with github.com/corazawaf/coraza-caddy/v2@v2.6.2 \
  --with go.opentelemetry.io/contrib/exporters/autoexport@v0.73.0 \
  --with go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp@v0.73.0 \
  --with go.opentelemetry.io/contrib/propagators/autoprop@v0.73.0 \
  --with github.com/go-chi/chi/v5@v5.5.0 \
  --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.21.0 \
  --replace golang.org/x/net=golang.org/x/net@v0.65.0 \
  --replace golang.org/x/crypto=golang.org/x/crypto@v0.61.0 \
  && ! getcap /usr/bin/caddy | grep -q .

# Plain Alpine rather than the caddy image, whose own binary would ship alongside the Coraza build.
FROM docker.io/library/alpine:3.25@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc
# mailcap provides /etc/mime.types (Content-Type for types Go doesn't know). The base image's packages are
# upgraded first (the pinned digest lags Alpine's security fixes), then apk is removed.
RUN apk upgrade --no-cache && apk add --no-cache mailcap && apk --purge del apk-tools
ENV XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
# Group 0 and g=u so OpenShift's arbitrary UID (always in group 0) can write Caddy's state (/config autosave,
# /data storage) and the Coraza temp/data dirs.
RUN mkdir -p /config /data /tmp/coraza && chgrp -R 0 /config /data /tmp/coraza \
  && chmod -R g=u /config /data /tmp/coraza
COPY coraza.conf common.caddy Caddyfile /etc/caddy/
# The placeholder page MAINTENANCE_MODE=on serves (common.caddy maintenance_on).
COPY maintenance/ /etc/caddy/maintenance/
# Non-root like the other images; OpenShift replaces the UID with an arbitrary one in group 0.
USER 1001
EXPOSE 3000 3003
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
