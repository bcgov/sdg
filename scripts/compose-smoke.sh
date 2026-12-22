#!/usr/bin/env bash
# Smoke test for the compose dev stack (DEVELOPER.md, Local Stack).
# Validates both Caddyfiles, brings the stack up, then checks it end to end through https://sdg.localhost.
#
# Usage: scripts/compose-smoke.sh [--no-up] [--down]
#   --no-up  test an already running stack
#   --down   stop the stack afterwards
# ENGINE=docker uses Docker instead of Podman.
set -euo pipefail

ENGINE="${ENGINE:-podman}"
COMPOSE="${COMPOSE:-$ENGINE compose}"
PROJECT=portal
SITE=https://sdg.localhost
CONSOLE_SITE=https://console.sdg.localhost
GATEWAY_SITE=https://gateway.sdg.localhost
WAIT_SECONDS="${WAIT_SECONDS:-420}"

UP=true
DOWN=false
for arg in "$@"; do
  case "$arg" in
    --no-up) UP=false ;;
    --down) DOWN=true ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; if $DOWN; then $COMPOSE down >/dev/null 2>&1 || true; fi' EXIT

PASSED=0
FAILED=0
pass() { PASSED=$((PASSED + 1)); printf '  \033[32m✔\033[0m %s\n' "$1"; }
fail() { FAILED=$((FAILED + 1)); printf '  \033[31m✘\033[0m %s\n' "$1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else fail "$name"; fi; }

container() {
  "$ENGINE" ps -aq \
    --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=$1" | head -n 1
}

# Caddy validates upstream addresses, so give the placeholders real values.
# A second argument "on" validates with browser telemetry enabled (collect_on snippet).
caddy_validate() {
  local telemetry=(-e TELEMETRY="${2:-off}")
  [ "${2:-off}" = on ] && telemetry+=(-e FARO_COLLECTOR_URL=http://alloy:12347 -e TELEMETRY_ENVIRONMENT=local)
  $COMPOSE run --rm --no-deps -T \
    -e PORTAL_API_URL=http://portal-api:3000 -e PORTAL_WEB_URL=http://portal-web:5173 -e LOG_LEVEL=INFO \
    "${telemetry[@]}" --entrypoint caddy caddy validate --adapter caddyfile --config "/etc/caddy/$1"
}

echo "Caddy config"
$COMPOSE build caddy >/dev/null
check "Caddyfile (production) validates" caddy_validate Caddyfile
check "Caddyfile.dev validates" caddy_validate Caddyfile.dev
check "Caddyfile (production) validates with telemetry on" caddy_validate Caddyfile on
check "Caddyfile.dev validates with telemetry on" caddy_validate Caddyfile.dev on

if $UP; then
  echo "Starting stack (first run installs dependencies, this takes a while)"
  $COMPOSE up -d --build >/dev/null
fi

deadline=$((SECONDS + WAIT_SECONDS))
# wait_for <site>: until it serves / (console-web starts only after portal-web is up, so it comes second).
wait_for() {
  echo "Waiting for $1"
  until curl -ksSf -o /dev/null "$1/"; do
    if ((SECONDS > deadline)); then
      fail "stack reachable at $1 within ${WAIT_SECONDS}s"
      $COMPOSE ps || true
      echo "Passed: $PASSED  Failed: $FAILED"
      exit 1
    fi
    sleep 5
  done
}
wait_for "$SITE"
wait_for "$CONSOLE_SITE"

CADDY="$(container caddy)"
API="$(container portal-api)"
CORE="$(container core-api)"
WEB="$(container portal-web)"
CONSOLE_WEB="$(container console-web)"
SHARED_UI="$(container shared-ui)"
MIGRATE="$(container migrate)"
MIGRATE_PORTAL="$(container migrate-portal)"
MIGRATE_CONSOLE="$(container migrate-console)"
CONSOLE_API="$(container console-api)"
GATEWAY_API="$(container gateway-api)"
POSTGIS="$(container postgis)"
OPENFGA="$(container openfga)"
OPENFGA_MIGRATE="$(container openfga-migrate)"
AUTHZ_SETUP="$(container authz-setup)"

# Verify TLS against Caddy's own local root, not with -k.
"$ENGINE" cp "$CADDY:/data/caddy/pki/authorities/local/root.crt" "$TMP/root.crt"
CURL=(curl -sS --cacert "$TMP/root.crt" --max-time 15)
status() { "${CURL[@]}" -o /dev/null -w '%{http_code}' "$@"; }

echo "TLS and SPA"
"${CURL[@]}" -D "$TMP/headers" -o "$TMP/index.html" "$SITE/"
check "GET / verifies against the Caddy local CA" test -s "$TMP/index.html"
check "GET / serves the SPA shell" grep -q '<div id="root">' "$TMP/index.html"
check "GET /deep/link falls through to the SPA" test "$(status "$SITE/deep/link")" = 200
check "Vite dev client is served" test "$(status "$SITE/@vite/client")" = 200
check "HMR websocket upgrades through Caddy" bash -c \
  "curl -sS --cacert '$TMP/root.crt' --http1.1 -i -N --max-time 3 \
    -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
    -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Sec-WebSocket-Protocol: vite-hmr' \
    '$SITE/' 2>/dev/null | head -n 1 | grep -q ' 101'"

echo "Security headers"
# header <name> [file]: the first value of a response header (default: GET /'s headers).
header() { grep -i "^$1:" "${2:-$TMP/headers}" | head -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ //'; }
check "Server header removed" bash -c "! grep -qi '^server:' '$TMP/headers'"
# ZAP 40025 (Proxy Disclosure) fingerprints the proxy chain from these headers (.zap/rules.tsv ignores what's left).
check "Via header removed (proxied response)" bash -c "! grep -qi '^via:' '$TMP/headers'"
check "X-Frame-Options SAMEORIGIN" test "$(header X-Frame-Options)" = SAMEORIGIN
check "X-Content-Type-Options nosniff" test "$(header X-Content-Type-Options)" = nosniff
check "Strict-Transport-Security set" test "$(header Strict-Transport-Security)" = max-age=31536000
check "Cross-Origin-Embedder-Policy credentialless" test "$(header Cross-Origin-Embedder-Policy)" = credentialless
check "CSP frame-ancestors 'self'" grep -qi "^content-security-policy:.*frame-ancestors 'self'" "$TMP/headers"
# ZAP 10055: base-uri doesn't fall back to default-src, so it must be set itself.
check "CSP base-uri 'self'" grep -qi "^content-security-policy:.*base-uri 'self'" "$TMP/headers"
check "Dev CSP allows Vite inline scripts only" \
  grep -qi "^content-security-policy:.*script-src 'self' https://\*\.gov\.bc\.ca 'unsafe-inline';" "$TMP/headers"
check "Dev CSP allows Vite's injected styles" \
  grep -qi "^content-security-policy:.*style-src [^;]*'unsafe-inline';" "$TMP/headers"

echo "shared-ui loader"
# The shared-ui service rebuilds the CDN bundle, signs it with the committed dev key and serves the dev loader on :5180;
# Caddyfile.dev mirrors the production edge's /shared-ui/ route and its cross-origin headers (KTD5, KTD6, KTD11).
DEV_LOADER_INTEGRITY="$(node -p "require('./packages/shared-ui/loaders.lock.json').dev.integrity")"
sri() { printf 'sha384-%s' "$(openssl dgst -sha384 -binary "$1" | openssl base64 -A)"; }
LOADER_JS="$SITE/shared-ui/v1/loader.js"
MANIFEST="$SITE/shared-ui/v1/manifest.json"
# The manifest is a 503 until the first build is signed.
until [ "$(status "$MANIFEST")" = 200 ] || ((SECONDS > deadline)); do sleep 5; done
check "GET /shared-ui/v1/loader.js is 200 through Caddy" \
  test "$("${CURL[@]}" -D "$TMP/loader.headers" -o "$TMP/loader.js" -w '%{http_code}' "$LOADER_JS")" = 200
check "the loader is served as JavaScript" grep -qi '^content-type: text/javascript' "$TMP/loader.headers"
check "the loader is the committed dev loader (loaders.lock.json)" test "$(sri "$TMP/loader.js")" = "$DEV_LOADER_INTEGRITY"
check "the loader revalidates (Cache-Control: no-cache)" test "$(header Cache-Control "$TMP/loader.headers")" = no-cache
check "the loader allows any origin (Access-Control-Allow-Origin *)" \
  test "$(header Access-Control-Allow-Origin "$TMP/loader.headers")" = '*'
check "the loader is cross-origin readable (Cross-Origin-Resource-Policy)" \
  test "$(header Cross-Origin-Resource-Policy "$TMP/loader.headers")" = cross-origin
check "GET /shared-ui/v1/manifest.json is 200 through Caddy" \
  test "$("${CURL[@]}" -D "$TMP/manifest.headers" -o "$TMP/manifest.json" -w '%{http_code}' "$MANIFEST")" = 200
check "the manifest is a signed dev envelope" \
  node -e "const m = require('$TMP/manifest.json'); process.exit(m.keyId.startsWith('dev-') && m.payload && m.sig ? 0 : 1)"
check "the manifest revalidates (Cache-Control: no-cache)" test "$(header Cache-Control "$TMP/manifest.headers")" = no-cache
check "the manifest allows any origin (the loader fetches it with CORS)" \
  test "$(header Access-Control-Allow-Origin "$TMP/manifest.headers")" = '*'
BUNDLE_PATH="$(node -p "JSON.parse(Buffer.from(require('$TMP/manifest.json').payload, 'base64url')).bundle.path" 2>/dev/null || echo /shared-ui/v1/bundles/unreadable-manifest.js)"
check "the manifest's bundle is 200 through Caddy" test "$(status "$SITE$BUNDLE_PATH")" = 200
"${CURL[@]}" -D "$TMP/old-loader.headers" -o /dev/null "$SITE/shared-ui/header/v1/loader.js"
check "the pre-SDG-774 /shared-ui/header/v1/loader.js is gone (404)" \
  test "$(status "$SITE/shared-ui/header/v1/loader.js")" = 404
check "the old loader path stays same-origin (no Access-Control-Allow-Origin)" \
  test -z "$(header Access-Control-Allow-Origin "$TMP/old-loader.headers")"
"${CURL[@]}" -o "$TMP/loader-config.json" "$SITE/shared-ui/v1/loader.json"
check "the edge's loader.json integrity is the lock's dev entry" \
  node -e "const c = require('$TMP/loader-config.json'); \
    process.exit(c.src === '/shared-ui/v1/loader.js' && c.integrity === '$DEV_LOADER_INTEGRITY' ? 0 : 1)"
check "GET / keeps Cross-Origin-Resource-Policy same-origin" test "$(header Cross-Origin-Resource-Policy)" = same-origin
check "GET / sends no Access-Control-Allow-Origin" bash -c "! grep -qi '^access-control-allow-origin:' '$TMP/headers'"

echo "API proxy"
check "GET /api/auth/me without a session is 401 from portal-api" \
  test "$("${CURL[@]}" -o "$TMP/me.json" -w '%{http_code} %{content_type}' "$SITE/api/auth/me")" \
  = "401 application/json; charset=utf-8"
check "portal-api is ready (its database only) inside the network" "$ENGINE" exec "$API" node -e \
  "fetch('http://localhost:3000/healthz/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
check "GET /api/v1/portal/… without a session is 401 from portal-api" \
  test "$(status "$SITE/api/v1/portal/anything")" = 401
check "GET /api/v1/console/… is 404 on the portal host (AE2)" test "$(status "$SITE/api/v1/console/anything")" = 404
check "core-api is ready (its database) and reachable from portal-api" "$ENGINE" exec "$API" node -e \
  "fetch('http://core-api:3000/healthz/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
check "core-api answers 401 to a request without a token" "$ENGINE" exec "$CORE" node -e \
  "fetch('http://localhost:3000/api/v1/shared/me').then((r) => process.exit(r.status === 401 ? 0 : 1), () => process.exit(1))"

echo "OpenFGA"
# Only core-api calls OpenFGA (R3); from its container, which holds the key in OPENFGA_PRESHARED_KEY.
openfga_from_core() { "$ENGINE" exec "$CORE" node -e "$1"; }
check "OpenFGA answers GET /healthz with SERVING" openfga_from_core \
  "fetch('http://openfga:8080/healthz').then((r) => r.json()).then((b) => process.exit(b.status === 'SERVING' ? 0 : 1), () => process.exit(1))"
check "OpenFGA refuses a request without the preshared key (401)" openfga_from_core \
  "fetch('http://openfga:8080/stores').then((r) => process.exit(r.status === 401 ? 0 : 1), () => process.exit(1))"
check "OpenFGA accepts core-api's preshared key" openfga_from_core \
  "fetch('http://openfga:8080/stores', { headers: { authorization: 'Bearer ' + process.env.OPENFGA_PRESHARED_KEY } }) \
    .then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
check "OpenFGA publishes no host port" test -z "$("$ENGINE" port "$OPENFGA" 2>/dev/null)"
check "OpenFGA is not reachable from the host on its default port" \
  bash -c "! curl -sS --max-time 3 http://localhost:8080/healthz 2>/dev/null | grep -q SERVING"

echo "Console host"
# console-api needs the console Keycloak client (apps/console-api/.env), which a developer may not have; the rest of the
# stack must work without it.
check "the console host is routed by Caddy (/telemetry.json from the edge)" \
  test "$("${CURL[@]}" "$CONSOLE_SITE/telemetry.json")" = '{"enabled":false}'
"${CURL[@]}" -o "$TMP/console-index.html" "$CONSOLE_SITE/" || true
check "GET / on the console host serves console-web's SPA shell" grep -q '<title>SDG Console</title>' "$TMP/console-index.html"
check "GET /service-clients on the console host falls through to console-web" \
  test "$(status "$CONSOLE_SITE/service-clients")" = 200
if [ -n "$CONSOLE_API" ] && [ "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$CONSOLE_API")" = healthy ]; then
  check "GET /api/auth/me without a session is 401 from console-api" test "$(status "$CONSOLE_SITE/api/auth/me")" = 401
  check "GET /api/v1/portal/… is 404 on the console host (R4)" test "$(status "$CONSOLE_SITE/api/v1/portal/anything")" = 404
  check "console-api publishes no host port" test -z "$("$ENGINE" port "$CONSOLE_API" 2>/dev/null)"
else
  echo "  - console-api is not healthy (no apps/console-api/.env?): skipping its API checks"
fi

echo "Gateway host"
# gateway-api needs no .env, but starts after the console build; wait for it rather than for a web app.
until [ "$(status "$GATEWAY_SITE/api/v1/gateway/me")" = 401 ] || ((SECONDS > deadline)); do sleep 5; done
check "GET / on the gateway host is 404 (gateway-api serves /api only)" test "$(status "$GATEWAY_SITE/")" = 404
check "GET / on the gateway host answers like gateway-api's own 404" \
  test "$("${CURL[@]}" "$GATEWAY_SITE/")" = '{"message":"Cannot GET /","error":"Not Found","statusCode":404}'
check "GET /metrics on the gateway host stays at the edge (gateway-api's metrics are not public)" \
  test "$("${CURL[@]}" "$GATEWAY_SITE/metrics")" = '{"message":"Cannot GET /metrics","error":"Not Found","statusCode":404}'
check "GET /api/v1/gateway/me without a token is 401 from gateway-api" \
  test "$(status "$GATEWAY_SITE/api/v1/gateway/me")" = 401
check "GET /api/v1/gateway/me with an invalid token is core-api's 401 (gateway-api reaches core-api)" \
  test "$(status -H 'Authorization: Bearer smoke' "$GATEWAY_SITE/api/v1/gateway/me")" = 401
check "POST /api/v1/gateway/me is 405 from gateway-api (R19)" \
  test "$(status -X POST -H 'Authorization: Bearer smoke' "$GATEWAY_SITE/api/v1/gateway/me")" = 405
check "GET /api/v1/portal/… is 404 on the gateway host (R4)" \
  test "$(status -H 'Authorization: Bearer smoke' "$GATEWAY_SITE/api/v1/portal/anything")" = 404
check "gateway-api publishes no host port" test -z "$("$ENGINE" port "$GATEWAY_API" 2>/dev/null)"

echo "Telemetry (off without compose.observability.yaml)"
check "GET /telemetry.json reports telemetry off" test "$("${CURL[@]}" "$SITE/telemetry.json")" = '{"enabled":false}'
check "POST /collect is a no-op 204" test "$(status -X POST -d '{}' "$SITE/collect")" = 204
check "Caddy metrics served on :3003" "$ENGINE" exec "$API" node -e \
  "fetch('http://caddy:3003/metrics').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
check "Caddy admin API not reachable from other containers" "$ENGINE" exec "$API" node -e \
  "fetch('http://caddy:2019/config/').then(() => process.exit(1), () => process.exit(0))"

echo "WAF"
check "/.env is blocked (rule 1004)" test "$(status "$SITE/.env")" = 403
check "TRACE is 405 (rule 1009)" test "$(status -X TRACE "$SITE/")" = 405
check "The WAF's own 405 names no server (ZAP 40025)" \
  bash -c "! ${CURL[*]} -X OPTIONS -H 'Max-Forwards: 0' -D - -o /dev/null '$SITE/' | grep -qiE '^(server|via):'"
# Rules using `block` follow Coraza's default action (pass): they log a warning but let the request through.
MARK="smoke$RANDOM$RANDOM"
detected() { "$ENGINE" logs --since 2m "$CADDY" 2>&1 | grep "$MARK" | grep -q "Coraza: Warning. $1"; }
check "XSS in a query string is passed through (detect-only)" \
  test "$(status "$SITE/?q=%3Cscript%3Ealert(%27$MARK%27)%3C%2Fscript%3E")" = 200
check "XSS in a query string is logged (rule 1002)" detected "XSS Attack Detected"
sqli_logged() {
  status "$SITE/api/auth/me?id=$MARK%20union%20select%20password" >/dev/null
  detected "SQL Injection Pattern Detected"
}
check "SQL injection in a query string is logged (rule 1005)" sqli_logged
check "Scanner User-Agent is blocked (rule 1003)" test "$(status -A 'sqlmap/1.8' "$SITE/")" = 403

echo "Isolation"
check "portal-api publishes no host port" test -z "$("$ENGINE" port "$API" 2>/dev/null)"
check "portal-web publishes no host port" test -z "$("$ENGINE" port "$WEB" 2>/dev/null)"
check "console-web publishes no host port" test -z "$("$ENGINE" port "$CONSOLE_WEB" 2>/dev/null)"
check "shared-ui publishes no host port" test -z "$("$ENGINE" port "$SHARED_UI" 2>/dev/null)"

echo "Migrations"
# Each init service touches /tmp/ready only after its migrations succeed; its app waits for that (service_healthy).
ready_before() { test "$("$ENGINE" exec "$1" stat -c %Y /tmp/ready)" -le "$("$ENGINE" inspect -f '{{.State.StartedAt.Unix}}' "$2")"; }
check "migrate completed (healthy)" test "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$MIGRATE")" = healthy
check "core migrations completed before core-api started" ready_before "$MIGRATE" "$CORE"
check "migrate-portal completed (healthy)" test "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$MIGRATE_PORTAL")" = healthy
check "sessions migrations completed before portal-api started" ready_before "$MIGRATE_PORTAL" "$API"
check "migrate-console completed (healthy)" test "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$MIGRATE_CONSOLE")" = healthy
check "openfga-migrate exited successfully" \
  test "$("$ENGINE" inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$OPENFGA_MIGRATE")" = "exited 0"
check "authz-setup completed (healthy)" test "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$AUTHZ_SETUP")" = healthy
check "OpenFGA store and model were set up before core-api started" ready_before "$AUTHZ_SETUP" "$CORE"
# Runs SQL as login $1 over the container's local socket (trusted by the image's pg_hba).
psql_as() { "$ENGINE" exec "$POSTGIS" sh -c "psql -v ON_ERROR_STOP=1 -U $1 -d \"\$POSTGRES_DB\" -tAc \"$2\""; }
expected="$(grep -c '"tag"' packages/database/migrations/meta/_journal.json)"
applied="$(psql_as core 'select count(*) from core.__drizzle_migrations' 2>/dev/null || echo 0)"
check "all $expected core journal migrations applied (found $applied)" test "$applied" = "$expected"
expected="$(grep -c '"tag"' packages/bff-core/migrations/meta/_journal.json)"
applied="$(psql_as portal 'select count(*) from portal.__drizzle_migrations' 2>/dev/null || echo 0)"
check "all $expected sessions journal migrations applied in portal (found $applied)" test "$applied" = "$expected"
check "the portal login scheduled its session prune job" test "$(psql_as portal \
  "select count(*) from cron.job where jobname = 'portal-prune-expired-sessions'")" = 1
applied="$(psql_as console 'select count(*) from console.__drizzle_migrations' 2>/dev/null || echo 0)"
check "all $expected sessions journal migrations applied in console (found $applied)" test "$applied" = "$expected"
check "the console login scheduled its session prune job" test "$(psql_as console \
  "select count(*) from cron.job where jobname = 'console-prune-expired-sessions'")" = 1

echo "Database logins"
check "core reads its own schema" psql_as core 'select count(*) from core.principals'
check "portal reads its own sessions" psql_as portal 'select count(*) from portal.sessions'
check "console reads its own sessions" psql_as console 'select count(*) from console.sessions'
denied() { ! psql_as "$@"; }
check "portal cannot read the core schema" denied portal 'select count(*) from core.principals'
check "core cannot read portal's sessions" denied core 'select count(*) from portal.sessions'
check "console cannot read the core schema" denied console 'select count(*) from core.identities'
check "console cannot read portal's sessions" denied console 'select count(*) from portal.sessions'
check "portal cannot read console's sessions" denied portal 'select count(*) from console.sessions'
check "no login is a superuser" test "$(psql_as core \
  "select count(*) from pg_roles where rolname in ('core', 'portal', 'console', 'openfga') and not rolsuper")" = 4
check "openfga cannot read the core schema" denied openfga 'select count(*) from core.principals'
check "openfga owns the openfga database" test "$(psql_as core \
  "select datdba::regrole::text from pg_database where datname = 'openfga'")" = openfga

echo
echo "Passed: $PASSED  Failed: $FAILED"
((FAILED == 0))
