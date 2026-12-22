#!/usr/bin/env bash
# Tests scripts/deploy-values.sh (DEVELOPER.md, Workflows): derived values per environment and input validation.
#
# Usage: scripts/deploy-values.test.sh
set -uo pipefail

SCRIPT="$(dirname "$0")/deploy-values.sh"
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
  export TARGET=12 TAG=0123abc REPOSITORY=Acme/sdg ENVIRONMENT='' VAULT_SECRET_PATH='' CONSOLE_VAULT_SECRET_PATH='' OPENFGA_VAULT_SECRET_PATH='' OBSERVABILITY=''
  export MAINTENANCE_MODE='' CONSOLE_ALLOWED_RANGES=''
  export PGBACKREST_S3_ENDPOINT='' PGBACKREST_S3_BUCKET='' PGBACKREST_S3_REGION='' PGBACKREST_S3_PATH=''
  export OC_NAMESPACE=d62e77-dev OC_SERVER=https://api.gold.devops.gov.bc.ca:6443
  export KEYCLOAK_ISSUER_URL=https://dev.loginproxy.gov.bc.ca/auth/realms/standard KEYCLOAK_CLIENT_ID=sdg-1234
  export KEYCLOAK_CONSOLE_CLIENT_ID=sdg-console-5678
  export LOADERS_LOCK="$LOCK_DIR/loaders.lock.json"
}

# expect <name> <haystack> <needle>
expect() {
  if grep -qxF -- "$3" <<< "$2"; then echo "PASS: $1"
  else echo "FAIL: $1: no line '$3' in:"; echo "    ${2//$'\n'/$'\n'    }"; FAILED=1; fi
}

# rejects <name> <var> <value>: the script must exit non-zero and name the variable
rejects() {
  local out
  base_env
  export "$2=$3"
  if out="$("$SCRIPT" values 2>&1)"; then echo "FAIL: $1: accepted $2='$3'"; FAILED=1
  elif grep -q "$2" <<< "$out"; then echo "PASS: $1"
  else echo "FAIL: $1: error does not name $2: $out"; FAILED=1; fi
}

base_env
values="$("$SCRIPT" values)" || { echo "FAIL: PR values exited non-zero"; FAILED=1; }
expect "registry is lowercased ghcr.io/<repository>" "$values" "    registry: \"ghcr.io/acme/sdg\""
expect "tag is TAG" "$values" "    tag: \"0123abc\""
expect "host is <repo>-<target> on the cluster's apps domain" "$values" "  host: \"sdg-12.apps.gold.devops.gov.bc.ca\""
expect "console host is <repo>-<target>-console" "$values" "  consoleHost: \"sdg-12-console.apps.gold.devops.gov.bc.ca\""
expect "gateway host is <repo>-<target>-gateway" "$values" "  gatewayHost: \"sdg-12-gateway.apps.gold.devops.gov.bc.ca\""
expect "Keycloak issuer passes through" "$values" "    issuerUrl: \"https://dev.loginproxy.gov.bc.ca/auth/realms/standard\""
portal_api="$(sed -n '/^portal-api:/,/^[a-z]/p' <<< "$values")"
expect "portal-api signs in with the portal client" "$portal_api" "    clientId: \"sdg-1234\""
console_api="$(sed -n '/^console-api:/,/^[a-z]/p' <<< "$values")"
expect "console-api signs in with the console client" "$console_api" "    clientId: \"sdg-console-5678\""
expect "console-api uses the same realm" "$console_api" "    issuerUrl: \"https://dev.loginproxy.gov.bc.ca/auth/realms/standard\""
expect "console-api's Vault secret path is <role>/console-api" "$console_api" "    secretPath: \"d62e77-nonprod/console-api\""
expect "console-api's Vault auth path follows the cluster" "$console_api" "    authPath: \"auth/k8s-gold\""
expect "console-api's Vault service account is <plate>-vault" "$console_api" "    serviceAccountName: \"d62e77-vault\""
core_api="$(sed -n '/^core-api:/,/^[a-z]/p' <<< "$values")"
expect "core-api verifies tokens from the same realm" "$core_api" "    issuerUrl: \"https://dev.loginproxy.gov.bc.ca/auth/realms/standard\""
expect "core-api accepts the portal client's tokens" "$core_api" "    portalClientId: \"sdg-1234\""
expect "core-api accepts the console client's tokens" "$core_api" "    consoleClientId: \"sdg-console-5678\""
expect "Vault auth path follows the cluster" "$values" "    authPath: \"auth/k8s-gold\""
expect "PR Vault role is <plate>-nonprod" "$values" "    role: \"d62e77-nonprod\""
expect "Vault service account is <plate>-vault" "$values" "    serviceAccountName: \"d62e77-vault\""
expect "PR Vault secret path defaults to <role>/portal-api" "$values" "    secretPath: \"d62e77-nonprod/portal-api\""

outputs="$("$SCRIPT" outputs)" || { echo "FAIL: PR outputs exited non-zero"; FAILED=1; }
expect "PR release is <repo>-<pr>" "$outputs" "release=sdg-12"
expect "PR url is https://<host>" "$outputs" "url=https://sdg-12.apps.gold.devops.gov.bc.ca"
expect "PR console url is https://<console host>" "$outputs" "console_url=https://sdg-12-console.apps.gold.devops.gov.bc.ca"
expect "PR gateway url is https://<gateway host>" "$outputs" "gateway_url=https://sdg-12-gateway.apps.gold.devops.gov.bc.ca"
expect "PR values file is values-pr.yaml" "$outputs" "values_file=charts/sdg/values-pr.yaml"

base_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test
values="$("$SCRIPT" values)"; outputs="$("$SCRIPT" outputs)"
expect "test Vault role is <plate>-nonprod" "$values" "    role: \"d62e77-nonprod\""
expect "test release is <repo>-test" "$outputs" "release=sdg-test"
expect "test values file is values-test.yaml" "$outputs" "values_file=charts/sdg/values-test.yaml"

base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod OC_SERVER=https://api.silver.devops.gov.bc.ca:6443 CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
values="$("$SCRIPT" values)"; outputs="$("$SCRIPT" outputs)"
expect "prod Vault role is <plate>-prod" "$values" "    role: \"d62e77-prod\""
expect "prod Vault secret path is <plate>-prod/portal-api" "$values" "    secretPath: \"d62e77-prod/portal-api\""
expect "prod console-api Vault secret path is <plate>-prod/console-api" "$values" "    secretPath: \"d62e77-prod/console-api\""
expect "Silver server gives the Silver auth path" "$values" "    authPath: \"auth/k8s-silver\""
expect "prod url is on the Silver apps domain" "$outputs" "url=https://sdg-prod.apps.silver.devops.gov.bc.ca"
expect "prod console url is on the Silver apps domain" "$outputs" "console_url=https://sdg-prod-console.apps.silver.devops.gov.bc.ca"
expect "prod gateway url is on the Silver apps domain" "$outputs" "gateway_url=https://sdg-prod-gateway.apps.silver.devops.gov.bc.ca"
expect "prod values file is values-prod.yaml" "$outputs" "values_file=charts/sdg/values-prod.yaml"

base_env
export VAULT_SECRET_PATH=d62e77-nonprod/sdg/portal-api
values="$("$SCRIPT" values)"
expect "VAULT_SECRET_PATH overrides the default" "$values" "    secretPath: \"d62e77-nonprod/sdg/portal-api\""
expect "VAULT_SECRET_PATH leaves console-api's path alone" "$(sed -n '/^console-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/console-api\""

base_env
export ENVIRONMENT=test TARGET=test OC_NAMESPACE=d62e77-test CONSOLE_VAULT_SECRET_PATH=d62e77-nonprod/test/console-api
values="$("$SCRIPT" values)"
expect "CONSOLE_VAULT_SECRET_PATH overrides console-api's path" "$(sed -n '/^console-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/test/console-api\""
expect "CONSOLE_VAULT_SECRET_PATH leaves portal-api's path alone" "$(sed -n '/^portal-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/portal-api\""

base_env
values="$("$SCRIPT" values)"
expect "core-api reads OpenFGA's key from <plate>-nonprod/openfga" "$(sed -n '/^core-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/openfga\""
expect "openfga reads the same key" "$(sed -n '/^openfga:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/openfga\""
expect "openfga's Vault agent uses the plate's Vault service account" "$(sed -n '/^openfga:/,/^[a-z]/p' <<< "$values")" \
  "    serviceAccountName: \"d62e77-vault\""
export OPENFGA_VAULT_SECRET_PATH=d62e77-nonprod/test/openfga
values="$("$SCRIPT" values)"
expect "OPENFGA_VAULT_SECRET_PATH overrides core-api's path" "$(sed -n '/^core-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/test/openfga\""
expect "OPENFGA_VAULT_SECRET_PATH overrides openfga's path" "$(sed -n '/^openfga:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/test/openfga\""
expect "OPENFGA_VAULT_SECRET_PATH leaves console-api's path alone" "$(sed -n '/^console-api:/,/^[a-z]/p' <<< "$values")" \
  "    secretPath: \"d62e77-nonprod/console-api\""

base_env
unset TAG KEYCLOAK_ISSUER_URL KEYCLOAK_CLIENT_ID KEYCLOAK_CONSOLE_CLIENT_ID OC_NAMESPACE
expect "outputs need no image, Keycloak or namespace settings" "$("$SCRIPT" outputs 2>&1)" "url=https://sdg-12.apps.gold.devops.gov.bc.ca"

# The longest release name (53 characters) keeps every host's first DNS label within 63 characters
base_env
export REPOSITORY=acme/abcdefghijklmnopqrstuvwxyz-abcdefghijklmnopqrstuvw TARGET=12
outputs="$("$SCRIPT" outputs)" || { echo "FAIL: 53-character release outputs exited non-zero"; FAILED=1; }
expect "a 53-character release is accepted" "$outputs" "release=abcdefghijklmnopqrstuvwxyz-abcdefghijklmnopqrstuvw-12"
labels="$(sed -n 's|^[a-z_]*url=https://\([^.]*\)\..*|\1|p' <<< "$outputs")"
if [ "$(wc -l <<< "$labels")" -eq 3 ] && ! awk 'length > 63 { found = 1 } END { exit !found }' <<< "$labels"; then
  echo "PASS: portal, console and gateway host labels are 63 characters or fewer"
else echo "FAIL: host labels over 63 characters (or missing):"; echo "$labels"; FAILED=1; fi
export REPOSITORY=acme/abcdefghijklmnopqrstuvwxyz-abcdefghijklmnopqrstuvwx
if "$SCRIPT" outputs >/dev/null 2>&1; then echo "FAIL: a 54-character release was accepted"; FAILED=1
else echo "PASS: a 54-character release is rejected"; fi

# Observability (doc 20): off unless OBSERVABILITY=true
base_env
values="$("$SCRIPT" values)"
if grep -q observability <<< "$values"; then echo "FAIL: observability rendered without OBSERVABILITY=true"; FAILED=1
else echo "PASS: no observability settings by default"; fi

base_env
export OBSERVABILITY=true
values="$("$SCRIPT" values)"
expect "PR reports to Alloy in <plate>-tools" "$values" "    collectorHost: \"observability-alloy.d62e77-tools.svc\""
expect "PR is scraped from <plate>-tools" "$values" "    scraperNamespace: \"d62e77-tools\""
expect "PR environment label is pr-<n>" "$values" "    environment: \"pr-12\""
expect "observability sits under global" "$(sed -n '/^global:/,/^[a-z]/p' <<< "$values")" "  observability:"

base_env
export OBSERVABILITY=true TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test
values="$("$SCRIPT" values)"
expect "test reports to <plate>-tools" "$values" "    scraperNamespace: \"d62e77-tools\""
expect "test environment label is test" "$values" "    environment: \"test\""

base_env
export OBSERVABILITY=true TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
values="$("$SCRIPT" values)"
expect "prod reports to its own stack" "$values" "    collectorHost: \"observability-alloy.d62e77-prod.svc\""
expect "prod is scraped from <plate>-prod" "$values" "    scraperNamespace: \"d62e77-prod\""

# The edge's loader.json integrity: the environment's keyset from loaders.lock.json
base_env
values="$("$SCRIPT" values)"
expect "PR edge gets the pr keyset's loader integrity" "$(sed -n '/^edge:/,/^[a-z]/p' <<< "$values")" \
  "  sharedUiLoaderIntegrity: \"${INTEGRITY_PR}\""
base_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test
expect "test edge gets the test keyset's loader integrity" "$("$SCRIPT" values)" "  sharedUiLoaderIntegrity: \"${INTEGRITY_TEST}\""
base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
expect "prod edge gets the prod keyset's loader integrity" "$("$SCRIPT" values)" "  sharedUiLoaderIntegrity: \"${INTEGRITY_PROD}\""

# Maintenance mode (SDG-785): unset is on for prod (until launch) and off for PRs and test; true/false override it
edge_block() { sed -n '/^edge:/,/^[a-z]/p' <<< "$("$SCRIPT" values)"; }
base_env
expect "maintenance mode is off by default for PRs" "$(edge_block)" "  maintenanceMode: false"
base_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test
expect "maintenance mode is off by default for test" "$(edge_block)" "  maintenanceMode: false"
base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
expect "maintenance mode is on by default for prod" "$(edge_block)" "  maintenanceMode: true"
base_env
export MAINTENANCE_MODE=false TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
expect "MAINTENANCE_MODE=false takes prod out of maintenance" "$(edge_block)" "  maintenanceMode: false"
base_env
export MAINTENANCE_MODE=true
expect "MAINTENANCE_MODE=true puts a PR in maintenance" "$(edge_block)" "  maintenanceMode: true"

# Console ranges (SDG-786): required for prod, optional elsewhere; spaces or commas between entries
base_env
if grep -q consoleAllowedRanges <<< "$(edge_block)"; then echo "FAIL: a PR without CONSOLE_ALLOWED_RANGES output a list"; FAILED=1
else echo "PASS: a PR without CONSOLE_ALLOWED_RANGES leaves the console open"; fi
base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
if out="$("$SCRIPT" values 2>&1)"; then echo "FAIL: prod deployed without CONSOLE_ALLOWED_RANGES"; FAILED=1
elif grep -q CONSOLE_ALLOWED_RANGES <<< "$out"; then echo "PASS: prod without CONSOLE_ALLOWED_RANGES fails, naming it"
else echo "FAIL: prod's error does not name CONSOLE_ALLOWED_RANGES: $out"; FAILED=1; fi
base_env
export CONSOLE_ALLOWED_RANGES='198.51.100.0/24, 2001:db8::/32  203.0.113.7'
ranges="$(edge_block)"
expect "CONSOLE_ALLOWED_RANGES becomes edge.consoleAllowedRanges" "$ranges" "  consoleAllowedRanges:"
expect "comma-separated ranges split" "$ranges" '    - "198.51.100.0/24"'
expect "IPv6 ranges are kept" "$ranges" '    - "2001:db8::/32"'
expect "space-separated addresses split" "$ranges" '    - "203.0.113.7"'

# Off-cluster backups (SDG-758): S3 endpoint and bucket required for prod, optional for test, ignored for PRs
postgres_block() { sed -n '/^postgres:/,/^[a-z]/p' <<< "$("$SCRIPT" values)"; }
base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
if out="$("$SCRIPT" values 2>&1)"; then echo "FAIL: prod deployed without PGBACKREST_S3_ENDPOINT"; FAILED=1
elif grep -q PGBACKREST_S3_ENDPOINT <<< "$out"; then echo "PASS: prod without the backup bucket fails, naming it"
else echo "FAIL: prod's error does not name PGBACKREST_S3_ENDPOINT: $out"; FAILED=1; fi
base_env
export TARGET=prod ENVIRONMENT=prod OC_NAMESPACE=d62e77-prod CONSOLE_ALLOWED_RANGES=192.0.2.0/24
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
s3="$(postgres_block)"
expect "PGBACKREST_S3_ENDPOINT becomes postgres.backups.s3.endpoint" "$s3" '      endpoint: "objects.example.gov.bc.ca"'
expect "PGBACKREST_S3_BUCKET becomes postgres.backups.s3.bucket" "$s3" '      bucket: "sdg-backups"'
expect "region defaults to us-east-1" "$s3" '      region: "us-east-1"'
expect "repo path defaults to /<release>-postgres" "$s3" '      path: "/sdg-prod-postgres"'
base_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test
if grep -q '^postgres:' <<< "$("$SCRIPT" values)"; then echo "FAIL: test without the S3 variables output a repo"; FAILED=1
else echo "PASS: test without the S3 variables keeps the PVC repo only"; fi
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca:9021 PGBACKREST_S3_BUCKET=sdg-backups PGBACKREST_S3_REGION=ca-west-1
export PGBACKREST_S3_PATH=/test/pg
s3="$(postgres_block)"
expect "an endpoint with a port passes through" "$s3" '      endpoint: "objects.example.gov.bc.ca:9021"'
expect "PGBACKREST_S3_REGION overrides the region" "$s3" '      region: "ca-west-1"'
expect "PGBACKREST_S3_PATH overrides the repo path" "$s3" '      path: "/test/pg"'
base_env
export PGBACKREST_S3_ENDPOINT=objects.example.gov.bc.ca PGBACKREST_S3_BUCKET=sdg-backups
if grep -q '^postgres:' <<< "$("$SCRIPT" values)"; then echo "FAIL: a PR output an S3 repo"; FAILED=1
else echo "PASS: PRs never get an S3 repo"; fi

# rejects_lock <name> <pr integrity>: a lock whose pr entry is that value must fail, naming the keyset
rejects_lock() {
  local out
  base_env
  write_lock "$LOCK_DIR/bad.lock.json" "$2"
  export LOADERS_LOCK="$LOCK_DIR/bad.lock.json"
  if out="$("$SCRIPT" values 2>&1)"; then echo "FAIL: $1: accepted '$2'"; FAILED=1
  elif grep -q "keyset pr" <<< "$out"; then echo "PASS: $1"
  else echo "FAIL: $1: error does not name the keyset: $out"; FAILED=1; fi
}
rejects_lock "integrity that is not sha384-" "sha256-$(printf 'a%.0s' {1..64})"
rejects_lock "sha384 integrity of the wrong length" "sha384-abc"
rejects_lock "integrity with a quote" "sha384-$(printf 'a%.0s' {1..63})\\\""
rejects_lock "empty integrity" ""
base_env
printf '{ "dev": { "integrity": "%s" } }\n' "$INTEGRITY_PR" > "$LOCK_DIR/dev-only.lock.json"
export LOADERS_LOCK="$LOCK_DIR/dev-only.lock.json"
if "$SCRIPT" values >/dev/null 2>&1; then echo "FAIL: a lock without the pr keyset was accepted"; FAILED=1
else echo "PASS: a lock without the environment's keyset is rejected"; fi

rejects "OBSERVABILITY other than true/false" OBSERVABILITY 'yes'
rejects "MAINTENANCE_MODE other than true/false" MAINTENANCE_MODE 'on'
rejects "a host name in CONSOLE_ALLOWED_RANGES" CONSOLE_ALLOWED_RANGES '198.51.100.0/24 vpn.gov.bc.ca'
rejects "a glob in CONSOLE_ALLOWED_RANGES" CONSOLE_ALLOWED_RANGES '*'
rejects "an empty entry in CONSOLE_ALLOWED_RANGES" CONSOLE_ALLOWED_RANGES '198.51.100.0/24,,10.0.0.1'
rejects "a quote in CONSOLE_ALLOWED_RANGES" CONSOLE_ALLOWED_RANGES '198.51.100.0/24"'
rejects "PGBACKREST_S3_ENDPOINT without a bucket" PGBACKREST_S3_ENDPOINT 'objects.example.gov.bc.ca'
rejects "PGBACKREST_S3_BUCKET without an endpoint" PGBACKREST_S3_BUCKET 'sdg-backups'
rejects "an S3 endpoint with a scheme" PGBACKREST_S3_ENDPOINT 'https://objects.example.gov.bc.ca'
rejects "an S3 bucket with a quote" PGBACKREST_S3_BUCKET 'sdg"backups'
rejects "an S3 path without a leading slash" PGBACKREST_S3_PATH 'sdg'
rejects "an S3 region with YAML metacharacters" PGBACKREST_S3_REGION 'a: b'
rejects "missing Keycloak issuer" KEYCLOAK_ISSUER_URL ''
rejects "non-https Keycloak issuer" KEYCLOAK_ISSUER_URL 'http://keycloak.example.com'
rejects "quote in Keycloak issuer" KEYCLOAK_ISSUER_URL 'https://x.example.com/"a'
rejects "missing Keycloak client id" KEYCLOAK_CLIENT_ID ''
rejects "missing Keycloak console client id" KEYCLOAK_CONSOLE_CLIENT_ID ''
rejects "Keycloak console client id with YAML metacharacters" KEYCLOAK_CONSOLE_CLIENT_ID 'a: b'
rejects "target that is not a PR number, test or prod" TARGET 'feature/x'
rejects "unknown environment" ENVIRONMENT 'staging'
rejects "namespace without a plate suffix" OC_NAMESPACE 'default'
rejects "server not shaped like https://api.<cluster>.<domain>:6443" OC_SERVER 'https://openshift.example.com'
rejects "tag with YAML metacharacters" TAG 'x: y'
rejects "Vault path with a quote" VAULT_SECRET_PATH "a'b"
rejects "console Vault path with a quote" CONSOLE_VAULT_SECRET_PATH "a'b"
rejects "OpenFGA Vault path with a quote" OPENFGA_VAULT_SECRET_PATH "a'b"

if "$SCRIPT" bogus >/dev/null 2>&1; then echo "FAIL: unknown command accepted"; FAILED=1
else echo "PASS: unknown command rejected"; fi

exit "$FAILED"
