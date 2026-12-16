#!/usr/bin/env bash
# Tests scripts/dr-check.sh (SDG-801, KTD10): the outage probe's classification with a stub curl, and the outage, lag and
# ready decisions over rolling histories at chosen times (NOW).
#
# Usage: scripts/dr-check.test.sh
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/dr-check.sh"
FAILED=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1

pass() { echo "PASS: $1"; }
failed() { echo "FAIL: $1"; FAILED=1; }
# alerts <name> <true|false> [needle]: the last decision (in out) alerted as expected, its summary naming needle
alerts() {
  if ! grep -qx "alert=$2" out; then failed "$1: $(tr '\n' ' ' < out)"
  elif [ -n "${3:-}" ] && ! grep -qF -- "$3" out; then failed "$1: summary lacks '$3': $(tr '\n' ' ' < out)"
  else pass "$1"; fi
}

echo "Probe"
mkdir bin
# curl: EDGE, API and OC are the status codes Gold answers; 503s carry the maintenance markers when MAINTENANCE is set
cat > bin/curl <<'EOF'
#!/usr/bin/env bash
url="${*: -1}"
case "$url" in
  */version) [ "$OC" = 000 ] && exit 7; printf '%s' "$OC" ;;
  */api/auth/me) [ "$API" = 000 ] && exit 7
    printf 'HTTP/2 %s\r\n%s\r\n' "$API" "$([ -n "${MAINTENANCE:-}" ] && echo 'retry-after: 3600')" ;;
  *) [ "$EDGE" = 000 ] && exit 7
    printf 'HTTP/2 %s\r\n%s\r\n' "$EDGE" "$([ -n "${MAINTENANCE:-}" ] && echo 'x-robots-tag: noindex, nofollow')" ;;
esac
EOF
chmod +x bin/curl
probe() { env PATH="$TMP/bin:$PATH" NOW="$1" "${@:2}" "$SCRIPT" probe https://sdg-prod.apps.gold.example https://api.gold.example:6443; }
probe 100 EDGE=503 API=503 OC=200 MAINTENANCE=1 > placeholder.json
if [ "$(jq -c '[.edge, .api, .oc]' placeholder.json)" = '["maintenance","maintenance","up"]' ]; then
  pass "the maintenance placeholder classifies as maintenance, not down"
else failed "placeholder classified as $(cat placeholder.json)"; fi
echo '[]' > empty.json
NOW=100 "$SCRIPT" outage empty.json placeholder.json h.json > out
alerts "  ... and a probe set showing it counts as up" false
probe 100 EDGE=503 API=503 OC=200 > plain503.json
if [ "$(jq -c '[.edge, .api]' plain503.json)" = '["down:503","down:503"]' ]; then
  pass "a 503 without the placeholder's markers is down"
else failed "plain 503 classified as $(cat plain503.json)"; fi
probe 100 EDGE=200 API=401 OC=403 > up.json
if [ "$(jq -c '[.edge, .api, .oc]' up.json)" = '["up","up","up"]' ]; then
  pass "portal-api's 401 and the API's 403 count as answers"
else failed "up classified as $(cat up.json)"; fi
probe 100 EDGE=000 API=000 OC=000 > down.json

echo "Outage"
# outage_at <history> <times...>: a down probe at each time, the history carried along; out holds the last decision
outage_at() {
  local h="$1" t
  shift
  for t in "$@"; do jq -c --argjson t "$t" '.at = $t' down.json > p.json
    NOW="$t" "$SCRIPT" outage "$h" p.json "$h.next" > out && mv "$h.next" "$h"; done
}
echo '[]' > o16.json && outage_at o16.json 1000 1480
alerts "two failed probes 8 minutes apart don't alert" false
outage_at o16.json 1960
alerts "three failed probes spanning 16 minutes alert" true "for 16 minutes"
outage_at o16.json 2560
alerts "  ... once" false
echo '[]' > o9.json && outage_at o9.json 1000 1240 1540
alerts "three failed probes spanning 9 minutes don't" false
jq -c '.at = 1700' up.json > p.json && NOW=1700 "$SCRIPT" outage o9.json p.json o9b.json > out
outage_at o9b.json 1900 2500
alerts "a probe that answered starts the count again" false

echo "Lag"
# status <file> <checked-at> <role> <xlog JSON> <replication state>
status() {
  jq -cn --arg at "$2" --arg p "$(jq -cn --arg role "$3" --argjson x "$4" --arg rs "$5" \
    '{role: $role, xlog: $x} + (if $rs == "" then {} else {replication_state: $rs} end)')" \
    '{data: {"checked-at": $at, "patroni.json": $p}}' > "$1"
}
MB=1048576
# lag_at <history> <time> <behind bytes> <streaming|stopped> [repo2] [busy]: Gold primary, GoldDR standby, both fresh
lag_at() {
  status gold.json "$(($2 - 30))" master "{\"location\": $((500 * MB))}" ''
  status golddr.json "$(($2 - 30))" standby_leader "{\"replayed_location\": $((500 * MB - $3))}" "$([ "$4" = streaming ] && echo streaming || echo stopped)"
  NOW="$2" "$SCRIPT" lag "$1" gold gold.json golddr.json "${5:-attached}" "${6:-false}" "$1.next" > out && mv "$1.next" "$1"
}
echo '[]' > l1.json && lag_at l1.json 10000 $((40 * MB)) streaming
alerts "a standby 40MiB behind once doesn't alert" false
lag_at l1.json 10900 $((40 * MB)) streaming
alerts "40MiB behind in two runs in a row alerts" true "40MiB behind"
lag_at l1.json 11800 $((41 * MB)) streaming
alerts "  ... once while it stays behind" false
echo '[]' > l2.json && lag_at l2.json 10000 $((40 * MB)) streaming && lag_at l2.json 10900 $MB streaming
alerts "40MiB, then 1MiB, doesn't alert" false
echo '[]' > l3.json && lag_at l3.json 10000 0 stopped && lag_at l3.json 10900 0 stopped
alerts "not streaming for 15 minutes doesn't alert" false
lag_at l3.json 11800 0 stopped
alerts "not streaming for 30 minutes alerts" true "not been streaming"
echo '[]' > l4.json && lag_at l4.json 10000 0 streaming detached
alerts "repo2 detached alerts" true "attach-repo2"
lag_at l4.json 10900 0 streaming detached
alerts "  ... once a day" false
lag_at l4.json $((10000 + 86400 + 900)) 0 streaming detached
alerts "  ... and again the next day" true "attach-repo2"
echo '[]' > l5.json
status gold.json 9600 master "{\"location\": $((500 * MB))}" ''
status golddr.json 9990 standby_leader "{\"replayed_location\": $((500 * MB))}" streaming
NOW=10000 "$SCRIPT" lag l5.json gold gold.json golddr.json attached false l5b.json > out
alerts "a status report over three agent runs old alerts as unknown" true "missing or over 3 minutes old"
: > empty-status.json
NOW=10000 "$SCRIPT" lag l5.json gold gold.json empty-status.json attached false l5c.json > out
alerts "an unreadable status ConfigMap alerts as unknown" true "missing or over 3 minutes old"
echo '[]' > l6.json && lag_at l6.json 10000 $((40 * MB)) streaming attached true
lag_at l6.json 10900 $((40 * MB)) streaming attached true
alerts "a lag found while a Merge-group run is active doesn't alert" false
NOW=10000 "$SCRIPT" lag l5.json gold gold.json empty-status.json detached true l6b.json > out
alerts "  ... nor an unreadable report or a detached repo2" false
echo '[]' > l7.json
status gold.json 9970 standby_leader "{\"replayed_location\": $((500 * MB - 40 * MB))}" streaming
status golddr.json 9970 master "{\"location\": $((500 * MB))}" ''
NOW=10000 "$SCRIPT" lag l7.json golddr gold.json golddr.json attached false l7b.json > out
alerts "with GoldDR active, Gold is the standby it measures" false "41943040 bytes behind"

echo "Ready"
# ready_at <history> <active> <first hour> <count> [failing hour]: hourly probes, healthy except the failing hour
ready_at() {
  local h="$1" i t
  for i in $(seq "$3" $(($3 + $4 - 1))); do
    t=$((i * 3600))
    if [ "$i" = "${5:-}" ]; then jq -c --argjson t "$t" '.at = $t' down.json > p.json
    else jq -c --argjson t "$t" '.at = $t' placeholder.json > p.json; fi
    NOW="$t" "$SCRIPT" ready "$h" "$2" p.json "$h.next" > out && mv "$h.next" "$h"
  done
}
echo '[]' > r1.json && ready_at r1.json gold 1 3
alerts "with the marker naming Gold, the ready job posts nothing" false
check_empty() { [ "$(cat r1.json)" = '[]' ]; }
if check_empty; then pass "  ... and keeps no count"; else failed "  ... kept $(cat r1.json)"; fi
echo '[]' > r2.json && ready_at r2.json golddr 1 23
alerts "23 healthy hourly probes aren't enough" false "23 of the last 23"
ready_at r2.json golddr 24 1
alerts "24 healthy hourly probes post ready" true "ready to fail back"
ready_at r2.json golddr 25 1
alerts "  ... once" false
echo '[]' > r3.json && ready_at r3.json golddr 1 24 7
alerts "one failure among 24 doesn't post" false "23 of the last 24"

exit "$FAILED"
