#!/usr/bin/env bash
# Grants console admin in the local compose stack (R21): runs core-api's bootstrap command (dist/grant-admin.js, the
# same one operators run in a core-api pod) in the running core-api container. Sign in to the console once first
# (https://console.sdg.localhost; you are refused), run this, then sign in again.
#
#   pnpm stack:grant-admin                              # the only console principal, when there is exactly one
#   pnpm stack:grant-admin --email you@gov.bc.ca        # a named one
#   pnpm stack:grant-admin --list                       # who has signed in to the console, and who holds admin
#
# --operator defaults to your git user name (else $USER) and --reason to "local development"; any other arguments go to
# the command as given (`--help` lists them). ENGINE=docker uses Docker instead of Podman.
set -euo pipefail

cd "$(dirname "$0")/.."

ENGINE="${ENGINE:-$(command -v podman >/dev/null && echo podman || echo docker)}"

grant_admin() {
  "$ENGINE" compose exec -T core-api sh -c 'cd apps/core-api && exec node dist/grant-admin.js "$@"' grant-admin "$@"
}

has_arg() {
  local wanted=$1
  shift
  for arg in "$@"; do
    if [[ $arg == "$wanted" || $arg == "$wanted="* ]]; then return 0; fi
  done
  return 1
}

if has_arg --list "$@" || has_arg --help "$@" || has_arg -h "$@"; then
  grant_admin "$@"
  exit
fi

args=("$@")
if ! has_arg --operator "$@"; then
  operator="$(git config user.name 2>/dev/null || true)"
  args+=(--operator "${operator:-${USER:-local}}")
fi
if ! has_arg --reason "$@"; then
  args+=(--reason 'local development')
fi

if ! has_arg --email "$@"; then
  # The list's rows start with a principal id; its second column is the email.
  rows="$(grant_admin --list | grep -E '^[0-9a-f]{8}-' || true)"
  count="$(printf '%s' "$rows" | grep -c . || true)"
  if [[ $count -ne 1 ]]; then
    echo "dev-grant-admin: ${count} console principals have signed in, so pass --email <email> (or sign in to the console first when there are none):" >&2
    if [[ -n $rows ]]; then printf '%s\n' "$rows" >&2; fi
    exit 1
  fi
  email="$(printf '%s' "$rows" | cut -f2)"
  if [[ -z $email ]]; then
    echo "dev-grant-admin: the only console principal has no email; grant-admin names people by email" >&2
    exit 1
  fi
  args+=(--email "$email")
fi

grant_admin "${args[@]}"
