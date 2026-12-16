#!/usr/bin/env bash
# The dr-gate initContainer (SDG-801, KTD7) on core-api, portal-api and console-api: exits 0 only when the active-site
# marker names this site, so an API never starts against a database the marker has moved away from. It fails closed:
# an invalid marker, another site, or a URL that never answers exits 1, and the kubelet retries with its own backoff.
#
# It first tries the copy the dr-agent last verified, from its status ConfigMap (mounted at DR_STATUS_DIR, optional):
# re-verified, naming this site and verified less than DR_CACHE_MAX_AGE seconds ago. Otherwise it fetches the marker,
# retrying a failed fetch with capped, jittered backoff, and refuses a sequence below the highest the agent accepted.
#
# Environment: DR_SITE (gold|golddr), DR_TARGET (test|prod), DR_MARKER_URL, DR_STATE_PUBLIC_KEYS; optional
# DR_STATUS_DIR (default /dr-status), DR_CACHE_MAX_AGE (600), DR_GATE_ATTEMPTS (8), DR_GATE_MAX_DELAY (60).
set -euo pipefail

: "${DR_SITE:?}" "${DR_TARGET:?}" "${DR_MARKER_URL:?}" "${DR_STATE_PUBLIC_KEYS:?}"
STATUS="${DR_STATUS_DIR:-/dr-status}"
DR_STATE="${DR_STATE:-dr-state}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# active_site <file> [min sequence]: the verified marker's active site, or nothing
active_site() { "$DR_STATE" verify "$DR_TARGET" "$1" --min-sequence "${2:-0}" 2>"$WORK/reason" | jq -r .active; }

highest=0
[ ! -s "$STATUS/highest-sequence" ] || highest="$(tr -dc 0-9 < "$STATUS/highest-sequence")"
if [ -s "$STATUS/marker.json" ] && [ -s "$STATUS/verified-at" ]; then
  age=$(( $(date +%s) - $(tr -dc 0-9 < "$STATUS/verified-at") ))
  if [ "$age" -ge 0 ] && [ "$age" -lt "${DR_CACHE_MAX_AGE:-600}" ] \
    && [ "$(active_site "$STATUS/marker.json" "${highest:-0}")" = "$DR_SITE" ]; then
    echo "dr-gate: the agent's marker (verified ${age}s ago) names ${DR_SITE}"
    exit 0
  fi
fi

attempts="${DR_GATE_ATTEMPTS:-8}"
for ((attempt = 1; ; attempt++)); do
  if curl -fsS --max-time 10 -o "$WORK/marker.json" "$DR_MARKER_URL" 2>"$WORK/curl"; then break; fi
  if [ "$attempt" -ge "$attempts" ]; then
    echo "dr-gate: no marker from ${DR_MARKER_URL} after ${attempts} attempts: $(cat "$WORK/curl")" >&2
    exit 1
  fi
  delay=$(( 1 << (attempt < 6 ? attempt : 6) ))
  delay=$(( (delay < ${DR_GATE_MAX_DELAY:-60} ? delay : ${DR_GATE_MAX_DELAY:-60}) + RANDOM % 5 ))
  echo "dr-gate: fetching the marker failed (attempt ${attempt}); retrying in ${delay}s" >&2
  sleep "$delay"
done

active="$(active_site "$WORK/marker.json" "${highest:-0}")" || true
if [ -z "$active" ]; then
  echo "dr-gate: the marker is unreadable ($(cat "$WORK/reason")); not starting" >&2
  exit 1
fi
if [ "$active" != "$DR_SITE" ]; then
  echo "dr-gate: the marker names ${active} active; ${DR_SITE} is fenced, not starting" >&2
  exit 1
fi
echo "dr-gate: the marker names ${DR_SITE} active"
