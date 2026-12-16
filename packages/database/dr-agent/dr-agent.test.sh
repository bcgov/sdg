#!/usr/bin/env bash
# Tests dr-gate.sh and dr-agent.sh (SDG-801, KTD7) with scripts/dr-state.sh and stub curl and kubectl: what the gate
# lets start, and which patches the agent issues.
#
# Usage: packages/database/dr-agent/dr-agent.test.sh
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
STATE="$HERE/../../../scripts/dr-state.sh"
FAILED=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1

openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out key.pem 2>/dev/null
export DR_STATE_SIGNING_KEY DR_STATE_PUBLIC_KEYS DR_STATE="$STATE" DR_TARGET=prod
DR_STATE_SIGNING_KEY="$(cat key.pem)"
DR_STATE_PUBLIC_KEYS="$(openssl pkey -in key.pem -pubout 2>/dev/null)"
# marker <file> <active> <sequence>
marker() { "$STATE" initial prod | jq --arg a "$2" --argjson s "$3" '.active = $a | .sequence = $s' > p.json
  "$STATE" sign prod p.json > "$1"; }
marker gold.json gold 5
marker golddr.json golddr 6
marker old-gold.json gold 4
echo '{"keyId":"x","payload":"e30","sig":"x"}' > invalid.json

mkdir bin
# curl: the marker URL serves $MARKER (fails when unset or with $CURL_FAIL attempts left), Patroni answers JSON, and a
# -w '%{http_code}' probe prints $PROBE_CODE
cat > bin/curl <<'EOF'
#!/usr/bin/env bash
out='' write='' url=''
while [ $# -gt 0 ]; do
  case "$1" in -o) out="$2"; shift ;; -w) write="$2"; shift ;; -*) ;; *) url="$1" ;; esac
  shift
done
echo "curl $url" >> "$CALLS"
case "$url" in
  https://marker*)
    if [ -f fails-left ] && [ "$(cat fails-left)" -gt 0 ]; then echo $(( $(cat fails-left) - 1 )) > fails-left; exit 7; fi
    [ -n "${MARKER:-}" ] || exit 22
    cp "$MARKER" "$out" ;;
  https://10.*) echo '{"state":"running","role":"master","timeline":3,"xlog":{"location":1}}' > "$out" ;;
  *) [ -z "$write" ] || printf '%s' "${PROBE_CODE:-000}" ;;
esac
EOF
# kubectl: logs every call; get answers from $STATUS_JSON, $PG_JSON and a leader pod IP
cat > bin/kubectl <<'EOF'
#!/usr/bin/env bash
echo "kubectl $*" >> "$CALLS"
case "$1 $2" in
  "get configmap") [ -n "${STATUS_JSON:-}" ] && cat "$STATUS_JSON" || exit 1 ;;
  "get postgrescluster") [ "${PG_JSON:-}" = fail ] && exit 1; [ -z "${PG_JSON:-}" ] || cat "$PG_JSON" ;;
  "get pods") printf 10.1.2.3 ;;
esac
EOF
chmod +x bin/curl bin/kubectl
echo '{"spec":{"postgresVersion":17}}' > primary.json
echo '{"spec":{"standby":{"enabled":true}}}' > standby.json
export PATH="$TMP/bin:$PATH" CALLS="$TMP/calls" DR_MARKER_URL=https://marker.example/prod.json DR_RELEASE=sdg-prod

pass() { echo "PASS: $1"; }
failed() { echo "FAIL: $1"; FAILED=1; }
# run <script> <env...>: runs with a fresh call log and status dir; sets STATUS (exit code)
run() { local script="$1"; shift; : > "$CALLS"; rm -f fails-left
  env DR_STATUS_DIR="$TMP/status" DR_GATE_MAX_DELAY=0 "$@" bash "$HERE/$script" > out 2>&1; STATUS=$?; }
expect_exit() { if [ "$STATUS" -eq "$2" ]; then pass "$1"; else failed "$1 (exit $STATUS): $(cat out)"; fi; }
called() { if grep -qF -- "$2" "$CALLS"; then pass "$1"; else failed "$1: no '$2' in $(cat "$CALLS")"; fi; }
not_called() { if grep -qF -- "$2" "$CALLS"; then failed "$1: '$2' was called"; else pass "$1"; fi; }

echo "Gate"
rm -rf status && mkdir status
run dr-gate.sh DR_SITE=gold MARKER=gold.json
expect_exit "starts when the marker names its site" 0
run dr-gate.sh DR_SITE=gold MARKER=golddr.json
expect_exit "refuses when the marker names the other site" 1
run dr-gate.sh DR_SITE=gold MARKER=invalid.json
expect_exit "refuses an invalid marker" 1
run dr-gate.sh DR_SITE=gold DR_GATE_ATTEMPTS=3
expect_exit "gives up after its attempts when the URL never answers" 1
if [ "$(grep -c '^curl https://marker' "$CALLS")" = 3 ]; then pass "tries the URL each attempt"
else failed "tries the URL each attempt"; fi
echo 2 > fails-left
: > "$CALLS"
env DR_STATUS_DIR="$TMP/status" DR_GATE_MAX_DELAY=0 DR_SITE=gold MARKER=gold.json DR_GATE_ATTEMPTS=4 \
  bash "$HERE/dr-gate.sh" > out 2>&1
STATUS=$?
expect_exit "keeps retrying a failing URL and starts once it answers" 0
cp gold.json status/marker.json && date +%s > status/verified-at && echo 5 > status/highest-sequence
run dr-gate.sh DR_SITE=gold
expect_exit "accepts the agent's fresh verified copy" 0
not_called "fetches nothing with a fresh copy" "curl"
echo $(( $(date +%s) - 900 )) > status/verified-at
run dr-gate.sh DR_SITE=gold MARKER=gold.json
called "fetches when the agent's copy is over 10 minutes old" "curl https://marker"
date +%s > status/verified-at
run dr-gate.sh DR_SITE=golddr MARKER=golddr.json
called "fetches when the agent's copy names another site" "curl https://marker"
expect_exit "and starts on the fetched marker naming its site" 0
cp invalid.json status/marker.json
run dr-gate.sh DR_SITE=gold MARKER=gold.json
called "fetches when the agent's copy doesn't verify" "curl https://marker"
echo 6 > status/highest-sequence
run dr-gate.sh DR_SITE=gold MARKER=old-gold.json
expect_exit "refuses a marker older than the highest the agent accepted (a replay)" 1

echo "Agent"
echo '{"data":{"highest-sequence":"5"}}' > status.json
run dr-agent.sh DR_SITE=gold MARKER=golddr.json PG_JSON=primary.json STATUS_JSON=status.json
expect_exit "runs" 0
called "shuts the local PostgresCluster down when the marker names the other site" \
  'kubectl patch postgrescluster sdg-prod-postgres --type merge -p {"spec":{"shutdown":true}}'
called "scales the APIs to zero" "kubectl scale deployment sdg-prod-core-api sdg-prod-portal-api sdg-prod-console-api --replicas=0"
called "puts the edge in maintenance" "kubectl set env deployment/sdg-prod-edge MAINTENANCE_MODE=on"
called "records the marker it verified" '"highest-sequence":"6"'
# Gold's agent, a primary, with a marker naming Gold, an invalid one, none, or an older one naming GoldDR
marker old-golddr.json golddr 4
for case in "its own site:MARKER=gold.json" "an invalid marker:MARKER=invalid.json" "an unreadable URL:MARKER=" \
  "a replayed older marker:MARKER=old-golddr.json"; do
  run dr-agent.sh DR_SITE=gold "${case#*:}" PG_JSON=primary.json STATUS_JSON=status.json
  not_called "issues no patch for ${case%%:*}" "kubectl patch postgrescluster"
  not_called "scales nothing for ${case%%:*}" "kubectl scale"
done
run dr-agent.sh DR_SITE=gold MARKER=golddr.json PG_JSON=standby.json STATUS_JSON=status.json
not_called "leaves a standby alone when the marker names the other site" "kubectl patch postgrescluster"
run dr-agent.sh DR_SITE=gold MARKER=golddr.json PG_JSON=fail STATUS_JSON=status.json
not_called "doesn't fence when it can't read the PostgresCluster" "kubectl scale"
run dr-agent.sh DR_SITE=golddr MARKER=golddr.json PG_JSON=standby.json STATUS_JSON=status.json \
  DR_PEER_PROBE_URL=https://sdg-prod.apps.gold.example/ PROBE_CODE=200
called "records Gold's public URL from GoldDR" '"peer-probe":"200 at '
called "records the leader's Patroni state" '\"state\":\"running\"'
called "writes the status ConfigMap" "kubectl patch configmap sdg-prod-dr-status --type merge"

exit "$FAILED"
