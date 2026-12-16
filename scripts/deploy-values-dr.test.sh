#!/usr/bin/env bash
# Tests scripts/deploy-values.sh's GoldDR inputs (SDG-801, docs/adr/0002-golddr-warm-standby.md): SITE, ROLE, DR_ENABLED,
# DR_PEER_ADDRESS, DR_PEER_PORT and POSTGRES_CUSTOM_TLS. The rest is tested in deploy-values.test.sh.
#
# Usage: scripts/deploy-values-dr.test.sh
set -uo pipefail

# shellcheck source=scripts/deploy-values.test-lib.sh
. "$(dirname "$0")/deploy-values.test-lib.sh"

GOLDDR=https://api.golddr.devops.gov.bc.ca:6443
STANDBY_APPS=(core-api portal-api console-api gateway-api portal-web console-web)

# The marker's trusted public key (a throwaway)
DR_KEY="$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 2>/dev/null | openssl pkey -pubout 2>/dev/null)"

# golddr_standby_env: PROD's standby on GoldDR, everything it needs set
golddr_standby_env() {
  prod_env
  export OC_SERVER="$GOLDDR" SITE=golddr ROLE=standby DR_ENABLED=true POSTGRES_CUSTOM_TLS=true DR_STATE_PUBLIC_KEYS="$DR_KEY"
  export DR_PEER_ADDRESS=142.34.229.62 DR_PEER_PORT=37650
}

# Hosts and Vault follow GoldDR's OC_SERVER
golddr_standby_env
values="$("$SCRIPT" values)" || { echo "FAIL: GoldDR standby values exited non-zero"; FAILED=1; }
outputs="$("$SCRIPT" outputs)"
expect "GoldDR portal host is on apps.golddr" "$values" '  host: "sdg-prod.apps.golddr.devops.gov.bc.ca"'
expect "GoldDR console host is on apps.golddr" "$values" '  consoleHost: "sdg-prod-console.apps.golddr.devops.gov.bc.ca"'
expect "GoldDR gateway host is on apps.golddr" "$values" '  gatewayHost: "sdg-prod-gateway.apps.golddr.devops.gov.bc.ca"'
expect "GoldDR Vault auth path is auth/k8s-golddr" "$values" '    authPath: "auth/k8s-golddr"'
expect "GoldDR url is on apps.golddr" "$outputs" "url=https://sdg-prod.apps.golddr.devops.gov.bc.ca"
expect "outputs name the site" "$outputs" "site=golddr"

# A standby runs no apps, keeps the edge in maintenance and follows its peer through the tunnel
for app in "${STANDBY_APPS[@]}"; do
  expect "a standby runs no ${app}" "$(block "$app" "$values")" "  replicaCount: 0"
done
expect "a standby keeps the edge in maintenance" "$(block edge "$values")" "  maintenanceMode: true"
postgres="$(block postgres "$values")"
expect "a standby enables the standby block" "$postgres" "    enabled: true"
expect "a standby follows its own site's tunnel" "$postgres" '    host: "sdg-prod-pg-tunnel"'
expect "a standby connects to the tunnel on 5432" "$postgres" "    port: 5432"
expect "a standby falls back to repo2" "$postgres" "    repoName: repo2"
# The gate and agent (KTD7): global.dr for the APIs' dr-gate, and the dr-agent chart
dr_global="$(sed -n '/^  dr:$/,/^  [a-zA-Z]/p' <<< "$(block global "$values")")"
expect "the gate knows its site" "$dr_global" '    site: "golddr"'
expect "the gate knows its target" "$dr_global" '    target: "prod"'
expect "the gate reads the repository's dr-state branch" "$dr_global" \
  '    markerUrl: "https://raw.githubusercontent.com/Acme/sdg/dr-state/prod.json"'
expect "the gate trusts DR_STATE_PUBLIC_KEYS" "$dr_global" "      $(sed -n 2p <<< "$DR_KEY")"
expect "a standby runs the dr-agent" "$(block dr-agent "$values")" "  enabled: true"
expect "GoldDR's agent probes Gold's public URL" "$(block dr-agent "$values")" \
  '  peerProbeUrl: "https://sdg-prod.apps.gold.devops.gov.bc.ca/"'
expect "a standby runs one Postgres instance" "$(grep -A1 '^  instances:$' <<< "$postgres")" "    replicas: 1"
expect "the DR block names the site" "$postgres" '    site: "golddr"'
expect "the tunnel's peer address comes from DR_PEER_ADDRESS" "$postgres" '    peerAddress: "142.34.229.62"'
expect "the tunnel's peer port comes from DR_PEER_PORT" "$postgres" "    peerPort: 37650"
expect "custom TLS names the server Secret" "$postgres" '    customSecret: "sdg-prod-postgres-tls"'
expect "custom TLS names the replication Secret" "$postgres" '    customReplicationSecret: "sdg-prod-postgres-replication-tls"'
expect "custom TLS points the APIs' CA at the server Secret" "$(block global "$values")" \
  '  postgresCaSecretName: "sdg-prod-postgres-tls"'
expect "S3 and standby share one postgres block" "$postgres" '      bucket: "sdg-backups"'
count="$(grep -c '^postgres:' <<< "$values")"
if [ "$count" -eq 1 ]; then echo "PASS: exactly one top-level postgres: key"
else echo "FAIL: ${count} top-level postgres: keys"; FAILED=1; fi
for key in $(grep -o '^[a-z-]*:' <<< "$values" | sort | uniq -d); do echo "FAIL: duplicate top-level key ${key}"; FAILED=1; done

golddr_standby_env
export MAINTENANCE_MODE=false
expect "MAINTENANCE_MODE=false doesn't take a standby out of maintenance" "$(block edge "$("$SCRIPT" values)")" \
  "  maintenanceMode: true"

# A promoted GoldDR is a primary: its apps run and MAINTENANCE_MODE applies again
golddr_standby_env
export ROLE=primary MAINTENANCE_MODE=false DR_PEER_ADDRESS='' DR_PEER_PORT=''
values="$("$SCRIPT" values)"
if grep -q 'replicaCount: 0' <<< "$values"; then echo "FAIL: a GoldDR primary scales apps to zero"; FAILED=1
else echo "PASS: a GoldDR primary runs its apps"; fi
expect "a GoldDR primary follows MAINTENANCE_MODE" "$(block edge "$values")" "  maintenanceMode: false"
if grep -Eq 'standby:|instances:' <<< "$values"; then echo "FAIL: a primary renders a standby block"; FAILED=1
else echo "PASS: a primary renders no standby block"; fi

# Gold as a DR primary before the claim exists: the DR block without a peer
prod_env
export SITE=gold DR_ENABLED=true POSTGRES_CUSTOM_TLS=true DR_STATE_PUBLIC_KEYS="$DR_KEY"
values="$("$SCRIPT" values)"
postgres="$(block postgres "$values")"
expect "Gold's DR block names gold" "$postgres" '    site: "gold"'
expect "Gold runs the dr-agent" "$(block dr-agent "$values")" "  enabled: true"
if grep -q peerProbeUrl <<< "$values"; then echo "FAIL: Gold probes itself"; FAILED=1
else echo "PASS: only GoldDR probes Gold's public URL"; fi
if grep -q peerAddress <<< "$postgres"; then echo "FAIL: a peer rendered without DR_PEER_ADDRESS"; FAILED=1
else echo "PASS: Gold renders no peer until DR_PEER_ADDRESS is set"; fi

# Unset GoldDR variables leave Gold as it was: no new keys
prod_env
values="$("$SCRIPT" values)"
if grep -Eq 'replicaCount|standby:|dr:|tls:|peerAddress|postgresCaSecretName|dr-agent|PUBLIC KEY' <<< "$values"; then
  echo "FAIL: Gold with no GoldDR variables renders GoldDR values"; FAILED=1
else echo "PASS: Gold with no GoldDR variables renders none of them"; fi
expect "Gold's outputs name the site gold" "$("$SCRIPT" outputs)" "site=gold"

# Fail closed
rejects "SITE other than gold/golddr" SITE silver
rejects "ROLE other than primary/standby" ROLE leader
rejects "DR_ENABLED other than true/false" DR_ENABLED yes
rejects "POSTGRES_CUSTOM_TLS other than true/false" POSTGRES_CUSTOM_TLS on
rejects "a non-numeric DR_PEER_PORT" DR_PEER_PORT 5432a
rejects "DR_PEER_PORT over 65535" DR_PEER_PORT 70000
rejects "a host name in DR_PEER_ADDRESS" DR_PEER_ADDRESS f5.example.gov.bc.ca
rejects "an octet over 255 in DR_PEER_ADDRESS" DR_PEER_ADDRESS 142.34.300.1
rejects "a CIDR in DR_PEER_ADDRESS" DR_PEER_ADDRESS 142.34.229.0/24
base_env
export OC_SERVER="$GOLDDR"
fails_naming "GoldDR's OC_SERVER without SITE=golddr fails" SITE
base_env
export SITE=golddr
fails_naming "SITE=golddr on Gold's OC_SERVER fails" SITE
golddr_standby_env
export DR_PEER_ADDRESS='' DR_PEER_PORT=''
fails_naming "a standby without DR_PEER_ADDRESS fails, naming it" DR_PEER_ADDRESS
golddr_standby_env
export DR_PEER_PORT=''
fails_naming "DR_PEER_ADDRESS without DR_PEER_PORT fails" DR_PEER_PORT
golddr_standby_env
export DR_ENABLED=false
fails_naming "a standby without DR_ENABLED fails" DR_ENABLED
golddr_standby_env
export POSTGRES_CUSTOM_TLS=''
fails_naming "DR_ENABLED without POSTGRES_CUSTOM_TLS fails" POSTGRES_CUSTOM_TLS
golddr_standby_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test PGBACKREST_S3_ENDPOINT='' PGBACKREST_S3_BUCKET=''
fails_naming "a standby without repo2 fails" PGBACKREST_S3_ENDPOINT
base_env
export DR_ENABLED=true POSTGRES_CUSTOM_TLS=true
fails_naming "DR_ENABLED on a PR fails" DR_ENABLED
golddr_standby_env
export DR_STATE_PUBLIC_KEYS=''
fails_naming "DR_ENABLED without the marker's public keys fails" DR_STATE_PUBLIC_KEYS
golddr_standby_env
export DR_STATE_PUBLIC_KEYS='not a key'
fails_naming "DR_STATE_PUBLIC_KEYS without a PEM key fails" DR_STATE_PUBLIC_KEYS
golddr_standby_env
export DR_STATE_PUBLIC_KEYS="${DR_KEY}"$'\n''  injected: true'
fails_naming "DR_STATE_PUBLIC_KEYS with anything but PEM lines fails" DR_STATE_PUBLIC_KEYS

# The marker's repo2 generation and state (KTD6)
prod_env
expect_none() { if grep -qF -- "$3" <<< "$2"; then echo "FAIL: $1: has '$3'"; FAILED=1; else echo "PASS: $1"; fi; }
expect_none "generation 1 (the default) keeps today's repo2 path" "$("$SCRIPT" values)" "generation:"
export DR_GENERATION=3
expect "DR_GENERATION moves repo2 to that generation" "$(block postgres "$("$SCRIPT" values)")" "      generation: 3"
export DR_REPO2=detached
values="$("$SCRIPT" values)"
expect_none "a detached repo2 is left out of the PostgresCluster" "$(block postgres "$values")" "endpoint:"
expect_none "a detached repo2 has no generation" "$values" "generation:"
golddr_standby_env
export DR_REPO2=detached
fails_naming "a standby with repo2 detached fails" "repo2 attached"
base_env
export TARGET=test ENVIRONMENT=test OC_NAMESPACE=d62e77-test DR_GENERATION=2
fails_naming "a generation above 1 without the off-cluster repo fails" DR_GENERATION
rejects "DR_GENERATION 0 is rejected" DR_GENERATION 0
rejects "DR_GENERATION must be a number" DR_GENERATION 2x
rejects "DR_REPO2 must be attached or detached" DR_REPO2 gone

# The standby leg's digests (KTD8)
D1="sha256:$(printf 'a%.0s' {1..64})"
D2="sha256:$(printf '0%.0s' {1..64})"
base_env
export IMAGE_DIGESTS="{\"core-api\":\"${D1}\",\"dr-agent\":\"${D2}\"}"
image="$(sed -n '/^  image:$/,/^  [a-z]/p' <<< "$("$SCRIPT" values)")"
expect "IMAGE_DIGESTS pins core-api" "$image" "      core-api: \"${D1}\""
expect "IMAGE_DIGESTS pins the dr-agent" "$image" "      dr-agent: \"${D2}\""
expect "IMAGE_DIGESTS keeps the tag for the rest" "$image" '    tag: "0123abc"'
rejects "IMAGE_DIGESTS refuses an unknown image" IMAGE_DIGESTS "{\"other\":\"${D1}\"}"
rejects "IMAGE_DIGESTS refuses a tag for a digest" IMAGE_DIGESTS '{"core-api":"latest"}'
rejects "IMAGE_DIGESTS refuses a short digest" IMAGE_DIGESTS '{"core-api":"sha256:abc"}'
rejects "IMAGE_DIGESTS refuses YAML smuggled into a value" IMAGE_DIGESTS "{\"core-api\":\"${D1}\\n  injected: true\"}"
rejects "IMAGE_DIGESTS must be a JSON object" IMAGE_DIGESTS "core-api=${D1}"
rejects "IMAGE_DIGESTS refuses an empty object" IMAGE_DIGESTS '{}'

exit "$FAILED"
