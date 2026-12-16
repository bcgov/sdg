#!/usr/bin/env bash
# The dr-agent CronJob (SDG-801, KTD7), every minute on each site where DR is enabled:
#   - Fences: when the marker verifies and names the other site, and the local PostgresCluster isn't a standby, it shuts
#     the PostgresCluster down, scales the APIs to zero and puts the edge in maintenance. An unreadable marker changes
#     nothing, so a GitHub outage never fences the active site.
#   - Reports, in the <release>-dr-status ConfigMap (the chart creates it empty; the agent owns its data): the last
#     marker it verified, when, and the highest sequence it has accepted (older signed markers are then refused, here
#     and by the gate); the local leader's Patroni state; on GoldDR, whether Gold's public URL answers.
#
# Environment: DR_SITE, DR_TARGET, DR_MARKER_URL, DR_STATE_PUBLIC_KEYS, DR_RELEASE; optional DR_PEER_PROBE_URL.
# RBAC (scripts/setup-openshift.sh, U9): get/patch on the PostgresCluster, the three API Deployments, the edge
# Deployment (and their scale) and the status ConfigMap; list pods.
set -euo pipefail

: "${DR_SITE:?}" "${DR_TARGET:?}" "${DR_MARKER_URL:?}" "${DR_STATE_PUBLIC_KEYS:?}" "${DR_RELEASE:?}"
DR_STATE="${DR_STATE:-dr-state}"
CLUSTER="${DR_RELEASE}-postgres"
STATUS="${DR_RELEASE}-dr-status"
APIS=("${DR_RELEASE}-core-api" "${DR_RELEASE}-portal-api" "${DR_RELEASE}-console-api")
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
now="$(date +%s)"
log() { echo "dr-agent: $*" >&2; }
# data: the status keys this run sets, as a JSON object; set_data <key> <value> adds one
echo '{}' > "$WORK/data"
set_data() { jq --arg k "$1" --arg v "$2" '.[$k] = $v' "$WORK/data" > "$WORK/data.next" && mv "$WORK/data.next" "$WORK/data"; }
set_data checked-at "$now"

highest="$(kubectl get configmap "$STATUS" -o json 2>/dev/null | jq -r '.data["highest-sequence"] // empty' | tr -dc 0-9 || true)"
highest="${highest:-0}"

# The marker: one try a run; the next run is a minute away
marker_state=unreadable
if ! curl -fsS --max-time 10 -o "$WORK/marker.json" "$DR_MARKER_URL" 2>"$WORK/err"; then
  log "no marker from ${DR_MARKER_URL}: $(cat "$WORK/err")"
elif ! "$DR_STATE" verify "$DR_TARGET" "$WORK/marker.json" --min-sequence "$highest" > "$WORK/payload" 2>"$WORK/err"; then
  log "the marker is unreadable: $(cat "$WORK/err")"
else
  marker_state=verified
  set_data marker.json "$(cat "$WORK/marker.json")"
  set_data verified-at "$now"
  set_data highest-sequence "$(jq .sequence "$WORK/payload")"
  set_data active "$(jq -r .active "$WORK/payload")"
fi
set_data marker-state "$marker_state"

# fence: the marker names the other site; stop this site's writes unless its database already follows the other
fence() {
  local live
  if ! live="$(kubectl get postgrescluster "$CLUSTER" --ignore-not-found -o json 2>"$WORK/err")"; then
    log "can't read PostgresCluster ${CLUSTER}, not fencing: $(cat "$WORK/err")"
    set_data fence "unknown: PostgresCluster unreadable"
    return 0
  fi
  if [ -z "$live" ] || [ "$(jq -r '.spec.standby.enabled // false' <<< "$live")" = true ]; then
    set_data fence "not needed: ${CLUSTER} is a standby or absent"
    return 0
  fi
  log "the marker names $(jq -r .active "$WORK/payload") active and ${CLUSTER} is a primary: fencing ${DR_SITE}"
  kubectl patch postgrescluster "$CLUSTER" --type merge -p '{"spec":{"shutdown":true}}'
  kubectl scale deployment "${APIS[@]}" --replicas=0
  kubectl set env "deployment/${DR_RELEASE}-edge" MAINTENANCE_MODE=on
  set_data fence "fenced at ${now}"
}
if [ "$marker_state" = verified ] && [ "$(jq -r .active "$WORK/payload")" != "$DR_SITE" ]; then fence; fi

# Patroni's view from the local leader (a standby leader too). Informational only, never a fencing input, so the
# certificate isn't checked: Patroni's REST API serves PGO's cluster certificate, which this pod doesn't mount.
leader="$(kubectl get pods -l "postgres-operator.crunchydata.com/cluster=${CLUSTER},postgres-operator.crunchydata.com/role=master" \
  -o jsonpath='{.items[0].status.podIP}' 2>/dev/null || true)"
if [ -n "$leader" ] && curl -fsSk --max-time 5 -o "$WORK/patroni.json" "https://${leader}:8008/patroni" 2>/dev/null \
  && jq -e . "$WORK/patroni.json" >/dev/null 2>&1; then
  set_data patroni.json "$(jq -c '{state, role, timeline, xlog, replication_state, server_version}' "$WORK/patroni.json")"
else
  set_data patroni.json '{"state":"unreachable"}'
fi

# GoldDR's view of Gold's public URL, for the promote decision (KTD7)
if [ -n "${DR_PEER_PROBE_URL:-}" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$DR_PEER_PROBE_URL" 2>/dev/null || true)"
  set_data peer-probe "${code:-000} at ${now}"
fi

kubectl patch configmap "$STATUS" --type merge -p "$(jq -c '{data: .}' "$WORK/data")" >/dev/null \
  || { log "can't write ConfigMap ${STATUS}"; exit 1; }
log "marker ${marker_state}; status written"
