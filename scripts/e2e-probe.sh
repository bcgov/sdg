#!/usr/bin/env bash
# Usage: scripts/e2e-probe.sh <log-file> <url>...
#
# Runs until killed: every E2E_PROBE_INTERVAL seconds (default 30) requests each URL once with curl and appends one
# line per request:
#   <UTC time> <url> rc=<curl exit code> <remote ip> <connect seconds> <http code> [curl error]
# Run it in the background while the E2E suites run against a PR environment, with the host under test and a non-Gold
# control, to see when the Gold cluster refuses or drops the runner (curl rc=7 or 28) and whether the address changes.
# Every request is a new connection that counts against the runner's allowance on Gold, so poll few hosts, slowly.
set -u

log=$1
shift
interval=${E2E_PROBE_INTERVAL:-30}

while true; do
  for url in "$@"; do
    result=$(curl -sS -o /dev/null -m 5 -w '%{remote_ip} %{time_connect} %{http_code}' "$url" 2>&1)
    rc=$?
    echo "$(date -u +%FT%TZ) $url rc=$rc ${result//$'\n'/ }" >> "$log"
  done
  sleep "$interval"
done
