# shellcheck shell=bash disable=SC2153 # SERVER and the rest come from setup-environments.sh
# Sourced by setup-environments.sh, not run on its own: the GoldDR warm standby's GitHub environments (SDG-801, KTD9).
# Uses that script's REPO, PLATE, SERVER, APPLY, CHANGES and MISSING and its status, get_var, has_secret, secret, fix,
# env_refs and signing functions.
#
# --cluster golddr (logged in to GoldDR) sets up, with GoldDR's tokens:
#   test-dr, prod-dr   GoldDR's deploys: environment-level OC_NAMESPACE and OC_SERVER, OC_TOKEN, and the counterpart's
#                      deploy variables (copied from test or prod); no reviewers, the counterpart's refs
#   prod-dr-resign     GoldDR's shared-ui re-signer: OC_NAMESPACE, OC_SERVER and OC_TOKEN_SHARED_UI only
#   <target>-failover, <target>-dr-monitor  their GoldDR halves: OC_SERVER_GOLDDR and OC_TOKEN_GOLDDR, and for
#                      <target>-failover, which deploys during promote and failback, the deploy variables and
#                      DR_PEER_ADDRESS_GOLDDR and DR_PEER_PORT_GOLDDR (copied from <target>-dr)
# --dr on Gold sets up the Gold halves (OC_SERVER_GOLD, OC_TOKEN_GOLD, and DR_PEER_ADDRESS_GOLD and DR_PEER_PORT_GOLD
# copied from <target>), prod-failover's reviewers (prod's) and checks
# the marker's keys. Both report, as missing until a person provides them, the peer F5 variables, the Postgres TLS and
# tunnel Secrets, GoldDR's pgBackRest Secret, the signing keys and the marker keys.

# check_cluster and release_of
# shellcheck source=scripts/setup-openshift-dr.sh
. "$(dirname "${BASH_SOURCE[0]}")/setup-openshift-dr.sh"

# Variables a GoldDR deploy reads, the same as its counterpart's (scripts/deploy-values.sh)
MIRRORED=(KEYCLOAK_ISSUER_URL KEYCLOAK_CLIENT_ID KEYCLOAK_CONSOLE_CLIENT_ID VAULT_SECRET_PATH CONSOLE_VAULT_SECRET_PATH
  CONSOLE_ALLOWED_RANGES MAINTENANCE_MODE PGBACKREST_S3_ENDPOINT PGBACKREST_S3_BUCKET PGBACKREST_S3_REGION
  PGBACKREST_S3_PATH DR_ENABLED POSTGRES_CUSTOM_TLS)

# set_var <env> <name> <value> [label]: set an environment variable; label replaces the value in the output
set_var() {
  local have
  have="$(get_var "$1" "$2")"
  if [ "$have" = "$3" ]; then status "$2 variable for $1" ok "${4:-$3}"; return; fi
  status "$2 variable for $1" change "${4:-${have:-unset} -> $3}"
  [ "$APPLY" = false ] || gh variable set "$2" -R "$REPO" --env "$1" --body "$3" >/dev/null
}

# ensure_env <env> [reviewers JSON]: create it (with those reviewers), then its deployment refs
ensure_env() {
  local env="$1" want="${2:-}" current have body label=''
  if ! current="$(gh api "repos/${REPO}/environments/${env}" 2>/dev/null)"; then
    body='{}'
    if [ -n "$want" ]; then
      body="$(jq -nc --argjson r "$want" '{reviewers: $r}')"
      label=", with prod's reviewers"
    fi
    status "environment ${env}" change "create${label}"
    [ "$APPLY" = false ] || gh api -X PUT "repos/${REPO}/environments/${env}" --input - <<< "$body" >/dev/null
  elif [ -n "$want" ]; then
    have="$(jq -c '[.protection_rules[] | select(.type == "required_reviewers") | .reviewers[]
      | {type, id: .reviewer.id}] | sort_by(.type, .id)' <<< "$current")"
    if [ "$have" = "$want" ]; then status "environment ${env} reviewers" ok "prod's"
    else
      status "environment ${env} reviewers" change "set to prod's"
      body="$(jq -c --argjson r "$want" '{reviewers: $r, deployment_branch_policy,
        wait_timer: ([.protection_rules[] | select(.type == "wait_timer") | .wait_timer][0] // 0)}' <<< "$current")"
      [ "$APPLY" = false ] || gh api -X PUT "repos/${REPO}/environments/${env}" --input - <<< "$body" >/dev/null
    fi
  else
    status "environment ${env}" ok
  fi
  env_refs "$env"
}

# prod_reviewers: the prod environment's required reviewers, as an environment PUT takes them (Q6)
prod_reviewers() {
  gh api "repos/${REPO}/environments/prod" 2>/dev/null | jq -c '[.protection_rules[]? | select(.type == "required_reviewers")
    | .reviewers[] | {type, id: .reviewer.id}] | sort_by(.type, .id)'
}

# need_var <env> <name> <hint>: a variable only a person can set
need_var() {
  if [ -n "$(get_var "$1" "$2")" ]; then echo "  $2 variable for $1: ok"
  else fix "$2 variable for $1: missing; $3: gh variable set $2 -R ${REPO} --env $1 --body <value>"; fi
}
# need_secret <env> <name> <hint>
need_secret() {
  if has_secret "$1" "$2"; then echo "  $2 secret for $1: ok (already set)"
  else fix "$2 secret for $1: missing; $3: gh secret set $2 -R ${REPO} --env $1 < <file>"; fi
}

# cluster_secrets <namespace>: the Secrets a DR deploy needs that a person creates (scripts/deploy-preflight.sh); only
# a public key of each is read, never a private one
cluster_secrets() {
  local ns="$1" release name key
  release="$(release_of "$ns")"
  for name in postgres-tls:ca.crt postgres-replication-tls:ca.crt pg-tunnel-tls:server.crt; do
    key="${name#*:}" name="${release}-${name%%:*}"
    if [ -n "$(oc get secret "$name" -n "$ns" -o jsonpath="{.data.${key//./\\.}}" 2>/dev/null)" ]; then
      echo "  secret/${name} in ${ns}: ok"
    else
      fix "secret/${name} in ${ns}: missing; create it from the target's CA (docs/runbooks/database-backup-restore.md)"
    fi
  done
}

# copy_var <from env> <name> <to env> [to name]: an environment variable copied, when the source has it
copy_var() {
  local value
  value="$(get_var "$1" "$2")"
  [ -z "$value" ] || set_var "$3" "${4:-$2}" "$value" "copy from $1"
}

# dr_halves <cluster suffix: GOLD|GOLDDR>: this cluster's half of the failover and monitor environments
dr_halves() {
  local half="$1" target env name peer reviewers=''
  for target in test prod; do
    [ "$target" != prod ] || reviewers="$(prod_reviewers)"
    if [ "$target" = prod ] && [ "$reviewers" = '[]' ]; then
      fix "environment prod-failover: prod has no reviewers to copy; give prod its reviewers first (--reviewers)"
    fi
    ensure_env "${target}-failover" "$([ "$target" = test ] || echo "$reviewers")"
    ensure_env "${target}-dr-monitor"
    for env in "${target}-failover" "${target}-dr-monitor"; do
      set_var "$env" OC_NAMESPACE "${PLATE}-${target}"
      set_var "$env" "OC_SERVER_${half}" "$SERVER"
    done
    secret "${target}-failover" "OC_TOKEN_${half}" "${PLATE}-${target}"
    # The failover runs deploy (scripts/dr-run-steps.sh): the target's deploy variables and this site's peer address
    for name in "${MIRRORED[@]}"; do copy_var "$target" "$name" "${target}-failover"; done
    peer="$([ "$half" = GOLD ] && echo "$target" || echo "${target}-dr")"
    copy_var "$peer" DR_PEER_ADDRESS "${target}-failover" "DR_PEER_ADDRESS_${half}"
    copy_var "$peer" DR_PEER_PORT "${target}-failover" "DR_PEER_PORT_${half}"
    secret "${target}-dr-monitor" "OC_TOKEN_${half}" "${PLATE}-${target}" dr-monitor-token
  done
}

# golddr_setup: everything --cluster golddr manages; the repository OC_SERVER and Gold's environments stay untouched
golddr_setup() {
  local target env ns name value pgbackrest
  for target in test prod; do
    env="${target}-dr" ns="${PLATE}-${target}"
    ensure_env "$env"
    set_var "$env" OC_NAMESPACE "$ns"
    set_var "$env" OC_SERVER "$SERVER"
    secret "$env" OC_TOKEN "$ns"
    for name in "${MIRRORED[@]}"; do
      value="$(get_var "$target" "$name")"
      [ -z "$value" ] || set_var "$env" "$name" "$value" "copy from ${target}"
    done
    need_var "$env" DR_PEER_ADDRESS "Gold's F5 address for the claim (docs/runbooks/database-backup-restore.md)"
    need_var "$env" DR_PEER_PORT "the port Porter gave the claim"
    signing "$env" "$target" SHARED_UI_SIGNING_KEY SHARED_UI_SIGNING_KEY_ID
    cluster_secrets "$ns"
    pgbackrest="$(release_of "$ns")-postgres-pgbackrest"
    if [ -n "$(oc get secret "$pgbackrest" -n "$ns" -o jsonpath='{.metadata.name}' 2>/dev/null)" ]; then
      echo "  secret/${pgbackrest} in ${ns}: ok"
    else
      fix "secret/${pgbackrest} in ${ns}: missing; create it from Vault with Gold's repo2 cipher pass (docs/runbooks/database-backup-restore.md)"
    fi
  done
  ensure_env prod-dr-resign
  set_var prod-dr-resign OC_NAMESPACE "${PLATE}-prod"
  set_var prod-dr-resign OC_SERVER "$SERVER"
  secret prod-dr-resign OC_TOKEN_SHARED_UI "${PLATE}-prod" shared-ui-resign-token
  signing prod-dr-resign prod SHARED_UI_SIGNING_KEY SHARED_UI_SIGNING_KEY_ID
  dr_halves GOLDDR
  echo "  note: register the GoldDR hosts' redirect URIs with Keycloak well before PROD is enabled (DEVELOPER.md)"
}

# gold_dr_setup (--dr on Gold): the Gold halves, Gold's peer variables and Secrets, and the marker's keys
gold_dr_setup() {
  local target name
  dr_halves GOLD
  for target in test prod; do
    need_var "$target" DR_PEER_ADDRESS "GoldDR's F5 address, for failback"
    need_var "$target" DR_PEER_PORT "the port Porter gave GoldDR's claim"
    cluster_secrets "${PLATE}-${target}"
    need_secret "${target}-failover" DR_STATE_SIGNING_KEY "the ${target} marker's P-256 private key (PEM), made offline"
    need_secret "${target}-failover" DR_STATE_DEPLOY_KEY "the ${target} marker's SSH deploy key, made offline"
    name="DR_STATE_PUBLIC_KEYS_$(tr '[:lower:]' '[:upper:]' <<< "$target")"
    if [ -n "$(get_var repo "$name")" ]; then echo "  ${name} variable for repo: ok"
    else fix "${name} variable for repo: missing; the ${target} marker's public key: gh variable set ${name} -R ${REPO} < <public PEM>"; fi
    if gh api "repos/${REPO}/keys" --jq '.[] | select(.read_only == false) | .title' 2>/dev/null | grep -qx "dr-state ${target}"; then
      echo "  deploy key 'dr-state ${target}': ok"
    else
      fix "deploy key 'dr-state ${target}': missing; gh repo deploy-key add <public key> -R ${REPO} --allow-write --title 'dr-state ${target}'"
    fi
  done
}
