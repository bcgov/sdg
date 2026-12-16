# Helpers shared by scripts/deploy-values.test.sh and scripts/deploy-values-dr.test.sh. Sourced, not run: it sets SCRIPT,
# FAILED, a temporary loaders lock (removed on exit) and the functions below.
# shellcheck shell=bash
# shellcheck disable=SC2034 # FAILED, INTEGRITY_* and write_lock's output are read by the scripts that source this

SCRIPT="$(dirname "${BASH_SOURCE[0]}")/deploy-values.sh"
FAILED=0

# The committed lock has only the dev keyset until a person generates pr, test and prod (U7), so the tests use their own.
LOCK_DIR="$(mktemp -d)"
trap 'rm -rf "$LOCK_DIR"' EXIT
INTEGRITY_PR="sha384-$(printf 'p%.0s' {1..64})"
INTEGRITY_TEST="sha384-$(printf 't%.0s' {1..64})"
INTEGRITY_PROD="sha384-$(printf 'P%.0s' {1..63})/"
# write_lock <file> <pr integrity>: a loaders.lock.json for the three deployed keysets
write_lock() {
  printf '{ "pr": { "integrity": "%s" }, "test": { "integrity": "%s" }, "prod": { "integrity": "%s" } }\n' \
    "$2" "$INTEGRITY_TEST" "$INTEGRITY_PROD" > "$1"
}
write_lock "$LOCK_DIR/loaders.lock.json" "$INTEGRITY_PR"

# PR defaults; each case overrides what it tests
base_env() {
  export TARGET=12 TAG=0123abc REPOSITORY=Acme/sdg ENVIRONMENT='' VAULT_SECRET_PATH='' CONSOLE_VAULT_SECRET_PATH='' OBSERVABILITY=''
  export MAINTENANCE_MODE='' CONSOLE_ALLOWED_RANGES=''
  export PGBACKREST_S3_ENDPOINT='' PGBACKREST_S3_BUCKET='' PGBACKREST_S3_REGION='' PGBACKREST_S3_PATH=''
  export SITE='' ROLE='' DR_ENABLED='' DR_PEER_ADDRESS='' DR_PEER_PORT='' POSTGRES_CUSTOM_TLS='' DR_STATE_PUBLIC_KEYS=''
  export DR_GENERATION='' DR_REPO2='' IMAGE_DIGESTS=''
  export OC_NAMESPACE=d62e77-dev OC_SERVER=https://api.gold.devops.gov.bc.ca:6443
  export KEYCLOAK_ISSUER_URL=https://dev.loginproxy.gov.bc.ca/auth/realms/standard KEYCLOAK_CLIENT_ID=sdg-1234
  export KEYCLOAK_CONSOLE_CLIENT_ID=sdg-console-5678
  export LOADERS_LOCK="$LOCK_DIR/loaders.lock.json"
}

# prod_env: base_env plus what a prod deploy requires
prod_env() {
  base_env
  export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
  export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
}

# expect <name> <haystack> <needle>
expect() {
  if grep -qxF -- "$3" <<< "$2"; then echo "PASS: $1"
  else echo "FAIL: $1: no line '$3' in:"; echo "    ${2//$'\n'/$'\n'    }"; FAILED=1; fi
}

# fails_naming <name> <needle>: `values` with the current environment must exit non-zero and say <needle>
fails_naming() {
  local out
  if out="$("$SCRIPT" values 2>&1)"; then echo "FAIL: $1: accepted"; FAILED=1
  elif grep -qF -- "$2" <<< "$out"; then echo "PASS: $1"
  else echo "FAIL: $1: error does not name $2: $out"; FAILED=1; fi
}

# rejects <name> <var> <value>: the script must exit non-zero and name the variable
rejects() {
  base_env
  export "$2=$3"
  fails_naming "$1" "$2"
}

# block <top-level key> <values>: that key's block
block() { sed -n "/^$1:/,/^[a-z]/p" <<< "$2"; }
