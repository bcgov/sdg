# Sourced by scripts/deploy-values.sh: the GoldDR warm standby's inputs (SDG-801; documented there) and the YAML
# fragments they add. Unset renders today's values.
# shellcheck shell=bash disable=SC2034,SC2154 # sets fragments deploy-values.sh reads; reads its release and site

# dr_fragments: validate the GoldDR inputs and set role and the YAML fragments, each empty when unused: standby_replicas
# (a line for the blocks below that already exist), standby_apps (blocks for the apps that have none), standby_values,
# dr_values, tls_values and tls_global (the global the APIs' CA follows), dr_global, dr_agent and image_digests. Needs
# release, site and backup_s3, which it extends with the marker's repo2 generation, or empties while repo2 is detached.
dr_fragments() {
  check ROLE '^(primary|standby)?$'
  check DR_GENERATION '^([1-9][0-9]{0,5})?$'
  check DR_REPO2 '^(attached|detached)?$'
  check DR_ENABLED '^(true|false)?$'
  check POSTGRES_CUSTOM_TLS '^(true|false)?$'
  check DR_PEER_ADDRESS '^(((25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9]))?$'
  check DR_PEER_PORT '^([1-9][0-9]{0,4})?$'
  [ "${DR_PEER_PORT:-0}" -le 65535 ] || { echo "Invalid DR_PEER_PORT: '${DR_PEER_PORT}'" >&2; exit 1; }
  role="${ROLE:-primary}"
  local dr="${DR_ENABLED:-false}" address="${DR_PEER_ADDRESS:-}" port="${DR_PEER_PORT:-}"
  if { [ -n "$address" ] && [ -z "$port" ]; } || { [ -z "$address" ] && [ -n "$port" ]; }; then
    echo "DR_PEER_ADDRESS and DR_PEER_PORT go together: set both or neither" >&2; exit 1
  fi
  if [ "$dr" = true ] && [ -z "$ENVIRONMENT" ]; then
    echo "DR_ENABLED is for test and prod only, not PRs" >&2; exit 1
  fi
  if [ "$dr" = true ] && [ "${POSTGRES_CUSTOM_TLS:-}" != true ]; then
    echo "DR_ENABLED needs POSTGRES_CUSTOM_TLS=true: both sites must trust the target's CA (KTD4)" >&2; exit 1
  fi
  standby_replicas='' standby_apps='' standby_values='' dr_values='' tls_values='' tls_global='' dr_global=''
  dr_agent=''
  image_digest_fragments
  # The marker's repo2 (KTD6): generation N is <path>-g<N> (1 is today's path); detached leaves repo2 out, so the deploy
  # never re-attaches a bucket the promotion couldn't reach.
  if [ "${DR_REPO2:-attached}" = detached ]; then
    [ "$role" = primary ] || { echo "ROLE=standby needs repo2 attached: it is the standby's fallback" >&2; exit 1; }
    backup_s3=''
  elif [ "${DR_GENERATION:-1}" != 1 ]; then
    [ -n "$backup_s3" ] || { echo "DR_GENERATION ${DR_GENERATION} needs the off-cluster repo (PGBACKREST_S3_ENDPOINT and PGBACKREST_S3_BUCKET)" >&2; exit 1; }
    backup_s3+=$'\n'"      generation: ${DR_GENERATION}"
  fi
  if [ "$role" = standby ]; then
    [ "$dr" = true ] || { echo "ROLE=standby needs DR_ENABLED=true" >&2; exit 1; }
    [ -n "$address" ] || { echo "ROLE=standby needs DR_PEER_ADDRESS and DR_PEER_PORT: the peer it follows" >&2; exit 1; }
    [ -n "$backup_s3" ] || { echo "ROLE=standby needs PGBACKREST_S3_ENDPOINT and PGBACKREST_S3_BUCKET: repo2 is its fallback" >&2; exit 1; }
    standby_replicas=$'\n'"  replicaCount: 0"
    local app
    for app in gateway-api portal-web console-web; do
      standby_apps+=$'\n'"${app}:${standby_replicas}"
    done
    # One instance, PROD's storage (KTD14): a standby needs no Patroni replica of its own.
    standby_values="
  instances:
    replicas: 1
  standby:
    enabled: true
    host: \"${release}-pg-tunnel\"
    port: 5432
    repoName: repo2"
  fi
  if [ "$dr" = true ]; then
    dr_values="
  dr:
    enabled: true
    site: \"${site}\""
    [ -z "$address" ] || dr_values+="
    peerAddress: \"${address}\"
    peerPort: ${port}"
    dr_gate_fragments
  fi
  if [ "${POSTGRES_CUSTOM_TLS:-}" = true ]; then
    tls_values="
  tls:
    customSecret: \"${release}-postgres-tls\"
    customReplicationSecret: \"${release}-postgres-replication-tls\""
    tls_global=$'\n'"  postgresCaSecretName: \"${release}-postgres-tls\""
  fi
}

# dr_gate_fragments: the APIs' dr-gate (global.dr) and the dr-agent chart, from the signed marker on the dr-state
# branch (KTD1, KTD7). DR_STATE_PUBLIC_KEYS (one or more PEM public keys) is required with DR_ENABLED. On GoldDR the
# agent checks Gold's public URL. Needs release, site, server and REPOSITORY.
dr_gate_fragments() {
  local keys="${DR_STATE_PUBLIC_KEYS:-}" line
  [ -n "$keys" ] || { echo "DR_ENABLED needs DR_STATE_PUBLIC_KEYS: the marker's trusted public keys" >&2; exit 1; }
  grep -q -- '-----BEGIN PUBLIC KEY-----' <<< "$keys" \
    || { echo "Invalid DR_STATE_PUBLIC_KEYS: no PEM public key" >&2; exit 1; }
  while IFS= read -r line; do
    [[ "$line" =~ ^(-----(BEGIN|END)\ PUBLIC\ KEY-----|[A-Za-z0-9+/=]+)?$ ]] \
      || { echo "Invalid DR_STATE_PUBLIC_KEYS: only PEM public keys" >&2; exit 1; }
  done <<< "${keys//$'\r'/}"
  dr_global="
  dr:
    enabled: true
    site: \"${site}\"
    target: \"${ENVIRONMENT}\"
    markerUrl: \"https://raw.githubusercontent.com/${REPOSITORY}/dr-state/${ENVIRONMENT}.json\"
    publicKeys: |"
  while IFS= read -r line; do [ -z "$line" ] || dr_global+=$'\n'"      ${line}"; done <<< "${keys//$'\r'/}"
  dr_agent=$'\n'"dr-agent:"$'\n'"  enabled: true"
  [ "$site" != golddr ] || dr_agent+=$'\n'"  peerProbeUrl: \"https://${release}.apps.${server/#golddr./gold.}/\""
}

# image_digest_fragments: IMAGE_DIGESTS, a JSON object of image name to sha256 digest (the deployed-images record of the
# active site's run, KTD8), as global.image.digests, which common.image renders as <name>@<digest>. Empty: tags.
image_digest_fragments() {
  local lines
  image_digests=''
  [ -n "${IMAGE_DIGESTS:-}" ] || return 0
  lines="$(jq -r --argjson names '["portal-web","portal-api","console-web","console-api","gateway-api","core-api","shared-ui","database","edge","pg-tunnel","dr-agent"]' '
    if type == "object" and length > 0 and ((keys - $names) == [])
      and ([.[] | type == "string" and test("^sha256:[0-9a-f]{64}$")] | all)
    then to_entries[] | "      \(.key): \"\(.value)\"" else error("invalid") end' <<< "$IMAGE_DIGESTS" 2>/dev/null)" \
    || { echo "Invalid IMAGE_DIGESTS: a JSON object of this repository's image names to sha256:<64 hex digits>" >&2; exit 1; }
  image_digests=$'\n'"    digests:"$'\n'"${lines}"
}
