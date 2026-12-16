#!/usr/bin/env bash
# GitHub environments, secrets and variables for the deploy workflows:
#   repository (pull requests): variables OC_NAMESPACE=<plate>-dev, OC_SERVER; secret OC_TOKEN
#   test: variable OC_NAMESPACE=<plate>-test; secret OC_TOKEN
#   prod: variable OC_NAMESPACE=<plate>-prod; secret OC_TOKEN; required reviewers from --reviewers
#   tools (--observability): variable OC_NAMESPACE=<plate>-tools; secret OC_TOKEN, for the
#     Observability workflow (ADR 0001); KEYCLOAK_ISSUER_URL and GRAFANA_OIDC_CLIENT_ID are checked
#   prod-resign: no reviewers; variable OC_NAMESPACE=<plate>-prod; secret OC_TOKEN_SHARED_UI, for the
#     Shared UI Re-sign workflow (KTD9)
# Deployment branches and tags: test and prod-resign deploy from main only, prod from main and v* tags.
# OC_TOKEN and OC_TOKEN_SHARED_UI are piped from the `github-actions-token` and `shared-ui-resign-token`
# Secrets made by setup-openshift.sh straight into `gh secret set`; secret values are never printed or saved.
# Shared UI signing (docs/runbooks/shared-ui-signing.md) is only checked: SHARED_UI_SIGNING_KEY and
# SHARED_UI_SIGNING_KEY_ID (test, prod, prod-resign), SHARED_UI_SIGNING_KEY_PR and SHARED_UI_SIGNING_KEY_ID_PR
# (repository).  SHARED_UI_FLOOR_TEST and SHARED_UI_FLOOR_PROD are set to 0 when unset and never changed.
# KEYCLOAK_ISSUER_URL, KEYCLOAK_CLIENT_ID and KEYCLOAK_CONSOLE_CLIENT_ID (per scope), CONSOLE_ALLOWED_RANGES and
# PGBACKREST_S3_ENDPOINT/PGBACKREST_S3_BUCKET (prod) are only checked: they are the team's to choose, so a missing one is
# reported with the command that sets it.  So is the <release>-postgres-pgbackrest Secret in test and prod (the backups'
# cipher passphrases and S3 keys, docs/runbooks/database-backup-restore.md), which only a person creates, from Vault.
#
# GoldDR (SDG-801; scripts/setup-environments-dr.sh): --cluster golddr, with an oc login on GoldDR, sets up test-dr,
# prod-dr, prod-dr-resign and GoldDR's half of the -failover and -dr-monitor environments, and never touches the
# repository OC_SERVER or Gold's environments. --dr on Gold adds Gold's half and checks the marker's keys.
#
# Uses your own `gh` (repo admin) and `oc` logins.  Without --apply it checks the
# setup and exits non-zero if anything is missing; it confirms secrets exist but
# can't verify their values.  --apply makes the changes.  Without --plate, the
# plate comes from existing OC_NAMESPACE variables.  Safe to re-run: secrets that
# are already set are never overwritten.
#
# Usage: scripts/setup-environments.sh [--plate abc123] [--reviewers user,org/team] [--repo OWNER/NAME]
#                                      [--observability] [--cluster gold|golddr] [--dr] [--apply]
set -euo pipefail

APPLY=false
OBSERVABILITY=false
PLATE=""
REVIEWERS=""
REPO=""
CLUSTER=gold
DR=false
while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=true ;;
    --cluster) CLUSTER="${2:-}"; shift ;;
    --dr) DR=true ;;
    --plate) PLATE="${2:-}"; shift ;;
    --reviewers) REVIEWERS="${2:-}"; shift ;;
    --repo) REPO="${2:-}"; shift ;;
    --observability) OBSERVABILITY=true ;;
    -h|--help) sed -n '2,31p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done
[ -n "$REPO" ] || REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
get_var() { # <scope: repo|test|prod|tools|prod-resign> <name>; empty if unset
  local args=(); [ "$1" = repo ] || args=(--env "$1")
  gh variable get "$2" -R "$REPO" ${args[@]+"${args[@]}"} 2>/dev/null || true
}
# No --plate: use the plate from existing OC_NAMESPACE variables, which must agree
if [ -z "$PLATE" ]; then
  found=""
  for scope in repo test prod tools prod-resign; do
    v="$(get_var "$scope" OC_NAMESPACE)"
    v="${v%-dev}"; v="${v%-test}"; v="${v%-prod}"; v="${v%-tools}"
    [ -n "$v" ] || continue
    if [ -n "$found" ] && [ "$v" != "$found" ]; then
      echo "OC_NAMESPACE variables disagree (${found} vs ${v}); pass --plate abc123." >&2
      exit 1
    fi
    found="$v"
  done
  if [ -n "$found" ]; then
    PLATE="$found"
    echo "Licence plate: ${PLATE} (from OC_NAMESPACE variables)"
  else
    read -rp "Licence plate (e.g. abc123): " PLATE
  fi
fi
[[ "$PLATE" =~ ^[a-z0-9]+$ ]] || { echo "Invalid licence plate: '${PLATE}'" >&2; exit 1; }
if [ "$(gh api "repos/${REPO}" --jq .permissions.admin)" != true ]; then
  echo "You need admin rights on ${REPO} to manage environments and secrets; ask a repo admin to run this." >&2
  exit 1
fi
if ! oc whoami >/dev/null 2>&1; then
  echo "Not logged in to OpenShift; run the login command from the console first." >&2
  exit 1
fi
SERVER="$(oc whoami --show-server)"
echo "Repository: ${REPO}, OpenShift: ${SERVER}"
[[ "$CLUSTER" =~ ^(gold|golddr)$ ]] || { echo "--cluster must be gold or golddr, got '${CLUSTER}'" >&2; exit 1; }

CHANGES=0
MISSING=0
# status <item> <ok|change> [details]; counts each change
status() {
  if [ "$2" = ok ]; then echo "  $1: ok${3:+ ($3)}"; return; fi
  CHANGES=$((CHANGES + 1))
  if [ "$APPLY" = true ]; then echo "  $1: changed${3:+ ($3)}"
  else echo "  $1: would change${3:+ ($3)}"; fi
}
# Verdict; a preview exits 1 when anything needs changing, so it works as a check
summary() {
  if [ "$MISSING" -gt 0 ]; then
    echo "${MISSING} item(s) to fix by hand (above)."
    [ "$APPLY" = false ] || { echo "Done: ${CHANGES} changed."; exit 1; }
    [ "$CHANGES" -gt 0 ] || exit 1
  fi
  if [ "$APPLY" = true ]; then echo "Done: ${CHANGES} changed."
  elif [ "$CHANGES" -eq 0 ]; then echo "All set: nothing to change."
  else echo "${CHANGES} to change; re-run with --apply to make these changes."; exit 1; fi
}

has_secret() { # <scope> <name>
  local args=(); [ "$1" = repo ] || args=(--env "$1")
  gh secret list -R "$REPO" ${args[@]+"${args[@]}"} --json name --jq '.[].name' 2>/dev/null | grep -qx "$2"
}
namespace() { if [ "$1" = repo ]; then echo "${PLATE}-dev"; else echo "${PLATE}-$1"; fi; }

#
# Secret values are never printed, kept in variables or written to disk: each
# one is piped from its source (oc) straight into `gh secret set` on
# stdin, which stops on any failure (pipefail).  Previews name the secret only.  Don't add `set -x` here.
# secret <scope: repo|test|prod|tools|prod-resign> <name: OC_TOKEN|OC_TOKEN_SHARED_UI> <namespace> [token Secret]
secret() {
  local scope="$1" name="$2" ns="$3" from="${4:-github-actions-token}" args=()
  [ "$scope" = repo ] || args=(--env "$scope")
  if has_secret "$scope" "$name"; then
    echo "  ${name} for ${scope}: ok (already set)"
    # Values can't be read back. A token from another namespace fails the deploy with
    # "cannot create resource serviceaccounts/token ... in the namespace <ns>": delete the secret and re-run.
    [ "$scope" != tools ] || echo "  note: if the Observability deploy can't log in to ${ns}, OC_TOKEN for tools holds another namespace's token; gh secret delete OC_TOKEN -R ${REPO} --env tools, then re-run with --apply"
    return
  fi
  CHANGES=$((CHANGES + 1))
  if [ "$APPLY" = false ]; then
    echo "  ${name} for ${scope}: would set"
    return
  fi
  # Count the token's bytes only, so an empty one fails before anything is set
  if [ "$(oc get secret "$from" -n "$ns" -o jsonpath='{.data.token}' | wc -c)" -eq 0 ]; then
    echo "  ${name} for ${scope}: the token Secret in ${ns} has no token yet; re-run shortly" >&2
    exit 1
  fi
  oc get secret "$from" -n "$ns" -o jsonpath='{.data.token}' | base64 -d \
    | gh secret set "$name" -R "$REPO" ${args[@]+"${args[@]}"} >/dev/null
  echo "  ${name} for ${scope}: set"
}
# deployment_refs, prod_resign and shared_ui_signing
# shellcheck source=scripts/setup-environments-shared-ui.sh
. "$(dirname "$0")/setup-environments-shared-ui.sh"
SCOPES=(repo test prod)
ENVIRONMENTS=(test prod prod-resign)
if [ "$OBSERVABILITY" = true ]; then SCOPES+=(tools); ENVIRONMENTS+=(tools); fi
# golddr_setup, gold_dr_setup and check_cluster (the login must be on --cluster's cluster)
# shellcheck source=scripts/setup-environments-dr.sh
. "$(dirname "$0")/setup-environments-dr.sh"
check_cluster "$CLUSTER"
if [ "$CLUSTER" = golddr ]; then
  golddr_setup
  summary
  exit 0
fi

# Tokens come from setup-openshift.sh; check before changing anything
for scope in "${SCOPES[@]}"; do
  ns="$(namespace "$scope")"
  if ! has_secret "$scope" OC_TOKEN && ! oc get secret github-actions-token -n "$ns" >/dev/null 2>&1; then
    echo "No github-actions-token Secret in ${ns} (or no access to it); run scripts/setup-openshift.sh$([ "$OBSERVABILITY" = false ] || echo " --observability") --apply first." >&2
    [ "$APPLY" = false ] || exit 1
  fi
done
if ! has_secret prod-resign OC_TOKEN_SHARED_UI && ! oc get secret shared-ui-resign-token -n "${PLATE}-prod" >/dev/null 2>&1; then
  echo "No shared-ui-resign-token Secret in ${PLATE}-prod (or no access to it); run scripts/setup-openshift.sh --apply first." >&2
  [ "$APPLY" = false ] || exit 1
fi

# 1. Environments, with PROD reviewers when given
reviewer_ids() {
  local r
  for r in ${REVIEWERS//,/ }; do
    if [[ "$r" == */* ]]; then
      gh api "orgs/${r%%/*}/teams/${r#*/}" --jq '{type: "Team", id}'
    else
      gh api "users/${r}" --jq '{type: "User", id}'
    fi
  done | jq -sc 'sort_by(.type, .id)'
}
wanted="$( [ -z "$REVIEWERS" ] || reviewer_ids )"
prod_env=""
for env in "${ENVIRONMENTS[@]}"; do
  if ! current="$(gh api "repos/${REPO}/environments/${env}" 2>/dev/null)"; then
    body='{}'
    [ "$env" = prod ] && [ -n "$wanted" ] && body="$(jq -nc --argjson r "$wanted" '{reviewers: $r}')"
    status "environment ${env}" change "create$([ "$body" = '{}' ] || echo ", reviewers ${REVIEWERS}")"
    [ "$APPLY" = false ] || gh api -X PUT "repos/${REPO}/environments/${env}" --input - <<< "$body" >/dev/null
  elif [ "$env" = prod ] && [ -n "$wanted" ]; then
    have="$(jq -c '[.protection_rules[] | select(.type == "required_reviewers") | .reviewers[]
      | {type, id: .reviewer.id}] | sort_by(.type, .id)' <<< "$current")"
    if [ "$have" = "$wanted" ]; then
      status "environment prod reviewers" ok
    else
      status "environment prod reviewers" change "set to ${REVIEWERS}"
      # Keep the existing wait timer and deployment branch policy
      body="$(jq -c --argjson r "$wanted" '{reviewers: $r, deployment_branch_policy,
        wait_timer: ([.protection_rules[] | select(.type == "wait_timer") | .wait_timer][0] // 0)}' <<< "$current")"
      [ "$APPLY" = false ] || gh api -X PUT "repos/${REPO}/environments/prod" --input - <<< "$body" >/dev/null
    fi
  else
    status "environment ${env}" ok
    [ "$env" != prod ] || prod_env="$current"
  fi
done
# No --reviewers: report the current ones; none isn't counted as a change
if [ -n "$prod_env" ]; then
  names="$(jq -r --arg org "${REPO%%/*}" '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]
    | if .type == "Team" then "\($org)/\(.reviewer.slug)" else .reviewer.login end] | join(",")' <<< "$prod_env")"
  [ -n "$names" ] || names="none; PROD deploys won't wait for approval"
  status "environment prod reviewers" ok "$names"
fi

# 2. Deployment branches and tags (R6, KTD9)
deployment_refs

# 3. Variables, secrets (only when missing)
for scope in "${SCOPES[@]}"; do
  ns="$(namespace "$scope")"
  have="$(get_var "$scope" OC_NAMESPACE)"
  if [ "$have" = "$ns" ]; then
    status "OC_NAMESPACE variable for ${scope}" ok "$ns"
  else
    status "OC_NAMESPACE variable for ${scope}" change "${have:-unset} -> ${ns}"
    args=(); [ "$scope" = repo ] || args=(--env "$scope")
    [ "$APPLY" = false ] || gh variable set OC_NAMESPACE -R "$REPO" ${args[@]+"${args[@]}"} --body "$ns" >/dev/null
  fi
  # Older setups kept OC_NAMESPACE as a secret; workflows now read the variable
  if has_secret "$scope" OC_NAMESPACE; then
    echo "  note: old OC_NAMESPACE secret for ${scope} is no longer used; delete it when you like"
  fi
  if has_secret "$scope" DB_PASSWORD; then
    echo "  note: DB_PASSWORD for ${scope} is no longer used (PGO generates the database password); delete it when you like"
  fi
  secret "$scope" OC_TOKEN "$ns"
  # Keycloak client settings (portal-api and console-api: scripts/deploy-values.sh; Grafana: observability.yml); set by the team,
  # never generated. The tools environment also reads repository variables, so either place counts.
  names=(KEYCLOAK_ISSUER_URL KEYCLOAK_CLIENT_ID KEYCLOAK_CONSOLE_CLIENT_ID)
  [ "$scope" != tools ] || names=(KEYCLOAK_ISSUER_URL GRAFANA_OIDC_CLIENT_ID)
  # The networks that may reach PROD's console host (SDG-786); its deploy fails without them.
  [ "$scope" != prod ] || names+=(CONSOLE_ALLOWED_RANGES)
  # PROD's off-cluster backup bucket (SDG-758); its deploy fails without them. Optional for test.
  [ "$scope" != prod ] || names+=(PGBACKREST_S3_ENDPOINT PGBACKREST_S3_BUCKET)
  for name in "${names[@]}"; do
    if [ -n "$(get_var "$scope" "$name")" ] || { [ "$scope" = tools ] && [ -n "$(get_var repo "$name")" ]; }; then
      echo "  ${name} variable for ${scope}: ok"
    else
      MISSING=$((MISSING + 1))
      echo "  ${name} variable for ${scope}: missing; set it with gh variable set ${name} -R ${REPO}$([ "$scope" = repo ] || echo " --env ${scope}") --body <value>"
    fi
  done
  # Encrypted backups (SDG-758): the deploy stops without this Secret. Checked only; never created or read here.
  if [ "$scope" = test ] || [ "$scope" = prod ]; then
    pgbackrest="${REPO#*/}-${scope}-postgres-pgbackrest"
    if [ -n "$(oc get secret "$pgbackrest" -n "$ns" -o jsonpath='{.data.s3\.conf}' 2>/dev/null)" ]; then
      echo "  secret/${pgbackrest} in ${ns}: ok"
    else
      MISSING=$((MISSING + 1))
      echo "  secret/${pgbackrest} in ${ns}: missing; create it from Vault (docs/runbooks/database-backup-restore.md, First-time setup)"
    fi
  fi
done
have="$(gh variable get OC_SERVER -R "$REPO" 2>/dev/null || true)"
if [ "$have" = "$SERVER" ]; then
  status "OC_SERVER variable for repo" ok
else
  status "OC_SERVER variable for repo" change "${have:-unset} -> ${SERVER}"
  [ "$APPLY" = false ] || gh variable set OC_SERVER -R "$REPO" --body "$SERVER" >/dev/null
fi

# 4. prod-resign, then 5. the shared-ui signing keys and floors (KTD8, KTD9)
prod_resign
shared_ui_signing
[ "$DR" = false ] || gold_dr_setup
summary
