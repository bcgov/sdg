#!/usr/bin/env bash
# Container test for the replication tunnel (SDG-801, KTD3 and KTD5). Builds the image, runs two tunnels as OpenShift's
# restricted SCC would (arbitrary UID in group 0, no capabilities, read-only root) in front of a throwaway Postgres,
# and checks, through probe.ts on the same network:
#   - a client with the tunnel's client certificate reaches Postgres, through the server frontend and end to end
#     through a second tunnel's client frontend;
#   - no certificate, a certificate from another CA, or the target's CA with another CN is refused, and no Postgres
#     backend appears;
#   - 520 connections that never start TLS hold the frontend's 500 slots, are closed after 5 s, and open no backend;
#   - eight verified clients at once never get more than 5 backends.
# It prints the server tunnel's memory while the 520 are held (the chart's requests are sized from it).
#
# Usage: packages/database/pg-tunnel/tunnel.test.sh [--no-build]
# ENGINE=docker uses Docker instead of Podman.
set -euo pipefail

ENGINE="${ENGINE:-podman}"
PREFIX=sdg-pg-tunnel-test
NETWORK="$PREFIX"
IMAGE="localhost/$PREFIX/pg-tunnel:latest"
POSTGRES_IMAGE=docker.io/library/postgres:17-alpine
NODE_IMAGE="docker.io/library/node:$(cat "$(dirname "$0")/../../../.node-version")-alpine"
CLIENT_CN=sdg-pg-tunnel-client
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../../.."

BUILD=true
for arg in "$@"; do
  case "$arg" in
    --no-build) BUILD=false ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

TMP="$(mktemp -d)"
cleanup() {
  "$ENGINE" rm -f "$PREFIX-pg" "$PREFIX-server" "$PREFIX-client" "$PREFIX-flood" >/dev/null 2>&1 || true
  "$ENGINE" network rm "$NETWORK" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

PASSED=0
FAILED=0
pass() { PASSED=$((PASSED + 1)); printf '  \033[32m✔\033[0m %s\n' "$1"; }
fail() { FAILED=$((FAILED + 1)); printf '  \033[31m✘\033[0m %s\n' "$1"; }
# expect <name> <actual> <extended regex>
expect() { if grep -Eq -- "$3" <<< "$2"; then pass "$1"; else fail "$1 (got: $2)"; fi; }

# A CA per directory; tls <dir> <name> <subject> [<SAN>] signs <name>.crt with <dir>'s CA
ca() { mkdir -p "$TMP/$1" && openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 1 \
  -subj "/CN=$1 test CA" -keyout "$TMP/$1/ca.key" -out "$TMP/$1/ca.crt" 2>/dev/null; }
tls() {
  openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=$3" \
    -keyout "$TMP/$1/$2.key" -out "$TMP/$1/$2.csr" 2>/dev/null
  printf '%s\n' "${4:+subjectAltName=$4}" > "$TMP/$1/$2.ext"
  openssl x509 -req -days 1 -in "$TMP/$1/$2.csr" -CA "$TMP/$1/ca.crt" -CAkey "$TMP/$1/ca.key" \
    -extfile "$TMP/$1/$2.ext" -out "$TMP/$1/$2.crt" 2>/dev/null
}
ca a && tls a server sdg-pg-tunnel DNS:sdg-pg-tunnel && tls a client "$CLIENT_CN" && tls a intruder intruder
ca b && tls b client "$CLIENT_CN"
rm -f "$TMP"/*/*.csr "$TMP"/*/*.ext "$TMP"/*/ca.key
# The arbitrary UID reads them as "other"
chmod -R a+rX "$TMP"

$BUILD && "$ENGINE" build -q -t "$IMAGE" -f packages/database/pg-tunnel/Dockerfile . >/dev/null
"$ENGINE" network create "$NETWORK" >/dev/null

OCP=(--user 1000680000:0 --cap-drop ALL --security-opt no-new-privileges --read-only --network "$NETWORK")
"$ENGINE" run -d --name "$PREFIX-pg" --network "$NETWORK" -e POSTGRES_HOST_AUTH_METHOD=trust "$POSTGRES_IMAGE" >/dev/null
# tunnel <name> <env>...: the image as the chart runs it, with the target's certificates
tunnel() {
  local name="$1"
  shift
  "$ENGINE" run -d --name "$PREFIX-$name" "${OCP[@]}" -v "$TMP/a:/etc/pg-tunnel/tls:ro" \
    -e PG_TUNNEL_CLIENT_CN="$CLIENT_CN" -e PG_TUNNEL_SERVER_NAME=sdg-pg-tunnel "$@" "$IMAGE" >/dev/null
}
tunnel server -e PG_TUNNEL_POSTGRES="$PREFIX-pg:5432"
tunnel client -e PG_TUNNEL_POSTGRES=127.0.0.1:1 -e PG_TUNNEL_PEER="$PREFIX-server:15432"

psql() { "$ENGINE" exec "$PREFIX-pg" psql -U postgres -Atc "$1" 2>/dev/null; }
# Backends other than the one asking
backends() { psql "select count(*) from pg_stat_activity where backend_type = 'client backend' and pid <> pg_backend_pid()"; }
probe() { "$ENGINE" run --rm --network "$NETWORK" -v "$TMP:/certs:ro" -v "$HERE/probe.ts:/probe.ts:ro" "$NODE_IMAGE" \
  node /probe.ts "$@"; }

for _ in $(seq 60); do [ "$(psql 'select 1')" = 1 ] && break; sleep 1; done
for name in server client; do
  for _ in $(seq 30); do
    "$ENGINE" exec "$PREFIX-pg" wget -q -O /dev/null "http://$PREFIX-$name:8404/healthz" 2>/dev/null && break
    sleep 1
  done
done

echo "Certificates"
expect "the tunnel's client certificate reaches Postgres" "$(probe startup "$PREFIX-server" 15432 /certs/a client)" '^ok$'
expect "no client certificate is refused" "$(probe startup "$PREFIX-server" 15432)" '^refused'
expect "a client certificate from another CA is refused" "$(probe startup "$PREFIX-server" 15432 /certs/b client)" '^refused'
expect "the target's CA with another CN is refused" "$(probe startup "$PREFIX-server" 15432 /certs/a intruder)" '^refused'
expect "no refused client left a backend" "$(backends)" '^0$'
expect "end to end through the client tunnel" \
  "$("$ENGINE" exec "$PREFIX-pg" psql -h "$PREFIX-client" -p 5432 -U postgres -Atc 'select 42' 2>&1)" '^42$'
expect "the client tunnel refuses a server certificate for another name" "$(
  "$ENGINE" rm -f "$PREFIX-client" >/dev/null
  tunnel client -e PG_TUNNEL_POSTGRES=127.0.0.1:1 -e PG_TUNNEL_PEER="$PREFIX-server:15432" -e PG_TUNNEL_SERVER_NAME=other
  sleep 2
  "$ENGINE" exec "$PREFIX-pg" psql -h "$PREFIX-client" -p 5432 -U postgres -Atc 'select 42' 2>&1 || true)" \
  'server closed the connection|could not|Connection refused'

echo "Stalled connections"
"$ENGINE" run -d --name "$PREFIX-flood" --network "$NETWORK" -v "$TMP:/certs:ro" -v "$HERE/probe.ts:/probe.ts:ro" \
  "$NODE_IMAGE" node /probe.ts flood "$PREFIX-server" 15432 520 >/dev/null
for _ in $(seq 20); do "$ENGINE" logs "$PREFIX-flood" 2>&1 | grep -q '^holding' && break; sleep 0.5; done
expect "Postgres has no backend while 520 are held" "$(backends)" '^0$'
memory="$("$ENGINE" stats --no-stream --format '{{.MemUsage}}' "$PREFIX-server" 2>/dev/null || echo unknown)"
"$ENGINE" wait "$PREFIX-flood" >/dev/null
flood="$("$ENGINE" logs "$PREFIX-flood" 2>&1)"
expect "all 520 connected" "$flood" '^holding 520$'
expect "a verified client isn't served while 500 are held" "$flood" '^served while held: refused'
expect "the tunnel closes the stalled connections after 5 s" "$flood" '^closed by the tunnel: 5[0-9][0-9]$'
expect "a verified client is served once they're closed" "$flood" '^served after: ok$'
echo "  memory with 500 held: ${memory}"

echo "Backend limit"
probe concurrent "$PREFIX-server" 15432 8 3 > "$TMP/concurrent.out" 2>&1 &
peak=0
for _ in $(seq 16); do
  now="$(backends)"
  [ "${now:-0}" -gt "$peak" ] && peak="$now"
  sleep 0.5
done
wait
expect "eight verified clients at once never get more than 5 backends" "$peak" '^[1-5]$'
expect "all eight are served in turn" "$(cat "$TMP/concurrent.out")" '^succeeded 8 of 8$'

echo
echo "${PASSED} passed, ${FAILED} failed"
[ "$FAILED" -eq 0 ]
