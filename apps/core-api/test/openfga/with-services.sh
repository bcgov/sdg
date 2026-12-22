#!/usr/bin/env bash
# Runs a command (core-api's real-OpenFGA suite, `pnpm --filter core-api test:openfga`) with a throwaway OpenFGA and
# Postgres. Each one already named by OPENFGA_TEST_URL + OPENFGA_TEST_KEY or OPENFGA_TEST_DATABASE_URL (CI) is reused;
# each missing one is started here with podman or docker, bound to 127.0.0.1 on a random port, and removed on exit.
# Never compose's development OpenFGA or database: the suite creates stores and drops databases.
set -euo pipefail

# Keep in step with compose.yaml and charts/openfga (OpenFGA) and with the authz job in .github/workflows/analysis.yml.
OPENFGA_IMAGE='docker.io/openfga/openfga:v1.23.1@sha256:f13741663ffebe9ad606fe9f6ed8b38120f55555cf91cdc6e7f322f642517f54'
POSTGRES_IMAGE='docker.io/library/postgres:17@sha256:1b1eb5b6a5814539681da4115da7c68dba070af277f94e0a771b05d3b2ff4b3a'

containers=()
cleanup() {
  if ((${#containers[@]})); then
    "$engine" rm -f "${containers[@]}" >/dev/null || echo "openfga suite: could not remove ${containers[*]}" >&2
  fi
}

random_hex() { od -An -tx1 -N16 /dev/urandom | tr -d ' \n'; }

# The host address of a container port (127.0.0.1:<random>).
host_port() { "$engine" port "$1" "$2/tcp" | head -n 1; }

wait_until() {
  local what=$1
  shift
  for _ in $(seq 1 60); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "openfga suite: ${what} did not become ready within 60 s" >&2
  return 1
}

start_openfga() {
  local name="sdg-openfga-test-$$"
  OPENFGA_TEST_KEY=$(random_hex)
  containers+=("$name")
  # Memory datastore, the preshared key and the settings compose and the chart set (playground and check caches off).
  "$engine" run -d --rm --name "$name" -p 127.0.0.1::8080 \
    -e OPENFGA_AUTHN_METHOD=preshared \
    -e OPENFGA_AUTHN_PRESHARED_KEYS="$OPENFGA_TEST_KEY" \
    -e OPENFGA_PLAYGROUND_ENABLED=false \
    -e OPENFGA_CHECK_QUERY_CACHE_ENABLED=false \
    -e OPENFGA_CHECK_ITERATOR_CACHE_ENABLED=false \
    "$OPENFGA_IMAGE" run >/dev/null
  OPENFGA_TEST_URL="http://$(host_port "$name" 8080)"
  wait_until OpenFGA curl -fsS "${OPENFGA_TEST_URL}/healthz"
  export OPENFGA_TEST_URL OPENFGA_TEST_KEY
}

start_postgres() {
  local name="sdg-openfga-test-pg-$$" password
  password=$(random_hex)
  containers+=("$name")
  "$engine" run -d --rm --name "$name" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" "$POSTGRES_IMAGE" >/dev/null
  # Over TCP: during initdb the server listens on its socket only, then restarts.
  wait_until Postgres "$engine" exec "$name" pg_isready -h 127.0.0.1 -U postgres
  OPENFGA_TEST_DATABASE_URL="postgres://postgres:${password}@$(host_port "$name" 5432)/postgres"
  export OPENFGA_TEST_DATABASE_URL
}

need_openfga=$([[ -n "${OPENFGA_TEST_URL:-}" && -n "${OPENFGA_TEST_KEY:-}" ]] && echo no || echo yes)
need_postgres=$([[ -n "${OPENFGA_TEST_DATABASE_URL:-}" ]] && echo no || echo yes)

if [[ $need_openfga == yes || $need_postgres == yes ]]; then
  engine=$(command -v podman || command -v docker || true)
  if [[ -z $engine ]]; then
    echo 'openfga suite: needs podman or docker, or OPENFGA_TEST_URL, OPENFGA_TEST_KEY and OPENFGA_TEST_DATABASE_URL' >&2
    exit 1
  fi
  trap cleanup EXIT
  if [[ $need_openfga == yes ]]; then start_openfga; fi
  if [[ $need_postgres == yes ]]; then start_postgres; fi
fi

"$@"
