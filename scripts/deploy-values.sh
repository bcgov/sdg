#!/usr/bin/env bash
# Values the deploy workflow passes to charts/sdg (DEVELOPER.md, Workflows), derived from the environment
# so reusable-deploy.yml, charts-test.sh and deploy-values.test.sh share one computation.  No cluster access.
#
#   values   print a values file: images, hosts, Keycloak (portal-api, console-api, core-api), Vault settings and the
#            edge's shared-ui loader integrity, maintenance mode and console ranges, and the off-cluster backup repo
#   outputs  print release=, url=, console_url=, gateway_url= and values_file= lines (for $GITHUB_OUTPUT)
#
# Environment (all validated; anything unexpected fails instead of reaching the YAML):
#   TARGET               PR number, test or prod                 REPOSITORY  owner/name (github.repository)
#   ENVIRONMENT          '' (PRs), test or prod                  TAG         image tag
#   OC_NAMESPACE         <plate>-dev|test|prod|tools             OC_SERVER   https://api.<cluster>.<domain>:6443
#   KEYCLOAK_ISSUER_URL  https:// URL                            KEYCLOAK_CLIENT_ID  the portal client
#   KEYCLOAK_CONSOLE_CLIENT_ID  the console (IDIR) client: console-api signs in with it and core-api accepts its tokens
#   VAULT_SECRET_PATH    optional, portal-api's; default <plate>-nonprod/portal-api (<plate>-prod/portal-api for prod).
#   CONSOLE_VAULT_SECRET_PATH  optional, console-api's; default <plate>-nonprod/console-api (<plate>-prod/console-api for
#                        prod). PRs and test share the nonprod role, so test sets both when its secrets differ.
#   OPENFGA_VAULT_SECRET_PATH  optional, OpenFGA's preshared key, read by openfga and core-api; default
#                        <plate>-nonprod/openfga (<plate>-prod/openfga for prod), overridden as CONSOLE_VAULT_SECRET_PATH is.
#   OBSERVABILITY        optional; "true" reports to the observability stack (doc 20): <plate>-tools for PRs and test,
#                        <plate>-prod for prod. Unset or "false" leaves telemetry off.
#   MAINTENANCE_MODE     optional; "true" puts the release behind the edge's maintenance placeholder (charts/edge
#                        maintenanceMode): portal and gateway /api* are a 503 and the portal shows the page; never the console.
#                        Unset means on for prod (fail closed until launch) and off elsewhere; "false" turns it off.
#   CONSOLE_ALLOWED_RANGES  IP addresses or CIDRs (spaces or commas between them) that may reach the console host
#                        (charts/edge consoleAllowedRanges, SDG-786); everyone else gets a 403. Required for prod (its
#                        deploy fails without it); optional elsewhere, where unset leaves the console open.
#   PGBACKREST_S3_ENDPOINT, PGBACKREST_S3_BUCKET  OCIO Object Storage host and bucket for the off-cluster backup repo
#                        (charts/postgres backups.s3, SDG-758); both or neither. Required for prod (its deploy fails
#                        without them); optional elsewhere. PRs never back up, so they ignore them.
#   PGBACKREST_S3_REGION optional, default us-east-1 (ECS ignores it).  PGBACKREST_S3_PATH  optional repo prefix in the
#                        bucket, default /<release>-postgres. Credentials and cipher passphrases are never variables:
#                        docs/runbooks/database-backup-restore.md.
#   LOADERS_LOCK         optional; default packages/shared-ui/loaders.lock.json. `values` reads the integrity of the
#                        environment's keyset (pr for PRs, test, prod) from it; a missing or malformed entry fails.
# `outputs` needs only TARGET, ENVIRONMENT, REPOSITORY and OC_SERVER.
#
# Usage: scripts/deploy-values.sh values|outputs
set -euo pipefail

# check <name> <regex>: fail naming the variable when its value doesn't match
check() {
  local value="${!1-}"
  [[ "$value" =~ $2 ]] || { echo "Invalid ${1}: '${value}'" >&2; exit 1; }
}

check TARGET '^([0-9]+|test|prod)$'
check ENVIRONMENT '^(test|prod)?$'
check REPOSITORY '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'
check OC_SERVER '^https://api\.([a-z0-9-]+)\.([a-z0-9.-]+):6443$'

# shellcheck disable=SC2153 # REPOSITORY comes from the environment
repository="$(tr "[:upper:]" "[:lower:]" <<< "$REPOSITORY")"
release="${repository#*/}-${TARGET}"
[[ "$release" =~ ^[a-z0-9]([a-z0-9-]{0,51}[a-z0-9])?$ ]] || { echo "Invalid release name: '${release}'" >&2; exit 1; }
# https://api.<cluster>.<domain>:6443 → apps.<cluster>.<domain>; the cluster also names Vault's auth path
server="${OC_SERVER#https://api.}"
server="${server%:6443}"
cluster="${server%%.*}"
# Portal, console and gateway hosts. A release name has at most 53 characters, so "<release>-gateway" (61) stays within
# a DNS label's 63.
host="${release}.apps.${server}"
console_host="${release}-console.apps.${server}"
gateway_host="${release}-gateway.apps.${server}"

case "${1:-}" in
  values)
    check TAG '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$'
    check OC_NAMESPACE '^[a-z0-9]+-(dev|test|prod|tools)$'
    check KEYCLOAK_ISSUER_URL '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~/-]*)?$'
    check KEYCLOAK_CLIENT_ID '^[A-Za-z0-9._-]+$'
    check KEYCLOAK_CONSOLE_CLIENT_ID '^[A-Za-z0-9._-]+$'
    check VAULT_SECRET_PATH '^([A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)+)?$'
    check CONSOLE_VAULT_SECRET_PATH '^([A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)+)?$'
    check OPENFGA_VAULT_SECRET_PATH '^([A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)+)?$'
    check OBSERVABILITY '^(true|false)?$'
    check MAINTENANCE_MODE '^(true|false)?$'
    # Each entry as charts/edge's template checks it. Prod fails closed: no ranges, no deploy (rather than an open console,
    # or one that refuses everyone, admins included).
    console_ranges=''
    IFS=$', \t' read -ra ranges <<< "${CONSOLE_ALLOWED_RANGES:-}"
    for range in ${ranges[@]+"${ranges[@]}"}; do
      [[ "$range" =~ ^([0-9]{1,3}(\.[0-9]{1,3}){3}(/[0-9]{1,2})?|[0-9A-Fa-f:]*:[0-9A-Fa-f:.]*(/[0-9]{1,3})?)$ ]] \
        || { echo "Invalid CONSOLE_ALLOWED_RANGES entry: '${range}'" >&2; exit 1; }
      console_ranges+=$'\n'"    - \"${range}\""
    done
    if [ -z "$console_ranges" ] && [ "$ENVIRONMENT" = prod ]; then
      echo "CONSOLE_ALLOWED_RANGES is required for prod: set it on the prod GitHub environment (DEVELOPER.md)" >&2
      exit 1
    fi
    [ -z "$console_ranges" ] || console_ranges=$'\n'"  consoleAllowedRanges:${console_ranges}"
    # The off-cluster backup repo (SDG-758). Prod fails closed: no bucket, no deploy. PRs don't back up at all.
    check PGBACKREST_S3_ENDPOINT '^([A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?)?$'
    check PGBACKREST_S3_BUCKET '^([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])?$'
    check PGBACKREST_S3_REGION '^[a-z0-9-]*$'
    check PGBACKREST_S3_PATH '^(/[A-Za-z0-9._-]+)*$'
    if { [ -n "${PGBACKREST_S3_ENDPOINT:-}" ] && [ -z "${PGBACKREST_S3_BUCKET:-}" ]; } \
      || { [ -z "${PGBACKREST_S3_ENDPOINT:-}" ] && [ -n "${PGBACKREST_S3_BUCKET:-}" ]; }; then
      echo "PGBACKREST_S3_ENDPOINT and PGBACKREST_S3_BUCKET go together: set both or neither" >&2
      exit 1
    fi
    if [ -z "${PGBACKREST_S3_ENDPOINT:-}" ] && [ "$ENVIRONMENT" = prod ]; then
      echo "PGBACKREST_S3_ENDPOINT and PGBACKREST_S3_BUCKET are required for prod: set them on the prod GitHub environment (docs/runbooks/database-backup-restore.md)" >&2
      exit 1
    fi
    backup_s3=''
    if [ -n "${PGBACKREST_S3_ENDPOINT:-}" ] && [ -n "$ENVIRONMENT" ]; then
      backup_s3="
postgres:
  backups:
    s3:
      endpoint: \"${PGBACKREST_S3_ENDPOINT}\"
      bucket: \"${PGBACKREST_S3_BUCKET}\"
      region: \"${PGBACKREST_S3_REGION:-us-east-1}\"
      path: \"${PGBACKREST_S3_PATH:-/${release}-postgres}\""
    fi
    plate="${OC_NAMESPACE%-*}"
    vault_role="${plate}-$([ "$ENVIRONMENT" = prod ] && echo prod || echo nonprod)"
    # The loader the edge's /shared-ui/v1/loader.json pins (KTD11): the keyset values-<env>.yaml gives shared-ui.
    keyset="${ENVIRONMENT:-pr}"
    lock="${LOADERS_LOCK:-$(dirname "$0")/../packages/shared-ui/loaders.lock.json}"
    loader_integrity="$(jq -r --arg keyset "$keyset" '.[$keyset].integrity // ""' "$lock")" \
      || { echo "Cannot read ${lock}" >&2; exit 1; }
    [[ "$loader_integrity" =~ ^sha384-[A-Za-z0-9+/]{64}$ ]] \
      || { echo "Invalid loader integrity for keyset ${keyset} in ${lock}: '${loader_integrity}'" >&2; exit 1; }
    observability=''
    if [ "${OBSERVABILITY:-}" = true ]; then
      # Prod reports to its own stack; PRs and test to the shared non-prod stack in tools.
      stack_namespace="${plate}-$([ "$ENVIRONMENT" = prod ] && echo prod || echo tools)"
      environment_label="$([[ "$TARGET" =~ ^[0-9]+$ ]] && echo "pr-${TARGET}" || echo "$TARGET")"
      observability="
  observability:
    collectorHost: \"observability-alloy.${stack_namespace}.svc\"
    scraperNamespace: \"${stack_namespace}\"
    environment: \"${environment_label}\""
    fi
    # OpenFGA's preshared key: one secret, read by openfga and core-api alike.
    openfga_vault="
    authPath: \"auth/k8s-${cluster}\"
    role: \"${vault_role}\"
    secretPath: \"${OPENFGA_VAULT_SECRET_PATH:-${vault_role}/openfga}\"
    serviceAccountName: \"${plate}-vault\""
    # Unset: prod stays behind the placeholder until someone sets MAINTENANCE_MODE=false (launch); PRs and test are off.
    maintenance_mode="${MAINTENANCE_MODE:-$([ "$ENVIRONMENT" = prod ] && echo true || echo false)}"
    cat <<EOF
global:
  image:
    registry: "ghcr.io/${repository}"
    tag: "${TAG}"
  host: "${host}"
  consoleHost: "${console_host}"
  gatewayHost: "${gateway_host}"${observability}
portal-api:
  keycloak:
    issuerUrl: "${KEYCLOAK_ISSUER_URL}"
    clientId: "${KEYCLOAK_CLIENT_ID}"
  vault:
    authPath: "auth/k8s-${cluster}"
    role: "${vault_role}"
    secretPath: "${VAULT_SECRET_PATH:-${vault_role}/portal-api}"
    serviceAccountName: "${plate}-vault"
console-api:
  keycloak:
    issuerUrl: "${KEYCLOAK_ISSUER_URL}"
    clientId: "${KEYCLOAK_CONSOLE_CLIENT_ID}"
  vault:
    authPath: "auth/k8s-${cluster}"
    role: "${vault_role}"
    secretPath: "${CONSOLE_VAULT_SECRET_PATH:-${vault_role}/console-api}"
    serviceAccountName: "${plate}-vault"
core-api:
  keycloak:
    issuerUrl: "${KEYCLOAK_ISSUER_URL}"
    portalClientId: "${KEYCLOAK_CLIENT_ID}"
    consoleClientId: "${KEYCLOAK_CONSOLE_CLIENT_ID}"
  vault:${openfga_vault}
openfga:
  vault:${openfga_vault}
edge:
  sharedUiLoaderIntegrity: "${loader_integrity}"
  maintenanceMode: ${maintenance_mode}${console_ranges}${backup_s3}
EOF
    ;;
  outputs)
    echo "release=${release}"
    echo "url=https://${host}"
    echo "console_url=https://${console_host}"
    echo "gateway_url=https://${gateway_host}"
    echo "values_file=charts/sdg/values-${ENVIRONMENT:-pr}.yaml"
    ;;
  *)
    echo "Usage: $0 values|outputs" >&2
    exit 1
    ;;
esac
