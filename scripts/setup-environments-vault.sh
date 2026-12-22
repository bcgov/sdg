# shellcheck shell=bash
# Sourced by setup-environments.sh, not run on its own: checks that the Vault secrets each deploy reads exist, with
# the keys the apps need (DEVELOPER.md, Vault; docs/runbooks/openfga-cutover.md, step 1).  Uses that script's PLATE
# and MISSING and its get_var function.  Only checked, never written: a person creates these secrets.
#
# Each scope's paths follow scripts/deploy-values.sh: <plate>-nonprod for pull requests and test, <plate>-prod for
# prod, unless the scope sets VAULT_SECRET_PATH, CONSOLE_VAULT_SECRET_PATH or OPENFGA_VAULT_SECRET_PATH.  Key values
# are never read into a variable or printed: `vault kv get -field` goes straight to /dev/null and only its exit status
# is used.  Needs `vault` logged in to the team's Vault namespace (VAULT_ADDR and VAULT_NAMESPACE set); without it the
# check is skipped with a note, not counted as missing.

# The keys each Vault secret must hold.
vault_keys() { # <portal-api|console-api|openfga>
  case "$1" in
    portal-api | console-api) echo "SESSION_SECRET KEYCLOAK_CLIENT_SECRET" ;;
    openfga) echo "OPENFGA_PRESHARED_KEY" ;;
  esac
}

# The Vault path <scope>'s deploy reads for <app>, as scripts/deploy-values.sh resolves it.
vault_path() { # <scope: repo|test|prod> <portal-api|console-api|openfga>
  local role="${PLATE}-nonprod" var
  [ "$1" != prod ] || role="${PLATE}-prod"
  case "$2" in
    portal-api) var=VAULT_SECRET_PATH ;;
    console-api) var=CONSOLE_VAULT_SECRET_PATH ;;
    openfga) var=OPENFGA_VAULT_SECRET_PATH ;;
  esac
  local override
  override="$(get_var "$1" "$var")"
  echo "${override:-${role}/$2}"
}

# Reports a path's missing keys; the path's first segment is the KV mount, the rest the secret's path in it.
vault_check_path() { # <path> <keys...>
  local path="$1" mount="${1%%/*}" secret="${1#*/}" missing=()
  shift
  for key in "$@"; do
    vault kv get -mount="$mount" -field="$key" "$secret" >/dev/null 2>&1 || missing+=("$key")
  done
  if [ "${#missing[@]}" -eq 0 ]; then
    echo "  vault ${path}: ok ($*)"
  else
    MISSING=$((MISSING + 1))
    echo "  vault ${path}: missing ${missing[*]}; write it with vault kv patch -mount=${mount} ${secret} <KEY>=- (or kv put for a new secret; DEVELOPER.md, Vault)"
  fi
}

vault_secrets() {
  local paths=() seen=" " scope app path
  for scope in repo test prod; do
    for app in portal-api console-api openfga; do
      path="$(vault_path "$scope" "$app")"
      [[ "$seen" == *" ${path} "* ]] && continue
      seen+="${path} "
      paths+=("${path}|${app}")
    done
  done
  if ! command -v vault >/dev/null 2>&1 || ! vault token lookup >/dev/null 2>&1; then
    echo "  note: Vault not checked (no vault CLI or not logged in). To check, run with VAULT_ADDR=https://vault.developer.gov.bc.ca"
    echo "        and VAULT_NAMESPACE=<vault namespace> after vault login -method=oidc. Paths the deploys read:"
    for entry in "${paths[@]}"; do
      read -ra keys <<< "$(vault_keys "${entry#*|}")"
      echo "          ${entry%|*} (${keys[*]})"
    done
    return
  fi
  for entry in "${paths[@]}"; do
    read -ra keys <<< "$(vault_keys "${entry#*|}")"
    vault_check_path "${entry%|*}" "${keys[@]}"
  done
}
