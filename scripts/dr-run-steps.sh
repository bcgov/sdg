# shellcheck shell=bash
# Sourced after scripts/dr-run-lib.sh by the GoldDR runs: the database, backup, login, deploy and smoke steps (SDG-801,
# KTD6, KTD11, KTD12). Reads the deploy's variables (scripts/deploy-values.sh) and, per site, DR_PEER_ADDRESS_<SITE>
# and DR_PEER_PORT_<SITE>; IMAGE_DIGESTS for a deploy; ASSUME_REPO2_LOST (TEST only). Bounds, in seconds:
# CONFIG_WAIT (300), PROMOTE_WAIT (600), BACKUP_WAIT (3600), LOGIN_WAIT (180).
CONFIG_WAIT="${CONFIG_WAIT:-300}"
PROMOTE_WAIT="${PROMOTE_WAIT:-600}"
BACKUP_WAIT="${BACKUP_WAIT:-3600}"
LOGIN_WAIT="${LOGIN_WAIT:-180}"

pc() { on "$1" get postgrescluster "$CLUSTER" -o json; }

# pgbackrest_on <site> <args...>: pgBackRest in the site's repo host
pgbackrest_on() { on "$1" exec "${CLUSTER}-repo-host-0" -c pgbackrest -- pgbackrest "${@:2}"; }
# repo2_readable <site> <generation>: OCIO answers for that generation's path from the site (KTD6). The repo's options
# are given in full, so it also works while the site's PostgresCluster has no repo2.
repo2_readable() {
  [ "${ASSUME_REPO2_LOST:-false}" != true ] || return 1
  bounded 60 pgbackrest_on "$1" --repo=2 --repo2-type=s3 --repo2-s3-uri-style=path \
    --repo2-s3-endpoint="${PGBACKREST_S3_ENDPOINT:?}" --repo2-s3-bucket="${PGBACKREST_S3_BUCKET:?}" \
    --repo2-s3-region="${PGBACKREST_S3_REGION:-us-east-1}" --repo2-path="$(repo2_path "$2")" repo-ls >/dev/null 2>&1
}
# newest_archived <site>: the newest WAL segment in the site's configured repo2, as LLLLLLLLSSSSSSSS
newest_archived() {
  pgbackrest_on "$1" --stanza=db --repo=2 info --output=json | jq -r '[.[0].archive[]?.max // empty] | last // empty' \
    | cut -c9-24
}
# segment_of <lsn>: the 16MiB segment holding it, as LLLLLLLLSSSSSSSS
segment_of() { local log="${1%/*}" off="${1#*/}"; printf '%08X%08X' "0x${log}" $((0x${off} >> 24)); }

# set_repo2_path <site> <generation>: patch repo2-path while the site is a standby, then confirm the database
# container's pgBackRest config has it (KTD6, step 2). Nothing to do when it's already there.
config_has() {
  local pod
  pod="$(leader_of "$1")"
  [ -n "$pod" ] && on "$1" exec "$pod" -c database -- sh -c 'cat /etc/pgbackrest/conf.d/*.conf' 2>/dev/null \
    | grep -qx "repo2-path=$2"
}
set_repo2_path() {
  local path
  path="$(repo2_path "$2")"
  if [ "$(pc "$1" | jq -r '.spec.backups.pgbackrest.global["repo2-path"] // empty')" != "$path" ]; then
    on "$1" patch postgrescluster "$CLUSTER" --type merge \
      -p "$(jq -cn --arg p "$path" '{spec: {backups: {pgbackrest: {global: {"repo2-path": $p}}}}}')" >/dev/null
  fi
  wait_until "$CONFIG_WAIT" config_has "$1" "$path" || die "$1's pgBackRest config doesn't show repo2-path=${path}"
  log "$1: repo2-path is ${path}"
}

# promote_db <site> <attached|detached>: the database patch (standby.enabled false), then a writable leader. Detached
# leaves repo2 out in the same patch, so archive-push never waits on an unreachable bucket (KTD6).
promote_db() {
  if [ "$2" = attached ]; then
    on "$1" patch postgrescluster "$CLUSTER" --type merge -p '{"spec":{"standby":{"enabled":false}}}' >/dev/null
  else
    pc "$1" | jq -c '.spec as $s | [{op: "replace", path: "/spec/standby/enabled", value: false}]
      + (if $s.standby.repoName then [{op: "remove", path: "/spec/standby/repoName"}] else [] end)
      + ([$s.backups.pgbackrest.repos | to_entries[] | select(.value.name == "repo2")
          | {op: "remove", path: "/spec/backups/pgbackrest/repos/\(.key)"}] | reverse)
      + [$s.backups.pgbackrest.global // {} | keys[] | select(startswith("repo2-"))
          | {op: "remove", path: "/spec/backups/pgbackrest/global/\(.)"}]' > "$WORK/detach.json"
    on "$1" patch postgrescluster "$CLUSTER" --type json --patch-file "$WORK/detach.json" >/dev/null
  fi
  wait_until "$PROMOTE_WAIT" writable "$1" || die "$1 has no writable leader ${PROMOTE_WAIT}s after the patch"
  log "$1: the database is writable"
}
writable() { [ "$(sql_on "$1" 'select pg_is_in_recovery()' 2>/dev/null)" = f ]; }
is_standby() { [ "$(pc "$1" | jq -r '.spec.standby.enabled // false')" = true ]; }

# full_backup <site> <repo>: PGO's stanza for the repo, then a manual full backup, as the runbook's first-time setup
stanza_created() {
  [ "$(pc "$1" | jq -r --arg r "$2" '[.status.pgbackrest.repos[]? | select(.name == $r) | .stanzaCreated] | first // false')" = true ]
}
backup_done() {
  pc "$1" | jq -e --arg id "$2" '.status.pgbackrest.manualBackup | .id == $id and .finished == true' >/dev/null
}
full_backup() {
  local id
  wait_until "$PROMOTE_WAIT" stanza_created "$1" "$2" || die "$1: PGO hasn't created ${2}'s stanza"
  id="dr-$(date +%s)"
  on "$1" patch postgrescluster "$CLUSTER" --type merge \
    -p "$(jq -cn --arg r "$2" '{spec: {backups: {pgbackrest: {manual: {repoName: $r, options: ["--type=full"]}}}}}')" >/dev/null
  on "$1" annotate postgrescluster "$CLUSTER" --overwrite "postgres-operator.crunchydata.com/pgbackrest-backup=${id}" >/dev/null
  wait_until "$BACKUP_WAIT" backup_done "$1" "$id" || die "$1: the full backup to $2 didn't finish"
  pc "$1" | jq -e --arg id "$id" '.status.pgbackrest.manualBackup.succeeded // 0 >= 1' >/dev/null \
    || die "$1: the full backup to $2 failed (oc get jobs)"
  log "$1: full backup to $2 done"
}

# --- Logins (KTD12): PGO sets each role's password from its -pguser- Secret on the first writable reconcile. A login is
# tested with the Secret's password on stdin, never in an argument or the log.
login_ok() {
  local secret pod
  secret="$(on "$1" get secret "${CLUSTER}-pguser-$2" -o json)" || return 1
  pod="$(leader_of "$1")"
  # shellcheck disable=SC2016 # expanded in the pod
  jq -r '.data.password // "" | @base64d' <<< "$secret" | on "$1" exec -i "$pod" -c database -- sh -c \
    'IFS= read -r PGPASSWORD; export PGPASSWORD; exec psql -h localhost -U "$1" -d "$2" -XAtqc "select 1"' sh "$2" \
    "$(jq -r '.data.dbname // "" | @base64d' <<< "$secret")" >/dev/null 2>&1
}
all_logins_ok() { local user; for user in $USERS; do login_ok "$1" "$user" || return 1; done; }
refilled() { [ -n "$(on "$1" get secret "${CLUSTER}-pguser-$2" -o jsonpath='{.data.verifier}')" ]; }
check_logins() {
  local user
  USERS="$(pc "$1" | jq -r '.spec.users[].name')"
  if wait_until "$LOGIN_WAIT" all_logins_ok "$1"; then log "$1: every app login works"; return; fi
  for user in $USERS; do
    login_ok "$1" "$user" && continue
    note "- ${user}'s login failed; its password was reset, as procedure C does"
    on "$1" patch secret "${CLUSTER}-pguser-${user}" --type merge -p '{"data":{"password":"","verifier":""}}' >/dev/null
    wait_until "$LOGIN_WAIT" refilled "$1" "$user" || die "PGO hasn't refilled ${CLUSTER}-pguser-${user}"
    wait_until "$LOGIN_WAIT" login_ok "$1" "$user" || die "${user} still can't log in to $1 after the reset"
  done
}

# --- Deploy and smoke. site_env <site>: the deploy's inputs for that site, exported
site_env() {
  local upper
  upper="$(tr '[:lower:]' '[:upper:]' <<< "$1")"
  export ENVIRONMENT="$TARGET" SITE="$1" TAG="${TAG:-dr}" REPOSITORY
  OC_SERVER="$([ "$1" = gold ] && echo "${OC_SERVER_GOLD:?}" || echo "${OC_SERVER_GOLDDR:?}")"
  DR_PEER_ADDRESS="$(eval "echo \"\${DR_PEER_ADDRESS_${upper}:-}\"")"
  DR_PEER_PORT="$(eval "echo \"\${DR_PEER_PORT_${upper}:-}\"")"
  export OC_SERVER DR_PEER_ADDRESS DR_PEER_PORT
}
# deploy_site <site> <role> <run kind>: the charts at IMAGE_DIGESTS, with the marker's generation and repo2, never
# rolled back (scripts/deploy.sh with DR_RUN). The manifest is the site's live one, which the re-signer keeps fresh.
deploy_site() {
  (
    site_env "$1"
    DR_GENERATION="$(m .generation)" DR_REPO2="${DEPLOY_REPO2:-$(m .repo2)}"
    export ROLE="$2" DR_RUN="$3" DR_GENERATION DR_REPO2
    export KUBECONFIG
    KUBECONFIG="$([ "$1" = gold ] && echo "$KUBECONFIG_GOLD" || echo "$KUBECONFIG_GOLDDR")"
    while IFS='=' read -r key value; do export "${key}=${value}"; done < <("${HERE}/deploy-values.sh" outputs)
    export DEPLOY_VALUES="${WORK}/deploy-values.yaml" SHARED_UI_DIR="${WORK}/shared-ui"
    "${HERE}/deploy-values.sh" values > "$DEPLOY_VALUES"
    mkdir -p "$SHARED_UI_DIR"
    on "$1" get configmap "${RELEASE}-shared-ui-manifest" -o jsonpath='{.data.manifest\.json}' > "${SHARED_UI_DIR}/manifest.json"
    [ -s "${SHARED_UI_DIR}/manifest.json" ] || die "$1 has no live shared-ui manifest to keep"
    "${HERE}/deploy.sh"
  )
}
# live_digests <site>: the image digests the site's release runs now, from its Helm values, into $WORK/images.json
live_digests() {
  KUBECONFIG="$([ "$1" = gold ] && echo "$KUBECONFIG_GOLD" || echo "$KUBECONFIG_GOLDDR")" \
    helm get values "$RELEASE" -n "$OC_NAMESPACE" --all -o json \
    | jq -ce '.global.image.digests | select(type == "object" and length > 0)' > "$WORK/images.json"
}
# site_urls <site>: url=, console_url= and gateway_url= lines
site_urls() { ( site_env "$1"; "${HERE}/deploy-values.sh" outputs | grep -E '^(url|console_url|gateway_url)=' ); }
# smoke <site>: from the runner, the portal answers (the app, or the maintenance placeholder when that's on) and its and
# the gateway's APIs answer an unauthenticated call themselves (401), or the maintenance 503
smoke() {
  local url gateway code failed=0
  url="$(site_urls "$1" | sed -n 's/^url=//p')" gateway="$(site_urls "$1" | sed -n 's/^gateway_url=//p')"
  for check in "${url}/ 200" "${url}/api/auth/me 401" "${gateway}/api/v1/gateway/me 401"; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "${check% *}" || true)"
    if [ "$code" = "${check#* }" ] || [ "$code" = 503 ]; then log "smoke: ${check% *} ${code}"
    else echo "::error::smoke: ${check% *} answered ${code:-nothing}, not ${check#* }"; failed=1; fi
  done
  return "$failed"
}
