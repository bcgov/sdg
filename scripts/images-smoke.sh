#!/usr/bin/env bash
# Smoke test for the production images (DEVELOPER.md, Production Images).
# Builds database, core-api, portal-api, console-api, gateway-api, portal-web, console-web, shared-ui, pg-tunnel,
# dr-agent and the edge, then runs them the way OpenShift's restricted SCC does (arbitrary UID in group 0, no
# capabilities, no privilege escalation) against the compose postgis.
#
# Usage: scripts/images-smoke.sh [--no-build]
#   --no-build  reuse images built by an earlier run
# ENGINE=docker uses Docker instead of Podman. COMPOSE_PROJECT_NAME (default portal, the dev stack's) runs against
# another project's postgis, e.g. COMPOSE_PROJECT_NAME=sdg-smoke POSTGRES_PORT=5433 beside a running dev stack.
set -euo pipefail

ENGINE="${ENGINE:-podman}"
COMPOSE="${COMPOSE:-$ENGINE compose}"
PROJECT="${COMPOSE_PROJECT_NAME:-portal}"
export COMPOSE_PROJECT_NAME="$PROJECT"
NETWORK="${PROJECT}_default"
PREFIX=sdg-images-smoke
SMOKE_DB=portal_images_smoke
WAIT_SECONDS="${WAIT_SECONDS:-120}"

BUILD=true
for arg in "$@"; do
  case "$arg" in
    --no-build) BUILD=false ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")/.."
TMP="$(mktemp -d)"
cleanup() {
  "$ENGINE" rm -f "$PREFIX-core" "$PREFIX-api" "$PREFIX-console" "$PREFIX-gateway" "$PREFIX-web" "$PREFIX-console-web" "$PREFIX-shared-ui" "$PREFIX-edge" "$PREFIX-edge-bare" "$PREFIX-edge-maintenance" "$PREFIX-edge-ranges" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

PASSED=0
FAILED=0
pass() { PASSED=$((PASSED + 1)); printf '  \033[32m✔\033[0m %s\n' "$1"; }
fail() { FAILED=$((FAILED + 1)); printf '  \033[31m✘\033[0m %s\n' "$1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then pass "$name"; else fail "$name"; fi; }

# OpenShift restricted-v2: a random UID in group 0, every capability dropped, no setuid/file-capability gains.
OCP=(--user 1000680000:0 --cap-drop ALL --security-opt no-new-privileges --network "$NETWORK")
image() { echo "localhost/$PREFIX/$1:latest"; }

if $BUILD; then
  echo "Building images"
  "$ENGINE" build -q -t "$(image database)" -f packages/database/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image core-api)" -f apps/core-api/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image portal-api)" -f apps/portal-api/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image console-api)" -f apps/console-api/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image gateway-api)" -f apps/gateway-api/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image portal-web)" -f apps/portal-web/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image console-web)" -f apps/console-web/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image shared-ui)" -f packages/shared-ui/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image edge)" apps/portal-web/caddy >/dev/null
  "$ENGINE" build -q -t "$(image pg-tunnel)" -f packages/database/pg-tunnel/Dockerfile . >/dev/null
  "$ENGINE" build -q -t "$(image dr-agent)" -f packages/database/dr-agent/Dockerfile . >/dev/null
fi

echo "Image contents"
node_in() { "$ENGINE" run --rm "$(image "$1")" node -e "$2"; }
for app in core-api portal-api console-api gateway-api; do
  check "$app ships dist and no sources" node_in "$app" \
    "const fs = require('fs'); process.exit(fs.existsSync('dist/main.js') && !fs.existsSync('src') ? 0 : 1)"
  check "$app ships no devDependencies (pino-pretty, typescript, @nestjs/cli)" node_in "$app" \
    "const fs = require('fs'); process.exit(['pino-pretty', 'typescript', '@nestjs/cli'].some((d) => fs.existsSync('node_modules/' + d)) ? 1 : 0)"
done
for app in portal-api console-api; do
  check "$app ships dist/migrate.js and bff-core's sessions migrations" node_in "$app" \
    "const fs = require('fs'); process.exit(fs.existsSync('dist/migrate.js') && fs.existsSync('node_modules/@repo/bff-core/migrations/meta/_journal.json') ? 0 : 1)"
done
check "database ships dist/migrate.js and the migrations" node_in database \
  "const fs = require('fs'); process.exit(fs.existsSync('dist/migrate.js') && fs.existsSync('migrations/meta/_journal.json') ? 0 : 1)"
check "no .env files in the Node images" bash -c "! for i in core-api portal-api console-api gateway-api database; do \
  $ENGINE run --rm \"localhost/$PREFIX/\$i:latest\" find / -xdev -name '.env*' -not -name '.env.example'; done | grep -q ."
check "no package manager in the final images" bash -c "for i in core-api portal-api console-api gateway-api database portal-web console-web shared-ui edge pg-tunnel dr-agent; do \
  ! $ENGINE run --rm \"localhost/$PREFIX/\$i:latest\" sh -c 'command -v apk || command -v npm || command -v pnpm' || exit 1; done"
echo "Waiting for compose postgis"
$COMPOSE up -d postgis >/dev/null
POSTGIS="$("$ENGINE" ps -q --filter "label=com.docker.compose.project=$PROJECT" --filter label=com.docker.compose.service=postgis)"
deadline=$((SECONDS + WAIT_SECONDS))
until [ "$("$ENGINE" inspect -f '{{.State.Health.Status}}' "$POSTGIS")" = healthy ]; do
  ((SECONDS > deadline)) && { fail "postgis healthy within ${WAIT_SECONDS}s"; exit 1; }
  sleep 2
done
psql() { "$ENGINE" exec "$POSTGIS" sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -tAc \"$1\""; }
psql_smoke() { "$ENGINE" exec "$POSTGIS" sh -c "psql -U \"\$POSTGRES_USER\" -d $SMOKE_DB -tAc \"$1\""; }
psql "drop database if exists $SMOKE_DB with (force)" >/dev/null 2>&1
psql "create database $SMOKE_DB" >/dev/null
# The compose logins (packages/database/dev-postgres/init-roles.sql), each owning its schema, as in the main database.
psql_smoke "grant all on database $SMOKE_DB to core, portal, console; revoke create on schema public from public; \
  create schema core authorization core; create schema portal authorization portal; \
  create schema console authorization console" >/dev/null
# pg_cron runs only in the main database (cron.database_name), so a stand-in takes the sessions migration's
# cron.schedule here; compose-smoke.sh checks the real job.
psql_smoke "create schema cron; grant usage on schema cron to portal, console; create function cron.schedule(job_name text, \
  schedule text, command text) returns bigint language sql as 'select 1::bigint'" >/dev/null
CORE_URL="postgres://core:core@postgis:5432/$SMOKE_DB"
DATABASE_URL="postgres://portal:portal@postgis:5432/$SMOKE_DB"
CONSOLE_DATABASE_URL="postgres://console:console@postgis:5432/$SMOKE_DB"

# The replication tunnel (SDG-801): its own container test, packages/database/pg-tunnel/tunnel.test.sh, checks the mTLS
# and limits. Here: it runs under the restricted SCC (so its binary carries no file capability).
check "pg-tunnel's HAProxy runs with every capability dropped" \
  "$ENGINE" run --rm "${OCP[@]}" --read-only "$(image pg-tunnel)" haproxy -v
# The GoldDR gate and agent (SDG-801): dr-agent.test.sh checks their logic; here, they and their tools run as the pods
# do (read-only root, /tmp an emptyDir).
check "dr-agent's gate, agent, marker tool and kubectl run with every capability dropped" \
  "$ENGINE" run --rm "${OCP[@]}" --read-only --tmpfs /tmp "$(image dr-agent)" \
  sh -c 'command -v dr-gate && command -v dr-agent && dr-state initial prod && kubectl version --client'

echo "database (initContainer)"
# Runs the migrator once; its output goes to $TMP/<name>.log and its exit code to $TMP/<name>.code.
migrate() {
  local name="$1"; shift
  local code=0
  "$ENGINE" run --rm --read-only "${OCP[@]}" "$@" "$(image database)" >"$TMP/$name.log" 2>&1 || code=$?
  echo "$code" >"$TMP/$name.code"
}
exit_code() { cat "$TMP/$1.code"; }
migrate no-url
check "exits 1 without DATABASE_URL" test "$(exit_code no-url)" = 1
check "explains the missing DATABASE_URL" grep -q 'DATABASE_URL is not set' "$TMP/no-url.log"
migrate first -e "DATABASE_URL=$CORE_URL"
check "migrates an empty database as the core login (exit 0)" test "$(exit_code first)" = 0
expected="$(grep -c '"tag"' packages/database/migrations/meta/_journal.json)"
applied="$(psql_smoke 'select count(*) from core.__drizzle_migrations' || echo 0)"
check "all $expected journal migrations recorded in core (found $applied)" test "$applied" = "$expected"
check "core.principals and core.identities exist" test "$(psql_smoke "select count(*) from information_schema.tables \
  where table_schema = 'core' and table_name in ('principals', 'identities')")" = 2
migrate again -e "DATABASE_URL=$CORE_URL"
check "re-running with nothing pending exits 0" test "$(exit_code again)" = 0
migrate bad-pw -e "DATABASE_URL=postgres://core:smoke-s3cret@postgis:5432/$SMOKE_DB"
check "a wrong password exits 1" test "$(exit_code bad-pw)" = 1
check "the password never reaches the output" bash -c "! grep -q 'smoke-s3cret' '$TMP/bad-pw.log'"

echo "core-api"
"$ENGINE" run -d --name "$PREFIX-core" --read-only "${OCP[@]}" \
  -e "DATABASE_URL=$CORE_URL" \
  -e KEYCLOAK_ISSUER_URL=https://keycloak.example.com/realms/portal -e PORTAL_CLIENT_ID=portal \
  "$(image core-api)" >/dev/null
# fetch_in <container> <path> <expected status>: an HTTP request from inside the container
fetch_in() { "$ENGINE" exec "$1" node -e \
  "fetch('http://localhost:3000$2').then((r) => process.exit(r.status === $3 ? 0 : 1), () => process.exit(1))"; }
deadline=$((SECONDS + 60))
until fetch_in "$PREFIX-core" /healthz/live 200 >/dev/null 2>&1 || ((SECONDS > deadline)); do sleep 1; done
check "/healthz/live is 200 under an arbitrary UID with a read-only root" fetch_in "$PREFIX-core" /healthz/live 200
check "/healthz/ready is 200 with its database as the core login (Keycloak not checked)" \
  fetch_in "$PREFIX-core" /healthz/ready 200
check "a request without a Bearer token is 401" fetch_in "$PREFIX-core" /api/v1/shared/me 401
check "logs are JSON lines (NODE_ENV=production, no pino-pretty)" bash -c \
  "$ENGINE logs $PREFIX-core 2>&1 | head -n 1 | node -e 'JSON.parse(require(\"fs\").readFileSync(0, \"utf8\"))'"

echo "portal-api sessions migration (initContainer)"
# migrate_sessions <app> <name> [run options]: runs `node dist/migrate.js` in the app's image once, like migrate above.
migrate_sessions() {
  local app="$1" name="$2"; shift 2
  local code=0
  "$ENGINE" run --rm --read-only "${OCP[@]}" "$@" "$(image "$app")" node dist/migrate.js >"$TMP/$name.log" 2>&1 \
    || code=$?
  echo "$code" >"$TMP/$name.code"
}
migrate_sessions portal-api sessions-no-url
check "exits 1 without DATABASE_URL" test "$(exit_code sessions-no-url)" = 1
migrate_sessions portal-api sessions-first -e "DATABASE_URL=$DATABASE_URL"
check "migrates the sessions as the portal login (exit 0)" test "$(exit_code sessions-first)" = 0
expected="$(grep -c '"tag"' packages/bff-core/migrations/meta/_journal.json)"
applied="$(psql_smoke 'select count(*) from portal.__drizzle_migrations' || echo 0)"
check "all $expected sessions migrations recorded in portal (found $applied)" test "$applied" = "$expected"
check "portal.sessions exists" test "$(psql_smoke "select count(*) from information_schema.tables \
  where table_schema = 'portal' and table_name = 'sessions'")" = 1
migrate_sessions portal-api sessions-again -e "DATABASE_URL=$DATABASE_URL"
check "re-running with nothing pending exits 0" test "$(exit_code sessions-again)" = 0

echo "portal-api"
"$ENGINE" run -d --name "$PREFIX-api" --read-only "${OCP[@]}" \
  -e "DATABASE_URL=$DATABASE_URL" -e "CORE_API_URL=http://$PREFIX-core:3000" \
  -e APP_URL=https://portal.example.gov.bc.ca -e TRUST_PROXY=true \
  -e "SESSION_SECRET=$(head -c 48 /dev/urandom | base64)" \
  -e KEYCLOAK_ISSUER_URL=https://keycloak.example.com/realms/portal \
  -e KEYCLOAK_CLIENT_ID=portal -e KEYCLOAK_CLIENT_SECRET=smoke \
  "$(image portal-api)" >/dev/null
live() { "$ENGINE" exec "$PREFIX-api" node -e \
  "fetch('http://localhost:3000/healthz/live').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"; }
deadline=$((SECONDS + 60))
until live >/dev/null 2>&1 || ((SECONDS > deadline)); do sleep 1; done
check "/healthz/live is 200 under an arbitrary UID with a read-only root" live
check "/healthz/ready is 200 with its database as the portal login (Keycloak and core-api not checked)" \
  fetch_in "$PREFIX-api" /healthz/ready 200
check "a signed-out portal call is 401" fetch_in "$PREFIX-api" /api/v1/portal/anything 401
check "a console route is 404 on portal-api (AE2)" fetch_in "$PREFIX-api" /api/v1/console/anything 404
check "logs are JSON lines (NODE_ENV=production, no pino-pretty)" bash -c \
  "$ENGINE logs $PREFIX-api 2>&1 | head -n 1 | node -e 'JSON.parse(require(\"fs\").readFileSync(0, \"utf8\"))'"

echo "console-api sessions migration (initContainer)"
migrate_sessions console-api console-sessions -e "DATABASE_URL=$CONSOLE_DATABASE_URL"
check "migrates the sessions as the console login (exit 0)" test "$(exit_code console-sessions)" = 0
applied="$(psql_smoke 'select count(*) from console.__drizzle_migrations' || echo 0)"
check "all $expected sessions migrations recorded in console (found $applied)" test "$applied" = "$expected"
check "console.sessions exists, apart from portal's" test "$(psql_smoke "select count(*) from information_schema.tables \
  where table_name = 'sessions' and table_schema in ('console', 'portal')")" = 2
migrate_sessions console-api console-sessions-portal -e "DATABASE_URL=$DATABASE_URL"
check "console-api's migration as the portal login fails (no console schema access)" \
  test "$(exit_code console-sessions-portal)" = 1

echo "console-api"
"$ENGINE" run -d --name "$PREFIX-console" --read-only "${OCP[@]}" \
  -e "DATABASE_URL=$CONSOLE_DATABASE_URL" -e "CORE_API_URL=http://$PREFIX-core:3000" \
  -e APP_URL=https://console.example.gov.bc.ca -e TRUST_PROXY=true \
  -e "SESSION_SECRET=$(head -c 48 /dev/urandom | base64)" \
  -e KEYCLOAK_ISSUER_URL=https://keycloak.example.com/realms/portal \
  -e KEYCLOAK_CLIENT_ID=console -e KEYCLOAK_CLIENT_SECRET=smoke \
  "$(image console-api)" >/dev/null
deadline=$((SECONDS + 60))
until fetch_in "$PREFIX-console" /healthz/live 200 >/dev/null 2>&1 || ((SECONDS > deadline)); do sleep 1; done
check "/healthz/live is 200 under an arbitrary UID with a read-only root" fetch_in "$PREFIX-console" /healthz/live 200
check "/healthz/ready is 200 with its database as the console login" fetch_in "$PREFIX-console" /healthz/ready 200
check "GET /api/auth/me without a session is 401" fetch_in "$PREFIX-console" /api/auth/me 401
check "a signed-out console call is 401" fetch_in "$PREFIX-console" /api/v1/console/service-clients 401
check "a portal route is 404 on console-api (R4)" fetch_in "$PREFIX-console" /api/v1/portal/anything 404
check "logs are JSON lines (NODE_ENV=production, no pino-pretty)" bash -c \
  "$ENGINE logs $PREFIX-console 2>&1 | head -n 1 | node -e 'JSON.parse(require(\"fs\").readFileSync(0, \"utf8\"))'"

echo "gateway-api"
"$ENGINE" run -d --name "$PREFIX-gateway" --read-only "${OCP[@]}" \
  -e "CORE_API_URL=http://$PREFIX-core:3000" -e TRUST_PROXY=true \
  "$(image gateway-api)" >/dev/null
# fetch_as <container> <method> <path> <Authorization or ''> <expected status>
fetch_as() { "$ENGINE" exec "$1" node -e "const a = '$4'; fetch('http://localhost:3000$3', { method: '$2', \
  headers: a ? { authorization: a } : {} }).then((r) => process.exit(r.status === $5 ? 0 : 1), () => process.exit(1))"; }
deadline=$((SECONDS + 60))
until fetch_in "$PREFIX-gateway" /healthz/live 200 >/dev/null 2>&1 || ((SECONDS > deadline)); do sleep 1; done
check "/healthz/live is 200 under an arbitrary UID with a read-only root" fetch_in "$PREFIX-gateway" /healthz/live 200
check "/healthz/ready is 200 (no database; core-api not checked)" fetch_in "$PREFIX-gateway" /healthz/ready 200
check "a gateway call without a token is 401 (KTD12)" fetch_in "$PREFIX-gateway" /api/v1/gateway/me 401
check "a POST is 405 (R19, AE5)" fetch_as "$PREFIX-gateway" POST /api/v1/gateway/me 'Bearer smoke' 405
check "a portal route is 404 on gateway-api (R4)" fetch_as "$PREFIX-gateway" GET /api/v1/portal/anything 'Bearer smoke' 404
# A Bearer token that is not a JWT reaches core-api, which refuses it with 401 before fetching any keys.
check "a Bearer call is forwarded to core-api, whose 401 is relayed" \
  fetch_as "$PREFIX-gateway" GET /api/v1/gateway/me 'Bearer not-a-jwt' 401
check "core-api logged the forwarded gateway call" bash -c \
  "$ENGINE logs $PREFIX-core 2>&1 | grep -q '\"url\":\"/api/v1/gateway/me\"'"
check "logs are JSON lines (NODE_ENV=production, no pino-pretty)" bash -c \
  "$ENGINE logs $PREFIX-gateway 2>&1 | head -n 1 | node -e 'JSON.parse(require(\"fs\").readFileSync(0, \"utf8\"))'"

CURL=(curl -sS --max-time 15)
status() { "${CURL[@]}" -o /dev/null -w '%{http_code}' "$@"; }
header() { grep -i "^$1:" "$2" | head -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ //'; }

# sri <file>: the file's Subresource Integrity value (sha384, base64).
sri() { printf 'sha384-%s' "$(openssl dgst -sha384 -binary "$1" | openssl base64 -A)"; }
DEV_LOADER_INTEGRITY="$(node -p "require('./packages/shared-ui/loaders.lock.json').dev.integrity")"

echo "shared-ui"
# The manifest the chart mounts at /manifest (KTD6): here the image's own release, signed with the committed dev key.
"$ENGINE" run --rm "$(image shared-ui)" cat /release/release.json > "$TMP/release.json"
mkdir -p "$TMP/manifest"
SHARED_UI_SIGNING_KEY_ID="$(node -p "Object.keys(require('./packages/shared-ui/keys/dev.private.json').keys).find((id) => id.startsWith('dev-primary-'))")" \
SHARED_UI_SIGNING_KEY="$(node -p "const f = require('./packages/shared-ui/keys/dev.private.json'); JSON.stringify(Object.entries(f.keys).find(([id]) => id.startsWith('dev-primary-'))[1])")" \
SHARED_UI_KEYSET=dev SHARED_UI_FLOOR=0 \
  node packages/shared-ui/scripts/sign-manifest.ts release --release "$TMP/release.json" --version smoke \
  --out "$TMP/manifest/manifest.json" >/dev/null
# Readable by the container's arbitrary UID.
chmod 755 "$TMP" "$TMP/manifest" && chmod 644 "$TMP/manifest/manifest.json"
BUNDLE_PATH="$(node -p "require('$TMP/release.json').bundle.path")"
BUNDLE_INTEGRITY="$(node -p "require('$TMP/release.json').bundle.integrity")"
# Under OCP's dropped capabilities, so Caddy starting at all shows its binary carries no file capability.
"$ENGINE" run -d --name "$PREFIX-shared-ui" "${OCP[@]}" -p 127.0.0.1::8080 -e SHARED_UI_KEYSET=dev \
  -v "$TMP/manifest:/manifest:ro" "$(image shared-ui)" >/dev/null
SHARED_UI="http://$("$ENGINE" port "$PREFIX-shared-ui" 8080 | head -n 1)"
deadline=$((SECONDS + 30))
until curl -sf -o /dev/null "$SHARED_UI/healthz" || ((SECONDS > deadline)); do sleep 1; done
check "/healthz is 200 under an arbitrary UID with no capabilities" test "$(status "$SHARED_UI/healthz")" = 200
LOADER_JS="$SHARED_UI/v1/loader.js"
check "/v1/loader.js is 200 (SHARED_UI_KEYSET=dev)" \
  test "$("${CURL[@]}" -D "$TMP/loader.headers" -o "$TMP/loader.js" -w '%{http_code}' "$LOADER_JS")" = 200
check "the loader is the committed dev loader, byte for byte (loaders.lock.json)" \
  test "$(sri "$TMP/loader.js")" = "$DEV_LOADER_INTEGRITY"
check "the loader revalidates (Cache-Control: no-cache)" test "$(header Cache-Control "$TMP/loader.headers")" = no-cache
check "the loader is served as JavaScript" grep -qi '^content-type: text/javascript' "$TMP/loader.headers"
ETAG="$(header ETag "$TMP/loader.headers")"
check "the loader has an ETag" test -n "$ETAG"
check "a request with its ETag in If-None-Match is 304" test "$(status -H "If-None-Match: $ETAG" "$LOADER_JS")" = 304
check "/v1/manifest.json is 200 from the mounted directory" \
  test "$("${CURL[@]}" -D "$TMP/manifest.headers" -o "$TMP/manifest.json" -w '%{http_code}' "$SHARED_UI/v1/manifest.json")" = 200
check "the manifest is the mounted one" cmp -s "$TMP/manifest.json" "$TMP/manifest/manifest.json"
check "the manifest revalidates (Cache-Control: no-cache)" test "$(header Cache-Control "$TMP/manifest.headers")" = no-cache
BUNDLE="$SHARED_UI${BUNDLE_PATH#/shared-ui}"
check "the release bundle ($BUNDLE_PATH) is 200" \
  test "$("${CURL[@]}" -D "$TMP/bundle.headers" -o "$TMP/bundle.js" -w '%{http_code}' "$BUNDLE")" = 200
check "the bundle matches release.json's integrity" test "$(sri "$TMP/bundle.js")" = "$BUNDLE_INTEGRITY"
check "the bundle is cached immutably" \
  test "$(header Cache-Control "$TMP/bundle.headers")" = "public, max-age=31536000, immutable"
check "release.json is not served" test "$(status "$SHARED_UI/release/release.json")" = 404
check "non-selected keyset loaders are not served under /srv" test "$(status "$SHARED_UI/v1/loaders/dev/loader.js")" = 404
check "the pre-SDG-774 /header/v1/loader.js is gone (404)" test "$(status "$SHARED_UI/header/v1/loader.js")" = 404
check "an unknown path is 404 (no fallback)" test "$(status "$SHARED_UI/v1/missing.js")" = 404

echo "portal-web, console-web and edge"
"$ENGINE" run -d --name "$PREFIX-web" "${OCP[@]}" "$(image portal-web)" >/dev/null
"$ENGINE" run -d --name "$PREFIX-console-web" "${OCP[@]}" "$(image console-web)" >/dev/null
"$ENGINE" run -d --name "$PREFIX-edge" "${OCP[@]}" -p 127.0.0.1::3000 \
  -e "PORTAL_API_URL=http://$PREFIX-api:3000" -e "PORTAL_WEB_URL=http://$PREFIX-web:8080" \
  -e CONSOLE_HOST=console.smoke.test -e "CONSOLE_API_URL=http://$PREFIX-console:3000" \
  -e "CONSOLE_WEB_URL=http://$PREFIX-console-web:8080" \
  -e GATEWAY_HOST=gateway.smoke.test -e "GATEWAY_API_URL=http://$PREFIX-gateway:3000" \
  -e "SHARED_UI_URL=http://$PREFIX-shared-ui:8080" -e "SHARED_UI_LOADER_INTEGRITY=$DEV_LOADER_INTEGRITY" \
  "$(image edge)" >/dev/null
EDGE="http://$("$ENGINE" port "$PREFIX-edge" 3000 | head -n 1)"
deadline=$((SECONDS + 30))
until curl -sf -o /dev/null "$EDGE/" || ((SECONDS > deadline)); do sleep 1; done

"${CURL[@]}" -D "$TMP/index.headers" -o "$TMP/index.html" "$EDGE/"
check "GET / serves the SPA shell through the edge" grep -q '<div id="root">' "$TMP/index.html"
check "index.html revalidates (Cache-Control: no-cache)" test "$(header Cache-Control "$TMP/index.headers")" = no-cache
check "GET /deep/link falls back to the SPA" bash -c \
  "test \"\$(curl -sS -o '$TMP/deep.html' -w '%{http_code}' '$EDGE/deep/link')\" = 200 && grep -q '<div id=\"root\">' '$TMP/deep.html'"
ASSET="$(grep -o '/assets/[^"]*\.js' "$TMP/index.html" | head -n 1)"
"${CURL[@]}" -D "$TMP/asset.headers" -o /dev/null "$EDGE$ASSET"
check "hashed asset $ASSET is cached immutably" \
  test "$(header Cache-Control "$TMP/asset.headers")" = "public, max-age=31536000, immutable"
check "hashed asset is served as JavaScript" grep -qi '^content-type: text/javascript' "$TMP/asset.headers"
check "a missing asset is 404, not the SPA shell" test "$(status "$EDGE/assets/missing-0000.js")" = 404
check "edge compresses responses" grep -qi '^content-encoding: \(zstd\|gzip\)' <("${CURL[@]}" -D - -o /dev/null -H 'Accept-Encoding: gzip' "$EDGE$ASSET")

echo "Edge security headers and routing"
check "Server header removed" bash -c "! grep -qi '^server:' '$TMP/index.headers'"
check "X-Frame-Options SAMEORIGIN" test "$(header X-Frame-Options "$TMP/index.headers")" = SAMEORIGIN
check "Strict-Transport-Security set" test "$(header Strict-Transport-Security "$TMP/index.headers")" = max-age=31536000
check "Production CSP has no unsafe-inline scripts" bash -c \
  "grep -i '^content-security-policy:' '$TMP/index.headers' | grep -q \"script-src 'self' https://\\*\\.gov\\.bc\\.ca ;\""
check "Production CSP has no unsafe-inline styles" bash -c \
  "grep -i '^content-security-policy:' '$TMP/index.headers' | grep -o 'style-src [^;]*' | grep -vq unsafe-inline"
check "TRACE is 405 at the edge (WAF rule 1009)" test "$(status -X TRACE "$EDGE/")" = 405
check "OPTIONS is 405 at the edge (WAF rule 1009)" test "$(status -X OPTIONS "$EDGE/api/auth/me")" = 405
check "GET /api/auth/me without a session is 401 from portal-api" \
  test "$("${CURL[@]}" -D "$TMP/api.headers" -o /dev/null -w '%{http_code}' "$EDGE/api/auth/me")" = 401
check "API responses default to Cache-Control: no-store" grep -qi '^cache-control: no-store' "$TMP/api.headers"
check "the console host's /api/auth/me is 401 from console-api" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE/api/auth/me")" = 401
check "the console host's portal route is 404 from console-api" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE/api/v1/portal/anything")" = 404
"${CURL[@]}" -D "$TMP/console.headers" -o "$TMP/console.html" -H 'Host: console.smoke.test' "$EDGE/"
check "the console host's / is 200 from console-web, under an arbitrary UID" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE/")" = 200
check "the console host's / is console-web's SPA shell, not portal-web's" grep -q '<title>SDG Console</title>' "$TMP/console.html"
check "the console host's client routes fall back to console-web's SPA" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE/service-clients")" = 200
check "the console host's production CSP has no unsafe-inline styles" bash -c \
  "grep -i '^content-security-policy:' '$TMP/console.headers' | grep -o 'style-src [^;]*' | grep -vq unsafe-inline"
check "the gateway host's / is 404 (gateway-api serves /api only)" \
  test "$(status -H 'Host: gateway.smoke.test' "$EDGE/")" = 404
check "the gateway host's /api/v1/gateway/me without a token is 401 from gateway-api" \
  test "$(status -H 'Host: gateway.smoke.test' "$EDGE/api/v1/gateway/me")" = 401
check "/.env is blocked by the WAF" test "$(status "$EDGE/.env")" = 403
# A table's search lives in the page URL; the injection rules (1001, 1005) only log it, so a reload still loads.
check "the console host's page URL with an SQL-looking search loads" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE/feature-flags?q=%27%20or%201%3D1--%20")" = 200

echo "Edge cross-origin headers (shared-ui only)"
EDGE_LOADER="$EDGE/shared-ui/v1/loader.js"
check "/shared-ui/v1/loader.js is 200 through the edge" \
  test "$("${CURL[@]}" -D "$TMP/edge-loader.headers" -o "$TMP/edge-loader.js" -w '%{http_code}' "$EDGE_LOADER")" = 200
check "the loader allows any origin (Access-Control-Allow-Origin: *)" \
  test "$(header Access-Control-Allow-Origin "$TMP/edge-loader.headers")" = '*'
check "the loader is cross-origin readable (Cross-Origin-Resource-Policy: cross-origin)" \
  test "$(header Cross-Origin-Resource-Policy "$TMP/edge-loader.headers")" = cross-origin
check "the loader never allows credentials" \
  bash -c "! grep -qi '^access-control-allow-credentials:' '$TMP/edge-loader.headers'"
check "the loader keeps shared-ui's Cache-Control: no-cache" \
  test "$(header Cache-Control "$TMP/edge-loader.headers")" = no-cache
check "OPTIONS on the loader is 405 (WAF rule 1009)" test "$(status -X OPTIONS "$EDGE_LOADER")" = 405
"${CURL[@]}" -D "$TMP/edge-manifest.headers" -o /dev/null "$EDGE/shared-ui/v1/manifest.json"
check "the manifest allows any origin through the edge (the loader fetches it with CORS)" \
  test "$(header Access-Control-Allow-Origin "$TMP/edge-manifest.headers")" = '*'
check "the manifest keeps Cache-Control: no-cache through the edge" \
  test "$(header Cache-Control "$TMP/edge-manifest.headers")" = no-cache
"${CURL[@]}" -D "$TMP/edge-bundle.headers" -o /dev/null "$EDGE$BUNDLE_PATH"
check "the bundle allows any origin through the edge" \
  test "$(header Access-Control-Allow-Origin "$TMP/edge-bundle.headers")" = '*'
check "the bundle stays immutable through the edge" \
  test "$(header Cache-Control "$TMP/edge-bundle.headers")" = "public, max-age=31536000, immutable"
check "the pre-SDG-774 /shared-ui/header/v1/loader.js is 404 through the edge" \
  test "$(status "$EDGE/shared-ui/header/v1/loader.js")" = 404
"${CURL[@]}" -D "$TMP/loader-config.headers" -o "$TMP/loader-config.json" "$EDGE/shared-ui/v1/loader.json"
check "the edge's loader.json names the loader with the lock's dev integrity" \
  test "$(cat "$TMP/loader-config.json")" = "{\"src\":\"/shared-ui/v1/loader.js\",\"integrity\":\"$DEV_LOADER_INTEGRITY\"}"
check "the edge's loader.json integrity matches the loader it serves" \
  test "$(sri "$TMP/edge-loader.js")" = "$DEV_LOADER_INTEGRITY"
"${CURL[@]}" -D "$TMP/gateway.headers" -o /dev/null -H 'Host: gateway.smoke.test' "$EDGE/api/v1/gateway/me"
# same_origin_only <label> <headers file>: CORP same-origin and no Access-Control-Allow-Origin
same_origin_only() {
  check "$1 keeps Cross-Origin-Resource-Policy: same-origin" \
    test "$(header Cross-Origin-Resource-Policy "$2")" = same-origin
  check "$1 sends no Access-Control-Allow-Origin" bash -c "! grep -qi '^access-control-allow-origin:' '$2'"
}
same_origin_only "/api/auth/me" "$TMP/api.headers"
same_origin_only "portal-web's /" "$TMP/index.headers"
same_origin_only "the console host's /" "$TMP/console.headers"
same_origin_only "the gateway host's /api" "$TMP/gateway.headers"
# Only shared-ui's real files are cross-origin: directories, missing files, the old path and loader.json are not
# (ZAP 40040).
"${CURL[@]}" -D "$TMP/shared-ui-dir.headers" -o /dev/null "$EDGE/shared-ui/v1"
same_origin_only "the /shared-ui/v1 directory (404)" "$TMP/shared-ui-dir.headers"
"${CURL[@]}" -D "$TMP/missing-bundle.headers" -o /dev/null "$EDGE/shared-ui/v1/bundles/missing.js"
same_origin_only "a missing bundle (404)" "$TMP/missing-bundle.headers"
"${CURL[@]}" -D "$TMP/missing-file.headers" -o /dev/null "$EDGE/shared-ui/v1/missing.js"
same_origin_only "a missing /shared-ui/v1 file (404)" "$TMP/missing-file.headers"
"${CURL[@]}" -D "$TMP/old-loader.headers" -o /dev/null "$EDGE/shared-ui/header/v1/loader.js"
same_origin_only "the pre-SDG-774 /shared-ui/header/v1/loader.js (404)" "$TMP/old-loader.headers"
same_origin_only "the edge's same-origin loader.json" "$TMP/loader-config.headers"
"$ENGINE" run -d --name "$PREFIX-edge-bare" "${OCP[@]}" -p 127.0.0.1::3000 \
  -e "PORTAL_API_URL=http://$PREFIX-api:3000" -e "PORTAL_WEB_URL=http://$PREFIX-web:8080" \
  "$(image edge)" >/dev/null
EDGE_BARE="http://$("$ENGINE" port "$PREFIX-edge-bare" 3000 | head -n 1)"
deadline=$((SECONDS + 30))
until curl -sf -o /dev/null "$EDGE_BARE/" || ((SECONDS > deadline)); do sleep 1; done
check "without SHARED_UI_URL, /shared-ui/ answers 503" \
  test "$(status "$EDGE_BARE/shared-ui/v1/loader.js")" = 503
check "without SHARED_UI_LOADER_INTEGRITY, loader.json is 404 (nothing loads rather than no check)" \
  test "$(status "$EDGE_BARE/shared-ui/v1/loader.json")" = 404

echo "Edge maintenance mode (MAINTENANCE_MODE=on: portal and gateway only)"
"$ENGINE" run -d --name "$PREFIX-edge-maintenance" "${OCP[@]}" -p 127.0.0.1::3000 \
  -e MAINTENANCE_MODE=on -e "PORTAL_API_URL=http://$PREFIX-api:3000" -e "PORTAL_WEB_URL=http://$PREFIX-web:8080" \
  -e CONSOLE_HOST=console.smoke.test -e "CONSOLE_API_URL=http://$PREFIX-console:3000" \
  -e "CONSOLE_WEB_URL=http://$PREFIX-console-web:8080" \
  -e GATEWAY_HOST=gateway.smoke.test -e "GATEWAY_API_URL=http://$PREFIX-gateway:3000" \
  -e "SHARED_UI_URL=http://$PREFIX-shared-ui:8080" "$(image edge)" >/dev/null
EDGE_M="http://$("$ENGINE" port "$PREFIX-edge-maintenance" 3000 | head -n 1)"
deadline=$((SECONDS + 30))
until [ "$(status "$EDGE_M/" 2>/dev/null)" = 503 ] || ((SECONDS > deadline)); do sleep 1; done
"${CURL[@]}" -D "$TMP/maint.headers" -o "$TMP/maint.html" "$EDGE_M/deep/link"
check "a portal page is the 503 placeholder, not portal-web" bash -c \
  "grep -q '^HTTP/[0-9.]* 503' '$TMP/maint.headers' && grep -q 'not available yet' '$TMP/maint.html' && ! grep -q 'id=\"root\"' '$TMP/maint.html'"
check "the placeholder says Retry-After and noindex" bash -c \
  "test \"\$(grep -i '^retry-after:' '$TMP/maint.headers' | tr -d '\r')\" = 'Retry-After: 3600' && grep -qi '^x-robots-tag: noindex' '$TMP/maint.headers'"
check "the placeholder keeps the production CSP (no unsafe-inline)" bash -c \
  "grep -i '^content-security-policy:' '$TMP/maint.headers' | grep -v unsafe-inline | grep -q \"script-src 'self'\""
check "the placeholder has no inline script or style" bash -c "! grep -qiE '<script|<style| style=' '$TMP/maint.html'"
check "its stylesheet is 200" test "$(status "$EDGE_M/maintenance.css")" = 200
"${CURL[@]}" -D "$TMP/maint-api.headers" -o "$TMP/maint-api.json" "$EDGE_M/api/auth/me"
check "the portal's /api is a JSON 503 from the edge" bash -c \
  "grep -q '^HTTP/[0-9.]* 503' '$TMP/maint-api.headers' && grep -q '\"statusCode\":503' '$TMP/maint-api.json'"
# The console host is never in maintenance (SDG-785): IDIR admins finish PROD's setup through it.
check "the console host's / is still console-web's SPA shell" bash -c \
  "${CURL[*]} -H 'Host: console.smoke.test' '$EDGE_M/service-clients' | grep -q '<title>SDG Console</title>'"
check "the console host's /api/auth/me is still 401 from console-api" \
  test "$(status -H 'Host: console.smoke.test' "$EDGE_M/api/auth/me")" = 401
check "the gateway host's /api is 503" test "$(status -H 'Host: gateway.smoke.test' "$EDGE_M/api/v1/gateway/me")" = 503
check "the gateway host's / stays the JSON 404" test "$(status -H 'Host: gateway.smoke.test' "$EDGE_M/")" = 404
check "/shared-ui/ stays open (the loader is 200 from shared-ui)" test "$(status "$EDGE_M/shared-ui/v1/loader.js")" = 200

echo "Edge console access by network (CONSOLE_ALLOWED_RANGES: console host only)"
# curl reaches the edge from a private address, a trusted proxy like the OpenShift router, so the X-Forwarded-For sent
# here stands in for the one the router appends: its last entry is the caller the router saw.
"$ENGINE" run -d --name "$PREFIX-edge-ranges" "${OCP[@]}" -p 127.0.0.1::3000 \
  -e 'CONSOLE_ALLOWED_RANGES=198.51.100.0/24 203.0.113.0/24' \
  -e "PORTAL_API_URL=http://$PREFIX-api:3000" -e "PORTAL_WEB_URL=http://$PREFIX-web:8080" \
  -e CONSOLE_HOST=console.smoke.test -e "CONSOLE_API_URL=http://$PREFIX-console:3000" \
  -e "CONSOLE_WEB_URL=http://$PREFIX-console-web:8080" \
  -e GATEWAY_HOST=gateway.smoke.test -e "GATEWAY_API_URL=http://$PREFIX-gateway:3000" \
  -e "SHARED_UI_URL=http://$PREFIX-shared-ui:8080" "$(image edge)" >/dev/null
EDGE_R="http://$("$ENGINE" port "$PREFIX-edge-ranges" 3000 | head -n 1)"
deadline=$((SECONDS + 30))
until [ "$(status "$EDGE_R/api/auth/me" 2>/dev/null)" = 401 ] || ((SECONDS > deadline)); do sleep 1; done
inside=(-H 'Host: console.smoke.test' -H 'X-Forwarded-For: 198.51.100.9')
outside=(-H 'Host: console.smoke.test' -H 'X-Forwarded-For: 192.0.2.9')
check "an allowed caller gets console-web's SPA shell" bash -c \
  "${CURL[*]} -H 'Host: console.smoke.test' -H 'X-Forwarded-For: 198.51.100.9' '$EDGE_R/service-clients' | grep -q '<title>SDG Console</title>'"
check "an allowed caller reaches console-api (401 signed out)" test "$(status "${inside[@]}" "$EDGE_R/api/auth/me")" = 401
"${CURL[@]}" -D "$TMP/ranges.headers" -o "$TMP/ranges.txt" "${outside[@]}" "$EDGE_R/service-clients"
check "any other caller gets the edge's 403 naming the VPN, not console-web" bash -c \
  "grep -q '^HTTP/[0-9.]* 403' '$TMP/ranges.headers' && grep -q 'VPN' '$TMP/ranges.txt' && ! grep -q '<title>' '$TMP/ranges.txt'"
check "the 403 keeps the security headers (no-store, CSP)" bash -c \
  "grep -qi '^cache-control: no-store' '$TMP/ranges.headers' && grep -qi '^content-security-policy:' '$TMP/ranges.headers'"
"${CURL[@]}" -o "$TMP/ranges-api.json" "${outside[@]}" "$EDGE_R/api/auth/me"
check "any other caller's /api is a JSON 403 from the edge" grep -q '"statusCode":403' "$TMP/ranges-api.json"
check "an allowed address forged in front of X-Forwarded-For doesn't pass (trusted_proxies_strict)" \
  test "$(status -H 'Host: console.smoke.test' -H 'X-Forwarded-For: 198.51.100.9, 192.0.2.9' "$EDGE_R/api/auth/me")" = 403
check "the portal host doesn't check it" test "$(status -H 'X-Forwarded-For: 192.0.2.9' "$EDGE_R/api/auth/me")" = 401
check "the gateway host doesn't check it" \
  test "$(status -H 'Host: gateway.smoke.test' -H 'X-Forwarded-For: 192.0.2.9' "$EDGE_R/")" = 404

psql "drop database if exists $SMOKE_DB with (force)" >/dev/null || true
echo
echo "Passed: $PASSED  Failed: $FAILED"
((FAILED == 0))
