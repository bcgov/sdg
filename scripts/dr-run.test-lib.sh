# shellcheck shell=bash
# Sourced by the GoldDR run tests (scripts/dr-promote.test.sh, scripts/dr-failback.test.sh): a sandbox with the run's scripts, a real dr-state branch
# in a local bare origin with a throwaway signing key, and stateful stub oc, helm, gh and curl. Each site's state is a
# directory, $S/gold and $S/golddr: pc.json (the PostgresCluster), status.json, and flag files that change the stubs'
# answers (down, switch-hangs, ocio-down, badlogin, archive-stuck, received, ...), and pvcs and kept, its PVCs. Every stub call is logged in $LOG as "<site> <command>".
set -uo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
S="$TMP/state" LOG="$TMP/log" BIN="$TMP/bin" ORIGIN="$TMP/origin.git" CLONE="$TMP/clone"
mkdir -p "$TMP/scripts" "$TMP/packages/database/migrations/meta" "$BIN" "$TMP/kube"
for f in dr-promote.sh dr-promote-preflight.sh dr-failback.sh dr-failback-preflight.sh dr-check.sh dr-run-lib.sh \
  dr-run-steps.sh dr-state.sh; do cp "$SRC/$f" "$TMP/scripts/"; done
echo '{"entries":[{"tag":"0007_flags","when":1765000000000}]}' > "$TMP/packages/database/migrations/meta/_journal.json"
touch "$TMP/kube/gold" "$TMP/kube/golddr"
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$TMP/key.pem" 2>/dev/null
DR_STATE_SIGNING_KEY="$(cat "$TMP/key.pem")"
DR_STATE_PUBLIC_KEYS="$(openssl pkey -in "$TMP/key.pem" -pubout)"
export DR_STATE_SIGNING_KEY DR_STATE_PUBLIC_KEYS S LOG ORIGIN

# deploy.sh and deploy-values.sh: log what the deploy would get; outputs as deploy-values.sh's for the site
# shellcheck disable=SC2016 # expanded when the stubs run
printf '%s\n' '#!/usr/bin/env bash' \
  'echo "deploy SITE=$SITE ROLE=$ROLE DR_RUN=$DR_RUN DR_GENERATION=$DR_GENERATION DR_REPO2=$DR_REPO2 IMAGE_DIGESTS=$IMAGE_DIGESTS" >> "$LOG"' \
  '[ ! -e "$S/deploy-fails" ] || exit 1' 'd="$S/$SITE"; [ ! -e "$d/pc.json" ] || exit 0' \
  'path="/sdg-test-postgres$([ "$DR_GENERATION" = 1 ] || echo "-g$DR_GENERATION")"' \
  'jq --arg r "$ROLE" --arg p "$path" ".spec.standby = {enabled: (\$r == \"standby\")} | .spec.backups.pgbackrest.global[\"repo2-path\"] = \$p" "$S/base.json" > "$d/pc.json"' \
  '[ "$ROLE" = standby ] && echo t > "$d/recovery" || echo f > "$d/recovery"; cp "$S/base-pvcs" "$d/pvcs"' > "$TMP/scripts/deploy.sh"
# shellcheck disable=SC2016 # likewise
printf '%s\n' '#!/usr/bin/env bash' '[ "$1" = outputs ] || exit 0' 'host="sdg-${ENVIRONMENT}.apps.${SITE}.example"' \
  'echo "release=sdg-${ENVIRONMENT}"; echo "url=https://${host}"; echo "console_url=https://${host/sdg-/sdg-console-}"' \
  'echo "gateway_url=https://${host/sdg-/sdg-gateway-}"; echo "values_file=charts/sdg/values-${ENVIRONMENT}.yaml"' \
  > "$TMP/scripts/deploy-values.sh"

cat > "$BIN/oc" <<'EOF'
#!/usr/bin/env bash
site="$(basename "$KUBECONFIG")" d="$S/$(basename "$KUBECONFIG")"
shift 3 # -n <namespace> --request-timeout=30s
echo "${site} oc $*" >> "$LOG"
[ ! -e "$d/down" ] || exit 1
pc() { cat "$d/pc.json"; }
setpc() { jq "$1" "$d/pc.json" > "$d/pc.next" && mv "$d/pc.next" "$d/pc.json"; }
arg_after() { local want="$1"; shift; while [ $# -gt 0 ]; do [ "$1" != "$want" ] || { echo "$2"; return; }; shift; done; }
case "$1 $2" in
  "get postgrescluster") [ -e "$d/pc.json" ] || { [[ "$*" == *ignore-not-found* ]]; exit; }
    if [[ "$*" == *"-o name"* ]]; then echo postgrescluster/x; else pc; fi ;;
  "delete postgrescluster") rm -f "$d/pc.json" "$d/stopped"; : > "$d/pvcs" ;;
  "get pvc") case "$*" in *dr-kept*) cat "$d/kept" 2>/dev/null ;; *data=postgres*) grep pgdata "$d/pvcs" || true ;; *) cat "$d/pvcs" ;; esac ;;
  "patch persistentvolumeclaim/"*) grep -vxF "$2" "$d/pvcs" > "$d/pvcs.next"; mv "$d/pvcs.next" "$d/pvcs"; echo "$2" >> "$d/kept" ;;
  "patch postgrescluster")
    if [ "$(arg_after --type "$@")" = json ]; then
      setpc '.spec.standby.enabled = false | del(.spec.standby.repoName) | .spec.backups.pgbackrest.repos |= map(select(.name != "repo2"))
        | .spec.backups.pgbackrest.global |= with_entries(select(.key | startswith("repo2-") | not))'
    else setpc ". * $(arg_after -p "$@")"; fi
    [ "$(jq -r '.spec.standby.enabled' "$d/pc.json")" != false ] || echo f > "$d/recovery"
    case "$*" in *'"shutdown":true'*) touch "$d/stopped" ;; *'"shutdown":false'*) rm -f "$d/stopped" ;; esac ;;
  "annotate postgrescluster") last="${*: -1}" id="${last##*=}"
    [ -e "$d/backup-fails" ] && ok=0 || ok=1
    setpc ".status.pgbackrest.manualBackup = {id: \"$id\", finished: true, succeeded: $ok}" ;;
  "get pods") [ -e "$d/stopped" ] || echo "pod/${site}-leader" ;;
  "exec -i") IFS= read -r password
    user="${*: -2:1}"; [ "$password" = "pw-$user" ] || exit 1
    grep -qx "$user" "$d/badlogin" 2>/dev/null && [ ! -e "$d/reset-$user" ] && exit 1; echo 1 ;;
  "exec "*)
    sql="${*: -1}"
    case "$*" in
      *repo-ls*) [ ! -e "$d/ocio-down" ] ;;
      *"info --output=json"*) echo "[{\"archive\":[{\"max\":\"00000001000000000000000$([ -e "$d/archive-stuck" ] && echo 4 || echo 5)\"}]}]" ;;
      *conf.d*) echo "repo2-path=$(jq -r '.spec.backups.pgbackrest.global["repo2-path"] // ""' "$d/pc.json")" ;;
      *pg_switch_wal*) [ ! -e "$d/switch-hangs" ] || sleep 5; echo 0/5000000 ;;
      *"replay_lsn() >="*) cat "$d/past" 2>/dev/null || echo t ;;
      *"receive_lsn() >="*) cat "$d/received" 2>/dev/null || echo t ;;
      *pg_walfile_name*) echo 000000010000000000000005 ;;
      *"timeline_id from"*) echo 1 ;;
      *pg_read_file*) printf '1\t0/4F00000\tno recovery target specified\n' ;;
      *pg_wal_lsn_diff*) cat "$d/gap" 2>/dev/null || echo 1048576 ;;
      *pg_stat_wal_receiver*) echo streaming ;;
      *pg_current_wal_lsn*) echo 0/5000100 ;;
      *pg_is_in_recovery*) cat "$d/recovery" 2>/dev/null || echo t ;;
      *xact_replay_timestamp*) echo '2026-12-16 10:00:00+00' ;;
      *receive_lsn*) echo 0/5100000 ;;
      *replay_lsn*) echo 0/5000060 ;;
      *drizzle*) echo 1765000000000 ;;
      *) echo "unexpected exec: $sql" >&2; exit 1 ;;
    esac ;;
  "get configmap") case "$3" in *dr-status) cat "$d/status.json" ;; *) echo '{"signed":"live"}' ;; esac ;;
  "patch cronjob") jq -r '.spec.suspend' <<< "$(arg_after -p "$@")" > "$d/suspend" ;;
  "get cronjob") if [[ "$*" == *active* ]]; then :; else
    echo '{"spec":{"jobTemplate":{"spec":{"template":{"metadata":{"labels":{"app":"dr"}},"spec":{"containers":[{"name":"a"}]}}}}}}'; fi ;;
  "create -f") cp "$3" "$d/probe.json" ;;
  "get pod/"*) echo Succeeded ;;
  "logs "*) if jq -e '.spec.containers[0].command[2] | contains("DR_MARKER_URL")' "$d/probe.json" >/dev/null; then
      git -C "$ORIGIN" show "dr-state:${TARGET}.json"
    else jq -r '.spec.containers[0].env[] | select(.name == "PROBE_URLS") | .value' "$d/probe.json" | while read -r u; do
      case "$u" in */sys/health*) c=200 ;; */v2/) c=401 ;; *openid*) c="$(cat "$d/keycloak" 2>/dev/null || echo 200)" ;; *) c=200 ;; esac
      echo "$c $u"; done; fi ;;
  "get secret") if [[ "$*" == *verifier* ]]; then echo v; else user="${3##*-}"
    jq -cn --arg p "pw-$user" --arg u "$user" '{data: {password: ($p | @base64), dbname: ($u | @base64)}}'; fi ;;
  "patch secret") touch "$d/reset-${3##*-}" ;;
esac
EOF
cat > "$BIN/helm" <<'EOF'
#!/usr/bin/env bash
echo "$(basename "$KUBECONFIG") helm $*" >> "$LOG"
echo '{"global":{"image":{"digests":{"core-api":"sha256:live"}}},"core-api":{"replicaCount":2},"edge":{"maintenanceMode":false}}'
EOF
# gh: MERGE_RUNNING unfinished deploy runs; one deployed-images artifact (NO_ARTIFACT: none) from a merge or release run
cat > "$BIN/gh" <<'EOF'
#!/usr/bin/env bash
echo "gh $*" >> "$LOG"
case "$*" in
  *workflows/*/runs*) echo "${MERGE_RUNNING:-0}" ;;
  *artifacts?name=dr-check-ready*) [ -n "${NO_READY:-}" ] || echo 201 ;;
  *actions/artifacts*) [ -n "${NO_ARTIFACT:-}" ] || echo 101 ;;
  *actions/runs/201*) echo 201 ;;
  "run download 201"*) mkdir -p "${*: -1}"; jq -cn --argjson at "$(date +%s)" '[{at: $at, healthy: true, posted: true}]' > "${*: -1}/history.json" ;;
  *actions/runs/101*) [[ "$*" == *"$( [ "$TARGET" = test ] && echo merge.yml || echo release.yml)"* ]] && echo 101 ;;
  "run download"*) mkdir -p "${*: -1}"; echo '{"core-api":"sha256:gold"}' > "${*: -1}/images.json" ;;
esac
EOF
# curl: Gold's portal answers GOLD_CODE (503 by default); the rest as their checks want
cat > "$BIN/curl" <<'EOF'
#!/usr/bin/env bash
url="${*: -1}"
case "$url" in
  *apps.gold.*) printf '%s' "${GOLD_CODE:-503}" ;;
  */) printf 200 ;;
  *) printf 401 ;;
esac
EOF
chmod +x "$BIN"/* "$TMP"/scripts/*.sh

git init -q --bare "$ORIGIN"
git init -q "$CLONE" && git -C "$CLONE" remote add origin "$ORIGIN"

# fresh: both sites as a newly set-up pair (Gold primary at generation 1, GoldDR its streaming standby), no marker
fresh() {
  rm -rf "$S" && mkdir -p "$S/gold" "$S/golddr"
  : > "$LOG"
  local base='{"spec":{"users":[{"name":"core"},{"name":"portal"},{"name":"console"}],"backups":{"pgbackrest":{"global":{"repo2-path":"/sdg-test-postgres"},"repos":[{"name":"repo1"},{"name":"repo2"}]}}},"status":{"pgbackrest":{"repos":[{"name":"repo1","stanzaCreated":true},{"name":"repo2","stanzaCreated":true}]}}}'
  echo "$base" > "$S/base.json"
  printf 'persistentvolumeclaim/%s\n' sdg-test-postgres-00-abcd-pgdata sdg-test-postgres-repo1 > "$S/base-pvcs"
  cp "$S/base-pvcs" "$S/gold/pvcs" && cp "$S/base-pvcs" "$S/golddr/pvcs"
  jq '.spec.standby = {enabled: false}' <<< "$base" > "$S/gold/pc.json"
  jq '.spec.standby = {enabled: true, host: "sdg-test-pg-tunnel", repoName: "repo2"}' <<< "$base" > "$S/golddr/pc.json"
  echo f > "$S/gold/recovery"
  jq -cn --arg at "$(date +%s)" '{data: {"peer-probe": "503 \($at)", "patroni.json": "{\"role\":\"standby_leader\",\"replication_state\":\"streaming\"}"}}' \
    > "$S/golddr/status.json"
  cp "$S/golddr/status.json" "$S/gold/status.json"
  git -C "$ORIGIN" update-ref -d refs/heads/dr-state 2>/dev/null || true
}
# marker <jq filter>: publish the target's marker as the initial one transformed by the filter, as the next commit
marker() {
  local work="$TMP/m" seq
  rm -rf "$work" && git clone -q "$ORIGIN" "$work" 2>/dev/null
  git -C "$work" checkout -q dr-state 2>/dev/null || git -C "$work" checkout -q --orphan dr-state
  seq="$( (git -C "$ORIGIN" log --oneline dr-state 2>/dev/null || true) | wc -l)"
  "$TMP/scripts/dr-state.sh" initial test | jq -cS "$1 | .sequence = $((seq + 1))" > "$TMP/p.json"
  "$TMP/scripts/dr-state.sh" sign test "$TMP/p.json" > "$work/test.json"
  git -C "$work" add test.json && git -C "$work" -c user.name=t -c user.email=t@example.com commit -qm m
  git -C "$work" push -q origin HEAD:refs/heads/dr-state
}
# run_dr <script> <action> [VAR=value...]: the run, output in $TMP/out, summary in $TMP/summary
promote() { run_dr dr-promote.sh "$@"; }
failback() { run_dr dr-failback.sh "$@"; }
run_dr() {
  local script="$1" action="$2"
  shift 2
  : > "$TMP/summary"
  (cd "$TMP" && env PATH="$BIN:$PATH" TARGET=test OC_NAMESPACE=d62e77-test REPOSITORY=bcgov/sdg \
    KUBECONFIG_GOLD="$TMP/kube/gold" KUBECONFIG_GOLDDR="$TMP/kube/golddr" OC_SERVER_GOLD=https://api.gold.example:6443 \
    OC_SERVER_GOLDDR=https://api.golddr.example:6443 DR_STATE_CLONE="$CLONE" SUMMARY="$TMP/summary" GH_TOKEN=x \
    PGBACKREST_S3_ENDPOINT=s3.example PGBACKREST_S3_BUCKET=b KEYCLOAK_ISSUER_URL=https://sso.example/realms/r \
    KEYCLOAK_CLIENT_ID=portal KEYCLOAK_CONSOLE_CLIENT_ID=console POLL=0 HOLD_POLL=0 CACHE_SECONDS=0 AGENT_WAIT=1 \
    WAL_SWITCH_WAIT=2 REPLAY_WAIT=1 CATCHUP_WAIT=2 CONFIG_WAIT=1 PROMOTE_WAIT=1 BACKUP_WAIT=1 LOGIN_WAIT=1 MERGE_WAIT=1 \
    SHUTDOWN_WAIT=1 DELETE_WAIT=1 ARCHIVE_WAIT=1 "$@" "scripts/${script}" "$action") > "$TMP/out" 2>&1
}
# current: origin's verified test marker payload
current() { git -C "$ORIGIN" show dr-state:test.json > "$TMP/cur.json" && "$TMP/scripts/dr-state.sh" verify test "$TMP/cur.json"; }
