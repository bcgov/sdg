#!/usr/bin/env bash
# Lints and unit-tests the Helm charts (charts/README.md).
# Builds each chart's file:// dependencies (leaf charts before the sdg umbrella, which packages them), then runs
# `helm lint` with the values the charts require, the helm-unittest suites in each chart's tests/, and kubeconform
# on the rendered umbrella (Kubernetes schemas plus the PostgresCluster CRD from the datree CRDs-catalog).
#
# Usage: scripts/charts-test.sh
# Needs helm, the unittest plugin (helm plugin install https://github.com/helm-unittest/helm-unittest) and kubeconform.
# KUBERNETES_VERSION selects the schemas (default 1.31.0, OpenShift 4.18).
set -euo pipefail

cd "$(dirname "$0")/../charts"
LEAF_CHARTS=(portal-web portal-api console-web console-api gateway-api core-api shared-ui edge postgres dr-agent)

KUBERNETES_VERSION="${KUBERNETES_VERSION:-1.31.0}"

if ! helm unittest --help >/dev/null 2>&1; then
  echo "The helm unittest plugin is missing: helm plugin install https://github.com/helm-unittest/helm-unittest" >&2
  exit 1
fi
command -v kubeconform >/dev/null || { echo "kubeconform is missing: https://github.com/yannh/kubeconform" >&2; exit 1; }

# The deploy workflow's values and Secret checks come from these scripts; their own tests run first
../scripts/deploy-values.test.sh
../scripts/deploy-values-dr.test.sh
../scripts/deploy-preflight.test.sh

# Values every required field needs, shaped for the umbrella; leaf charts get the same keys without the prefix.
LINT_GLOBALS=(--set global.image.registry=ghcr.io/example/sdg --set global.image.tag=lint --set global.host=sdg.example.com
  --set global.consoleHost=sdg-console.example.com --set global.gatewayHost=sdg-gateway.example.com)
lint_values() {
  local prefix="$1"
  echo "${LINT_GLOBALS[@]}" \
    --set "${prefix}keycloak.issuerUrl=https://keycloak.example.com/realms/portal" \
    --set "${prefix}keycloak.clientId=portal" \
    --set "${prefix}keycloak.portalClientId=portal" \
    --set "${prefix}vault.role=example-nonprod" \
    --set "${prefix}vault.secretPath=example-nonprod/portal-api" \
    --set "${prefix}vault.serviceAccountName=example-vault"
}
# The umbrella: portal-api's and console-api's values plus core-api's Keycloak settings.
umbrella_values() {
  echo "$(lint_values "portal-api.")" "$(lint_values "console-api.")" \
    --set "console-api.keycloak.clientId=console" \
    --set "console-api.vault.secretPath=example-nonprod/console-api" \
    --set "core-api.keycloak.issuerUrl=https://keycloak.example.com/realms/portal" \
    --set "core-api.keycloak.portalClientId=portal" \
    --set "core-api.keycloak.consoleClientId=console"
}

for chart in "${LEAF_CHARTS[@]}" sdg observability; do
  helm dependency build "$chart" >/dev/null
done

# dr-agent needs global.dr (SDG-801), which only a DR deploy sets
DR_LINT=(--set global.dr.site=gold --set global.dr.target=prod --set global.dr.markerUrl=https://example.com/prod.json
  --set-string global.dr.publicKeys=PEM)
for chart in "${LEAF_CHARTS[@]}"; do
  extra=()
  [ "$chart" != dr-agent ] || extra=("${DR_LINT[@]}")
  # shellcheck disable=SC2046 # word splitting of the --set flags is intended
  helm lint --strict "$chart" $(lint_values "") ${extra[@]+"${extra[@]}"}
done
# shellcheck disable=SC2046
helm lint --strict sdg $(umbrella_values)

# The observability stack is its own release in <plate>-tools and <plate>-prod (doc 20), not part of the umbrella.
OBSERVABILITY_VALUES=(--set grafana.host=grafana.example.com --set grafana.oidc.issuerUrl=https://keycloak.example.com/realms/standard
  --set grafana.oidc.clientId=grafana --set vault.role=example-nonprod --set vault.secretPath=example-nonprod/grafana
  --set vault.serviceAccountName=example-vault --set 'sources.namespaces={example-dev,example-test}')
for values in values-tools.yaml values-prod.yaml; do
  helm lint --strict observability -f "observability/${values}" "${OBSERVABILITY_VALUES[@]}"
done

helm unittest --strict "${LEAF_CHARTS[@]}" sdg observability

# helm-unittest can't select a disabled subchart's templates, so the umbrella condition is checked here. Only resource
# labels count (metadata.labels, indented 4): the edge's egress still names the upstream's pods, which then match none.
for chart in portal-web shared-ui; do
  # shellcheck disable=SC2046
  if helm template sdg sdg $(umbrella_values) --set "${chart}.enabled=false" | grep -q "^    app.kubernetes.io/name: ${chart}$"; then
    echo "FAIL: sdg with ${chart}.enabled=false still renders ${chart} resources" >&2
    exit 1
  fi
done
echo "PASS: a disabled subchart renders nothing"

validate() {
  # Porter's TransportServerClaim (SDG-801) is in no CRD catalog; tunnel_test.yaml pins its fields to Gold's live schema.
  kubeconform -strict -summary -skip TransportServerClaim \
    -kubernetes-version "$KUBERNETES_VERSION" \
    -schema-location default \
    -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
}

# Every NetworkPolicy restricts egress too (SDG-777), so a new chart's policy can't leave outbound traffic open.
# expect_egress <description> <manifests>
expect_egress() {
  local policies restricted
  policies="$(grep -c '^kind: NetworkPolicy$' <<< "$2" || true)"
  restricted="$(grep -cE '^  policyTypes: \[(Ingress, )?Egress\]$' <<< "$2" || true)"
  if [ "$policies" -gt 0 ] && [ "$policies" = "$restricted" ]; then echo "PASS: $1 restricts egress in all ${policies} NetworkPolicies"
  else echo "FAIL: $1 has ${policies} NetworkPolicies, ${restricted} with Egress" >&2; exit 1; fi
}

# shellcheck disable=SC2046
manifests="$(helm template sdg sdg $(umbrella_values))"
validate <<< "$manifests"
expect_egress sdg "$manifests"
for values in values-tools.yaml values-prod.yaml; do
  manifests="$(helm template observability observability -f "observability/${values}" "${OBSERVABILITY_VALUES[@]}")"
  validate <<< "$manifests"
  expect_egress "observability (${values})" "$manifests"
done

# The committed loaders.lock.json has only the dev keyset until a person generates pr, test and prod, so the rendered
# deploys read a stand-in lock.
LOADERS_LOCK="$(mktemp)"
trap 'rm -f "$LOADERS_LOCK"' EXIT
jq -n '{pr: {integrity: ("sha384-" + "p" * 64)}, test: {integrity: ("sha384-" + "t" * 64)},
  prod: {integrity: ("sha384-" + "P" * 64)}}' > "$LOADERS_LOCK"

# deployment_replicas <manifests> <name>: spec.replicas of the Deployment with that name, or nothing. Line by line, since
# macOS awk takes only one character of RS.
deployment_replicas() {
  awk -v name="$2" '
    /^---/ { kind = ""; found = 0; next }
    /^kind: / { kind = $2 }
    kind == "Deployment" && $0 == "  name: " name { found = 1 }
    found && /^  replicas: / { print $2; exit }' <<< "$1"
}

# What reusable-deploy.yml installs: values-<env>.yaml plus scripts/deploy-values.sh output (DEVELOPER.md, Workflows).
# expect_rendered <env> <manifests> <grep -E pattern> <description>
expect_rendered() {
  if grep -qE -- "$3" <<< "$2"; then echo "PASS: $1 $4"
  else echo "FAIL: $1 $4" >&2; exit 1; fi
}
# golddr is PROD's warm standby on GoldDR (SDG-801): prod's values on the golddr cluster, as a standby. prod-dr is PROD
# on Gold as its primary with DR on, which adds the tunnel and the claim.
DR_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 2>/dev/null | openssl pkey -pubout 2>/dev/null)"
for env in pr test prod golddr prod-dr; do
  # profile: the environment whose values, keyset and sizes apply; cluster: OC_SERVER's, which hosts and Vault follow
  profile="${env%-dr}"
  [ "$env" != golddr ] || profile=prod
  cluster="$([ "$env" = golddr ] && echo golddr || echo gold)"
  case "$profile" in
    pr) target=12 environment='' namespace=example-dev ;;
    *) target="$profile" environment="$profile" namespace="example-${profile}" ;;
  esac
  # Prod's deploy requires CONSOLE_ALLOWED_RANGES (SDG-786); PRs and test leave the console open without it.
  ranges="$([ "$profile" = prod ] && echo '198.51.100.0/24 2001:db8::/32' || true)"
  # Prod's deploy requires the off-cluster backup bucket (SDG-758); test renders without it, PRs never back up.
  s3_endpoint="$([ "$profile" = prod ] && echo objects.example.gov.bc.ca || true)"
  s3_bucket="$([ "$profile" = prod ] && echo sdg-backups || true)"
  dr_env=()
  [ "$env" != golddr ] || dr_env=(SITE=golddr ROLE=standby DR_ENABLED=true POSTGRES_CUSTOM_TLS=true DR_STATE_PUBLIC_KEYS="$DR_KEY"
    DR_PEER_ADDRESS=192.0.2.10 DR_PEER_PORT=37650)
  [ "$env" != prod-dr ] || dr_env=(SITE=gold ROLE=primary DR_ENABLED=true POSTGRES_CUSTOM_TLS=true DR_STATE_PUBLIC_KEYS="$DR_KEY"
    DR_PEER_ADDRESS=192.0.2.20 DR_PEER_PORT=37651)
  deploy_env=(TARGET="$target" ENVIRONMENT="$environment" TAG=0123abc REPOSITORY=example/sdg OC_NAMESPACE="$namespace"
    OC_SERVER="https://api.${cluster}.devops.gov.bc.ca:6443" KEYCLOAK_ISSUER_URL=https://keycloak.example.com/realms/portal
    KEYCLOAK_CLIENT_ID=portal KEYCLOAK_CONSOLE_CLIENT_ID=console VAULT_SECRET_PATH='' OBSERVABILITY=true
    LOADERS_LOCK="$LOADERS_LOCK" CONSOLE_ALLOWED_RANGES="$ranges"
    PGBACKREST_S3_ENDPOINT="$s3_endpoint" PGBACKREST_S3_BUCKET="$s3_bucket" ${dr_env[@]+"${dr_env[@]}"})
  outputs="$(env "${deploy_env[@]}" ../scripts/deploy-values.sh outputs)"
  release="$(sed -n 's/^release=//p' <<< "$outputs")"
  values_file="../$(sed -n 's/^values_file=//p' <<< "$outputs")"
  manifests="$(helm template "$release" sdg -f "$values_file" -f <(env "${deploy_env[@]}" ../scripts/deploy-values.sh values))"
  validate <<< "$manifests"
  expect_egress "$env" "$manifests"
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/portal-api:0123abc" "deploys the tagged GHCR images"
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/core-api:0123abc" "deploys core-api"
  expect_rendered "$env" "$manifests" 'PORTAL_CLIENT_ID: "?portal"?$' "gives core-api the portal client id"
  expect_rendered "$env" "$manifests" "CORE_API_URL: \"?http://${release}-core-api:3000\"?$" "points portal-api at the release's core-api"
  expect_rendered "$env" "$manifests" 'command: \[node, dist/migrate.js\]' "migrates portal-api's sessions with its own image"
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/console-api:0123abc" "deploys console-api"
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/console-web:0123abc" "deploys console-web"
  expect_rendered "$env" "$manifests" "value: \"?http://${release}-console-web:8080\"?$" "sends the rest of the console host to console-web"
  expect_rendered "$env" "$manifests" 'CONSOLE_CLIENT_ID: "?console"?$' "gives core-api the console client id"
  expect_rendered "$env" "$manifests" 'KEYCLOAK_CLIENT_ID: "?console"?$' "signs console-api in with the console client"
  expect_rendered "$env" "$manifests" "APP_URL: \"?https://${release}-console\.apps\.${cluster}\.devops\.gov\.bc\.ca\"?$" "serves console-api on the console host"
  expect_rendered "$env" "$manifests" "name: ${release}-postgres-pguser-console" "connects console-api as the console login"
  expect_rendered "$env" "$manifests" "agent-inject-secret-console-api.env: \"?example-(non)?prod/console-api\"?$" "reads console-api's secrets from <role>/console-api"
  expect_rendered "$env" "$manifests" "value: \"?http://${release}-console-api:3000\"?$" "sends the console host's /api to console-api"
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/gateway-api:0123abc" "deploys gateway-api"
  if [ "$profile" = prod ]; then
    expect_rendered "$env" "$manifests" 'value: "?198\.51\.100\.0/24 2001:db8::/32"?$' "limits the console host to CONSOLE_ALLOWED_RANGES"
  elif grep -q CONSOLE_ALLOWED_RANGES <<< "$manifests"; then
    echo "FAIL: $env limits the console host without CONSOLE_ALLOWED_RANGES" >&2; exit 1
  else echo "PASS: $env leaves the console host open"; fi
  expect_rendered "$env" "$manifests" "image: ghcr.io/example/sdg/shared-ui:0123abc" "deploys shared-ui"
  expect_rendered "$env" "$manifests" "value: \"?http://${release}-shared-ui:8080\"?$" "sends the portal host's /shared-ui/ to shared-ui"
  expect_rendered "$env" "$(grep -A1 'name: SHARED_UI_KEYSET$' <<< "$manifests")" "value: \"?${profile}\"?$" \
    "serves the ${profile} keyset's loader (SHARED_UI_KEYSET)"
  integrity="$(jq -r --arg k "$profile" '.[$k].integrity' "$LOADERS_LOCK")"
  expect_rendered "$env" "$(grep -A1 'name: SHARED_UI_LOADER_INTEGRITY$' <<< "$manifests")" "value: \"?${integrity}\"?$" \
    "gives the edge the ${profile} loader's integrity"
  expect_rendered "$env" "$manifests" "name: ${release}-shared-ui-manifest" "mounts the release's manifest ConfigMap"
  if grep -Eq 'HEADER_KEYSET|HEADER_LOADER_INTEGRITY|/header/v[0-9]' <<< "$manifests"; then
    echo "FAIL: ${env} renders a pre-SDG-774 header name or path" >&2
    exit 1
  fi
  echo "PASS: ${env} renders no pre-SDG-774 header name or path"
  expect_rendered "$env" "$manifests" "value: \"?http://${release}-gateway-api:3000\"?$" "sends the gateway host's /api to gateway-api"
  expect_rendered "$env" "$manifests" "host: \"?${release}\.apps\.${cluster}\.devops\.gov\.bc\.ca" "routes <release>.<apps domain>"
  expect_rendered "$env" "$manifests" "host: \"?${release}-console\.apps\.${cluster}\.devops\.gov\.bc\.ca" "routes <release>-console.<apps domain>"
  expect_rendered "$env" "$manifests" "host: \"?${release}-gateway\.apps\.${cluster}\.devops\.gov\.bc\.ca" "routes <release>-gateway.<apps domain>"
  expect_rendered "$env" "$manifests" "value: \"?${release}-console\.apps\.${cluster}\.devops\.gov\.bc\.ca\"?$" "gives the edge its console host"
  expect_rendered "$env" "$manifests" "value: \"?${release}-gateway\.apps\.${cluster}\.devops\.gov\.bc\.ca\"?$" "gives the edge its gateway host"
  expect_rendered "$env" "$manifests" "vault.hashicorp.com/auth-path: \"?auth/k8s-${cluster}\"?$" "uses the cluster's Vault auth path"
  stack="example-$([ "$profile" = prod ] && echo prod || echo tools)"
  expect_rendered "$env" "$manifests" "OTEL_EXPORTER_OTLP_ENDPOINT: \"?http://observability-alloy\.${stack}\.svc:4318" "sends OTLP to Alloy in ${stack}"
  expect_rendered "$env" "$manifests" "kubernetes.io/metadata.name: ${stack}" "lets Alloy in ${stack} scrape its pods"
  case "$profile" in
    pr) storage=256Mi wal=64MB keep=16MB ;;
    test) storage=384Mi wal=96MB keep=32MB ;;
    prod) storage=320Mi wal=80MB keep=32MB ;;
  esac
  expect_rendered "$env" "$manifests" "storage: ${storage}" "sizes Postgres at ${storage}"
  expect_rendered "$env" "$manifests" "max_wal_size: ${wal}" "caps WAL at ${wal}"
  # Postgres keeps max(max_wal_size, wal_keep_size)
  [ -z "$keep" ] || expect_rendered "$env" "$manifests" "wal_keep_size: ${keep}" "keeps ${keep} of WAL for standbys"
  # PR databases are throwaway: no pgBackRest repo, sidecars or backup Jobs
  if [ "$profile" = pr ]; then
    if grep -q 'pgbackrest:' <<< "$manifests"; then echo "FAIL: pr renders pgBackRest" >&2; exit 1; fi
    echo "PASS: pr runs Postgres without pgBackRest"
  else
    expect_rendered "$env" "$manifests" 'pgbackrest:' "backs Postgres up with pgBackRest"
    expect_rendered "$env" "$manifests" 'repo1-cipher-type: aes-256-cbc' "encrypts repo1 (SDG-758)"
    expect_rendered "$env" "$manifests" "name: ${release}-postgres-pgbackrest$" "reads the cipher passphrase from ${release}-postgres-pgbackrest"
    # A standby schedules nothing (KTD14); checked with the golddr render below
    [ "$env" = golddr ] || \
      expect_rendered "$env" "$manifests" "differential: '?0 9 \\* \\* 1-6'?$" "schedules daily differential backups"
  fi
  if [ "$profile" = prod ]; then
    expect_rendered "$env" "$manifests" 'bucket: "?sdg-backups"?$' "backs up off the cluster to the S3 bucket"
    expect_rendered "$env" "$manifests" 'repo2-cipher-type: aes-256-cbc' "encrypts the S3 repo"
    expect_rendered "$env" "$manifests" "repo2-path: \"?/${release}-postgres\"?$" "keeps its S3 repo under /<release>-postgres"
    # GoldDR's standby runs one instance (KTD14); checked with the golddr render below
    [ "$env" = golddr ] || \
      expect_rendered "$env" "$(grep -A2 'name: db$' <<< "$manifests")" 'replicas: 2' "runs a Patroni replica"
  elif grep -q 'repo2' <<< "$manifests"; then
    echo "FAIL: $env renders an S3 repo without PGBACKREST_S3_*" >&2; exit 1
  else echo "PASS: $env has no S3 repo without PGBACKREST_S3_*"; fi
  # A standby (KTD2): no APIs or web apps running, and the edge stays in maintenance
  edge_maintenance="$(grep -c "name: MAINTENANCE_MODE$" <<< "$manifests" || true)"
  if [ "$env" = golddr ]; then
    expect_rendered "$env" "$(grep -B3 -A1 'name: MAINTENANCE_MODE$' <<< "$manifests")" "value: '?on'?$" "keeps the edge in maintenance"
    for app in core-api portal-api console-api gateway-api portal-web console-web; do
      expect_rendered "$env" "$(deployment_replicas "$manifests" "${release}-${app}")" '^0$' "runs no ${app}"
    done
    # A standby PostgresCluster (KTD2, KTD14): one instance following the tunnel, no backup schedules
    expect_rendered "$env" "$(grep -A2 '^  standby:$' <<< "$manifests")" "host: \"${release}-pg-tunnel\"$" "runs a standby PostgresCluster following its tunnel"
    expect_rendered "$env" "$(grep -A3 '^    - name: db$' <<< "$manifests")" '^      replicas: 1$' "runs one standby instance"
    if grep -q '^          schedules:$' <<< "$manifests"; then echo "FAIL: $env schedules backups on a standby" >&2; exit 1; fi
  fi
  # The replication tunnel (KTD3) with DR; the claim only on Gold
  claims="$(grep -c '^kind: TransportServerClaim$' <<< "$manifests" || true)"
  if [ ${#dr_env[@]} -gt 0 ]; then
    expect_rendered "$env" "$(deployment_replicas "$manifests" "${release}-pg-tunnel")" '^2$' "runs two tunnel pods"
    expect_rendered "$env" "$manifests" "value: \"192\.0\.2\.[0-9]+:3765[01]\"$" "points the tunnel at the peer"
    expect_rendered "$env" "$claims" "^$([ "$cluster" = gold ] && echo 1 || echo 0)$" "claims the F5 only on Gold"
    # The marker's gate on the three APIs and the agent (KTD7)
    expect_rendered "$env" "$(grep -c '^        - name: dr-gate$' <<< "$manifests")" '^3$' "gates the three APIs on the marker"
    expect_rendered "$env" "$manifests" "^  name: ${release}-dr-agent$" "runs the dr-agent"
  elif grep -qE 'pg-tunnel|dr-gate|dr-agent' <<< "$manifests" || [ "$claims" -ne 0 ]; then
    echo "FAIL: $env renders the tunnel, gate or agent without DR_ENABLED" >&2; exit 1
  else
    echo "PASS: $env renders no tunnel"
  fi
  if [ ${#dr_env[@]} -gt 0 ]; then
    # The target's CA (KTD4): PGO uses its Secrets and the APIs trust the same CA
    expect_rendered "$env" "$(grep -A1 'customTLSSecret:$' <<< "$manifests")" "name: ${release}-postgres-tls$" "gives PGO the target's server Secret"
    expect_rendered "$env" "$(grep -A1 'customReplicationTLSSecret:$' <<< "$manifests")" "name: ${release}-postgres-replication-tls$" \
      "gives PGO the target's replication Secret"
    if grep -q "secretName: ${release}-postgres-cluster-cert$" <<< "$manifests"; then
      echo "FAIL: $env still mounts PGO's CA" >&2; exit 1
    fi
    expect_rendered "$env" "$manifests" "secretName: ${release}-postgres-tls$" "mounts the target's CA in the APIs"
  else
    if [ "$profile" = prod ] && [ "$edge_maintenance" -eq 0 ]; then
      echo "FAIL: $env leaves prod out of maintenance by default" >&2; exit 1
    fi
    if grep -q 'customTLSSecret' <<< "$manifests"; then echo "FAIL: $env uses custom TLS without POSTGRES_CUSTOM_TLS" >&2; exit 1; fi
    expect_rendered "$env" "$manifests" "secretName: ${release}-postgres-cluster-cert$" "keeps the APIs on PGO's CA"
  fi
done
