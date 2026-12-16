#!/usr/bin/env bash
# Tests scripts/deploy-preflight.sh against a stub `oc` that knows only the Secret keys in PRESENT.
#
# Usage: scripts/deploy-preflight.test.sh
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/deploy-preflight.sh"
FAILED=0
STUB_DIR="$(mktemp -d)"
trap 'rm -rf "$STUB_DIR"' EXIT

# oc get secret <name> -o jsonpath={.data.<key with escaped dots>}: prints a value when "<name>/<key>" is in PRESENT
cat > "$STUB_DIR/oc" <<'EOF'
#!/usr/bin/env bash
[ "$1 $2" = "get secret" ] || { echo "unexpected oc call: $*" >&2; exit 2; }
key="${5#jsonpath=\{.data.}"
key="${key%\}}"
key="${key//\\./.}"
for entry in $PRESENT; do
  [ "$entry" != "$3/$key" ] || { echo "dmFsdWU="; exit 0; }
done
echo "Error from server (NotFound): secrets \"$3\" not found" >&2
exit 1
EOF
chmod +x "$STUB_DIR/oc"

ALL_TLS="sdg-test-postgres-tls/ca.crt sdg-test-postgres-tls/tls.crt sdg-test-postgres-tls/tls.key
  sdg-test-postgres-replication-tls/ca.crt sdg-test-postgres-replication-tls/tls.crt sdg-test-postgres-replication-tls/tls.key"
ALL_TUNNEL="sdg-test-pg-tunnel-tls/ca.crt sdg-test-pg-tunnel-tls/server.crt sdg-test-pg-tunnel-tls/server.key
  sdg-test-pg-tunnel-tls/client.crt sdg-test-pg-tunnel-tls/client.key"

# run <present> <env assignments...>: sets OUT and STATUS
run() {
  local present="$1"
  shift
  OUT="$(env -i PATH="$STUB_DIR:$PATH" PRESENT="$present" release=sdg-test "$@" "$SCRIPT" 2>&1)"
  STATUS=$?
}
passes() { if [ "$STATUS" -eq 0 ]; then echo "PASS: $1"; else echo "FAIL: $1: $OUT"; FAILED=1; fi; }
# fails_naming <name> <needle>...: non-zero, and every needle is in the output
fails_naming() {
  local name="$1" needle
  shift
  if [ "$STATUS" -eq 0 ]; then echo "FAIL: ${name}: passed"; FAILED=1; return; fi
  for needle in "$@"; do
    grep -qF -- "$needle" <<< "$OUT" || { echo "FAIL: ${name}: no '${needle}' in: $OUT"; FAILED=1; return; }
  done
  echo "PASS: ${name}"
}

run ""
passes "a PR needs no Secrets"
run "" ENVIRONMENT=test
fails_naming "test without the pgBackRest Secret fails" "sdg-test-postgres-pgbackrest (key s3.conf)"
run "sdg-test-postgres-pgbackrest/s3.conf" ENVIRONMENT=test
passes "test with the pgBackRest Secret passes"
run "sdg-test-postgres-pgbackrest/s3.conf $ALL_TLS" ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true
passes "custom TLS with both Secrets passes"
run "sdg-test-postgres-pgbackrest/s3.conf sdg-test-postgres-tls/ca.crt sdg-test-postgres-tls/tls.crt sdg-test-postgres-tls/tls.key" \
  ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true
fails_naming "custom TLS without the replication Secret fails, naming each key" \
  "sdg-test-postgres-replication-tls (key ca.crt)" "sdg-test-postgres-replication-tls (key tls.key)"
run "sdg-test-postgres-pgbackrest/s3.conf ${ALL_TLS/sdg-test-postgres-tls\/tls.key/}" ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true
fails_naming "a server Secret without tls.key fails" "sdg-test-postgres-tls (key tls.key)"
run "sdg-test-postgres-pgbackrest/s3.conf $ALL_TLS $ALL_TUNNEL" ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true DR_ENABLED=true
passes "DR with every Secret passes"
run "sdg-test-postgres-pgbackrest/s3.conf $ALL_TLS ${ALL_TUNNEL/sdg-test-pg-tunnel-tls\/client.key/}" \
  ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true DR_ENABLED=true
fails_naming "DR without the tunnel's client.key fails" "sdg-test-pg-tunnel-tls (key client.key)"
run "" ENVIRONMENT=test POSTGRES_CUSTOM_TLS=true DR_ENABLED=true
fails_naming "every missing Secret is reported, not just the first" "postgres-pgbackrest" "postgres-tls (key ca.crt)" \
  "postgres-replication-tls (key tls.key)" "pg-tunnel-tls (key server.crt)"
OUT="$(env -i PATH="$STUB_DIR:$PATH" "$SCRIPT" 2>&1)"
STATUS=$?
fails_naming "a missing release fails" "release is required"

exit "$FAILED"
