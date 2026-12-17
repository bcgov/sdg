# shellcheck shell=bash
# Sourced by scripts/dr-promote.sh and scripts/dr-failback.sh: the GoldDR runs' primitives (SDG-801, KTD7, KTD11). Each
# cluster is reached through its own kubeconfig, never the current context:
#   TARGET (test|prod), OC_NAMESPACE, KUBECONFIG_GOLD, KUBECONFIG_GOLDDR, OC_SERVER_GOLD, OC_SERVER_GOLDDR, REPOSITORY,
#   DR_STATE_CLONE (a git repository whose origin is this one, over the marker's deploy key), DR_STATE_PUBLIC_KEYS,
#   DR_STATE_SIGNING_KEY; optional SUMMARY (the job summary file).
# Bounds, in seconds, overridable for tests: POLL (10), CACHE_SECONDS (300, raw.githubusercontent.com's max-age),
# AGENT_WAIT (180).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DR_STATE="${HERE}/dr-state.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
POLL="${POLL:-10}"
CACHE_SECONDS="${CACHE_SECONDS:-300}"
AGENT_WAIT="${AGENT_WAIT:-180}"
: "${TARGET:?}" "${OC_NAMESPACE:?}" "${REPOSITORY:?}"
[[ "$TARGET" =~ ^(test|prod)$ ]] || { echo "TARGET must be test or prod" >&2; exit 1; }
RELEASE="sdg-${TARGET}"
CLUSTER="${RELEASE}-postgres"
APIS=("${RELEASE}-core-api" "${RELEASE}-portal-api" "${RELEASE}-console-api")

die() { echo "::error::$*" >&2; exit 1; }
log() { echo "[$(date -u +%H:%M:%S)] $*"; }
# note <markdown line>: the job summary and the log
note() { echo "$*"; [ -z "${SUMMARY:-}" ] || echo "$*" >> "$SUMMARY"; }
other() { if [ "$1" = gold ]; then echo golddr; else echo gold; fi; }

# on <site> <oc args...>: oc against that site's cluster and the target's namespace
on() {
  local site="$1" config
  shift
  config="$([ "$site" = gold ] && echo "${KUBECONFIG_GOLD:?}" || echo "${KUBECONFIG_GOLDDR:?}")"
  KUBECONFIG="$config" oc -n "$OC_NAMESPACE" --request-timeout=30s "$@"
}
reachable() { on "$1" get postgrescluster "$CLUSTER" -o name >/dev/null 2>&1; }

# bounded <seconds> <command...>: the command, killed after that long (exit 124)
bounded() {
  local limit="$1" pid start="$SECONDS"
  shift
  "$@" &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if [ $((SECONDS - start)) -ge "$limit" ]; then kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; return 124; fi
    sleep 1
  done
  wait "$pid"
}
# wait_until <seconds> <command...>: retry every POLL seconds until it succeeds; 1 when the time runs out
wait_until() {
  local limit="$1" start="$SECONDS"
  shift
  until "$@"; do
    [ $((SECONDS - start)) -lt "$limit" ] || return 1
    sleep "$POLL"
  done
}

# --- Preflights. Called inside a preflight that declares the local arrays failures and overridden (bash's dynamic
# scope): failed <reason>; overridable <reason>, which fails unless the run gives an override reason; preflight_result,
# which lists every one and stops on a failure. The reason goes to the summary only: never the marker, never the log.
failed() { failures+=("$1"); }
overridable() { if [ -n "${OVERRIDE_REASON:-}" ]; then overridden+=("$1"); else failed "$1 (an override reason lets it pass)"; fi; }
preflight_result() {
  if [ "${#overridden[@]}" -gt 0 ]; then
    [ -z "${SUMMARY:-}" ] || { echo "- **Overridden** (reason: ${OVERRIDE_REASON}):"; printf '  - %s\n' "${overridden[@]}"; } >> "$SUMMARY"
    printf 'Overridden: %s\n' "${overridden[@]}"
  fi
  if [ "${#failures[@]}" -gt 0 ]; then
    note "- **Preflight failed**, nothing changed:"
    printf '  - %s\n' "${failures[@]}" | while IFS= read -r line; do note "$line"; done
    exit 1
  fi
  note "- Preflight passed"
}
# merge_idle: no deploy of the target running (KTD11): merge.yml for TEST, release.yml for PROD
merge_idle() {
  local workflow
  workflow="$([ "$TARGET" = test ] && echo merge.yml || echo release.yml)"
  [ "$(gh api "repos/${REPOSITORY}/actions/workflows/${workflow}/runs?per_page=30" \
    --jq '[.workflow_runs[] | select(.status != "completed")] | length')" = 0 ]
}

# --- The marker (scripts/dr-state.sh): MARKER is the verified payload of origin's head, HEAD_SHA that head
MARKER="$WORK/marker.json"
HEAD_SHA=''
# marker_load: 1 when the target has no marker yet
marker_load() {
  if ! git -C "$DR_STATE_CLONE" ls-remote --exit-code origin refs/heads/dr-state >/dev/null 2>&1; then
    : > "$MARKER"; HEAD_SHA=''; return 1
  fi
  git -C "$DR_STATE_CLONE" fetch -q origin +refs/heads/dr-state:refs/remotes/origin/dr-state
  HEAD_SHA="$(git -C "$DR_STATE_CLONE" rev-parse origin/dr-state)"
  if ! git -C "$DR_STATE_CLONE" cat-file -e "origin/dr-state:${TARGET}.json" 2>/dev/null; then : > "$MARKER"; return 1; fi
  "$DR_STATE" check-head "$DR_STATE_CLONE" "$TARGET" > "$MARKER" || die "the ${TARGET} marker doesn't verify"
}
m() { jq -r "$1" "$MARKER"; }
step() { jq -r 'if .run == null then "" else .run.step end' "$MARKER"; }
# marker_set <jq filter> [jq options...]: publish the marker transformed by the filter, one sequence on, only over
# HEAD_SHA (a moved head refuses it), then load it again
marker_set() {
  local filter="$1"
  shift
  jq -cS "$@" "(${filter}) | .sequence += 1" "$MARKER" > "$WORK/next.json"
  "$DR_STATE" sign "$TARGET" "$WORK/next.json" > "$WORK/envelope.json"
  "$DR_STATE" write "$DR_STATE_CLONE" "$TARGET" "$WORK/envelope.json" "$HEAD_SHA"
  marker_load
  log "marker: sequence $(m .sequence), $(m .active) active, generation $(m .generation), repo2 $(m .repo2), step $(step || true)"
}
# record <kind> <step> [filter]: the run's next step, recorded before it acts (KTD11)
record() {
  marker_set "${3:-.} | .run = {kind: \$kind, step: \$step}" --arg kind "$1" --arg step "$2"
}

# --- Postgres
leader_of() {
  on "$1" get pods -o name \
    -l "postgres-operator.crunchydata.com/cluster=${CLUSTER},postgres-operator.crunchydata.com/role=master" | head -n1
}
# sql_on <site> <sql>: one value from the site's leader, as the local superuser
sql_on() {
  local pod
  pod="$(leader_of "$1")"
  [ -n "$pod" ] || return 1
  on "$1" exec "$pod" -c database -- psql -d postgres -XAtqc "$2"
}
# repo2_path <generation>: generation 1 is today's path (KTD6)
repo2_path() {
  local base="${PGBACKREST_S3_PATH:-/${CLUSTER}}"
  if [ "$1" -eq 1 ]; then echo "$base"; else echo "${base}-g$1"; fi
}

# --- The fence (KTD7). fence <site>: APIs at zero and the edge in maintenance; the PostgresCluster is a separate step
fence() {
  on "$1" scale deployment "${APIS[@]}" --replicas=0
  on "$1" set env "deployment/${RELEASE}-edge" MAINTENANCE_MODE=on
}
# unfence <site>: the database started, and the APIs and edge as the release's values have them
unfence() {
  local values app
  values="$(KUBECONFIG="$([ "$1" = gold ] && echo "$KUBECONFIG_GOLD" || echo "$KUBECONFIG_GOLDDR")" \
    helm get values "$RELEASE" -n "$OC_NAMESPACE" --all -o json)"
  on "$1" patch postgrescluster "$CLUSTER" --type merge -p '{"spec":{"shutdown":false}}'
  for app in "${APIS[@]}"; do
    on "$1" scale deployment "$app" --replicas="$(jq -r --arg a "${app#"${RELEASE}-"}" '.[$a].replicaCount // 1' <<< "$values")"
  done
  on "$1" set env "deployment/${RELEASE}-edge" \
    MAINTENANCE_MODE="$(jq -r 'if .edge.maintenanceMode == true then "on" else "off" end' <<< "$values")"
}

# --- Probes from inside a cluster: a one-off pod from the dr-agent's own template (its image, service account and
# labels, so its NetworkPolicy egress applies), running a shell command
probe_pod() {
  local site="$1" command="$2" name="dr-probe-$RANDOM$RANDOM" urls="${3:-}"
  on "$site" get cronjob "${RELEASE}-dr-agent" -o json | jq --arg name "$name" --arg cmd "$command" --arg urls "$urls" '
    .spec.jobTemplate.spec.template as $t | {apiVersion: "v1", kind: "Pod",
      metadata: {name: $name, labels: ($t.metadata.labels + {"sdg.gov.bc.ca/dr-probe": "true"})},
      spec: ($t.spec | .restartPolicy = "Never" | .activeDeadlineSeconds = 120
        | .containers = [.containers[0] | .command = ["sh", "-c", $cmd] | .args = []
          | .env = ((.env // []) + [{name: "PROBE_URLS", value: $urls}])])}' > "$WORK/probe.json"
  on "$site" create -f "$WORK/probe.json" >/dev/null
  # Polled, not oc wait: every call carries a 30s request timeout, which would cut a watch short
  POLL=2 wait_until 150 pod_done "$site" "$name" || true
  on "$site" logs "pod/${name}" || true
  on "$site" delete "pod/${name}" --wait=false >/dev/null 2>&1 || true
}
pod_done() { [[ "$(on "$1" get "pod/$2" -o jsonpath='{.status.phase}' 2>/dev/null)" =~ ^(Succeeded|Failed)$ ]]; }
# probe_urls <site> <url...>: "<code> <url>" per URL, from inside the site
probe_urls() {
  # shellcheck disable=SC2016 # expanded in the pod
  probe_pod "$1" 'printf "%s\n" "$PROBE_URLS" | while read -r u; do
    printf "%s %s\n" "$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$u" || true)" "$u"; done' \
    "$(printf '%s\n' "${@:2}")"
}

# --- The agents (KTD7)
agent_suspend() {
  on "$1" patch cronjob "${RELEASE}-dr-agent" --type merge -p '{"spec":{"suspend":true}}' >/dev/null
  wait_until "$AGENT_WAIT" agent_idle "$1" || die "$1's dr-agent still has a Job running"
  log "$1's dr-agent suspended"
}
agent_idle() { [ -z "$(on "$1" get cronjob "${RELEASE}-dr-agent" -o jsonpath='{.status.active}')" ]; }
# marker_seen <site>: the marker read from inside the site verifies, at this sequence or later, naming the same site
marker_seen() {
  # shellcheck disable=SC2016 # expanded in the pod
  probe_pod "$1" 'curl -fsS --max-time 15 "$DR_MARKER_URL"' > "$WORK/seen.json" 2>/dev/null || return 1
  [ "$("$DR_STATE" verify "$TARGET" "$WORK/seen.json" --min-sequence "$(m .sequence)" 2>/dev/null | jq -r .active)" = "$(m .active)" ]
}
# agent_resume <site>: un-suspend once the marker read from inside the site has shown the current one for longer than
# the cache lifetime. First the agent's highest accepted sequence is raised to the current one, so a stale cached marker
# is refused as a replay even before then.
agent_resume() {
  local site="$1" since='' limit=$((CACHE_SECONDS * 3 + 300)) start="$SECONDS"
  on "$site" patch configmap "${RELEASE}-dr-status" --type merge \
    -p "$(jq -cn --arg s "$(m .sequence)" '{data: {"highest-sequence": $s}}')" >/dev/null
  while :; do
    if marker_seen "$site"; then since="${since:-$SECONDS}"; else since=''; fi
    if [ -n "$since" ] && [ $((SECONDS - since)) -ge "$CACHE_SECONDS" ]; then break; fi
    [ $((SECONDS - start)) -lt "$limit" ] || die "${site} hasn't read marker sequence $(m .sequence) for ${CACHE_SECONDS}s; its dr-agent stays suspended"
    sleep "$POLL"
  done
  on "$site" patch cronjob "${RELEASE}-dr-agent" --type merge -p '{"spec":{"suspend":false}}' >/dev/null
  log "${site}'s dr-agent un-suspended"
}
