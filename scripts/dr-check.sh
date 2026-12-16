#!/usr/bin/env bash
# The scheduled GoldDR checks' decisions (SDG-801, KTD10; .github/workflows/dr-checks.yml), kept here so they can be
# tested without a cluster. Each check keeps a rolling history (a JSON array of this check's results, newest last,
# trimmed to 26 hours) that the workflow carries from run to run as an artifact; each decision reads the history in,
# writes it out with this run's entry, and prints alert= (true|false) and summary= lines.
#
#   probe <portal url> <oc server>      probe Gold without a token, printing one entry: edge (the portal), api
#                                       (GET /api/auth/me: 401 means portal-api answered) and oc (the OpenShift API:
#                                       any HTTP answer), each up, maintenance (the edge's placeholder) or down:<code>
#   outage <history> <probe> <out>      alert once when every probe has been down for at least 15 minutes
#   lag <history> <active> <gold status> <golddr status> <repo2> <busy> <out>
#                                       from the sites' <release>-dr-status ConfigMaps (JSON, or empty when unreadable):
#                                       alert when the standby is over 32MiB behind in two runs in a row, not streaming
#                                       for 30 minutes, or its or the primary's report is missing or over 3 minutes old;
#                                       while repo2 is detached, alert once a day naming promote's attach-repo2. Nothing
#                                       alerts while busy is true (a Merge-group or failover run is active).
#   ready <history> <active> <probe> <out>
#                                       with GoldDR active, alert ("ready to fail back") once the last 24 hourly probes
#                                       all found Gold healthy; with Gold active, nothing, and the count starts again
#   history <artifact name> <dir>       download this workflow's newest history artifact to <dir>/history.json, or
#                                       write [] when there's none (needs GH_TOKEN and GITHUB_REPOSITORY)
#
# NOW (epoch seconds) overrides the clock, for tests.
set -euo pipefail

now="${NOW:-$(date +%s)}"
KEEP=$((26 * 3600))
die() { echo "$*" >&2; exit 1; }

# append <history> <entry JSON> <out>: the history with the entry, trimmed to KEEP
append() {
  jq -c --argjson e "$2" --argjson since "$((now - KEEP))" '[.[] | select(.at >= $since)] + [$e]' "$1" > "$3"
}
# result <alert> <summary>
result() { echo "alert=$1"; echo "summary=$2"; }

probe() {
  local url="$1" server="$2" headers code edge api oc
  # classify <code> <headers> <maintenance header regex>
  classify() {
    if [[ "$1" =~ ^[23] ]] || [ "$1" = 401 ]; then echo up
    elif [ "$1" = 503 ] && grep -qiE "$3" <<< "$2"; then echo maintenance
    else echo "down:${1:-000}"; fi
  }
  headers="$(curl -sS -o /dev/null -D - --max-time 15 "${url}/" 2>/dev/null | tr -d '\r' || true)"
  code="$(awk 'NR == 1 {print $2}' <<< "$headers")"
  edge="$(classify "$code" "$headers" '^x-robots-tag: noindex')"
  headers="$(curl -sS -o /dev/null -D - --max-time 15 "${url}/api/auth/me" 2>/dev/null | tr -d '\r' || true)"
  code="$(awk 'NR == 1 {print $2}' <<< "$headers")"
  api="$(classify "$code" "$headers" '^retry-after: ')"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "${server}/version" 2>/dev/null || true)"
  if [ "${code:-000}" = 000 ]; then oc=down:000; else oc=up; fi
  jq -cn --argjson at "$now" --arg edge "$edge" --arg api "$api" --arg oc "$oc" '{at: $at, edge: $edge, api: $api, oc: $oc}'
}

outage() {
  local history="$1" entry out="$3" decision
  entry="$(jq -c '. + {down: ([.edge, .api, .oc] | all(startswith("down")))}' "$2")"
  append "$history" "$entry" "$out.tmp"
  # The trailing run of down entries: alert when it spans 15 minutes and hasn't alerted yet
  decision="$(jq -c 'reverse | (map(.down) | index(false) // length) as $n | .[:$n] as $streak
    | {span: (if $n > 0 then $streak[0].at - $streak[-1].at else 0 end), n: $n, alerted: ($streak | any(.alerted == true))}
    | . + {alert: (.span >= 900 and (.alerted | not))}' "$out.tmp")"
  jq -c --argjson d "$decision" '.[-1].alerted = $d.alert' "$out.tmp" > "$out" && rm -f "$out.tmp"
  if [ "$(jq -r .alert <<< "$decision")" = true ]; then
    result true "Gold has failed every probe (edge, portal API, OpenShift API) for $(( $(jq .span <<< "$decision") / 60 )) minutes ($(jq .n <<< "$decision") probes). Consider promoting GoldDR (docs/runbooks/database-backup-restore.md, procedure D)."
  else
    result false "$(jq -r '"edge \(.edge), portal API \(.api), OpenShift API \(.oc)"' <<< "$entry")"
  fi
}

# site_state <status ConfigMap file, empty when unreadable>: {fresh, role, location, replayed, streaming} from the
# agent's report
site_state() {
  local json=''
  [ ! -s "$1" ] || json="$(cat "$1")"
  [ -n "$json" ] || json='{}'
  jq -c --argjson now "$now" '(.data // {}) as $d | ($d["checked-at"] // "0" | tonumber? // 0) as $at
    | ($d["patroni.json"] // "{}" | fromjson? // {}) as $p
    | {fresh: ($at > 0 and $now - $at <= 180), role: ($p.role // null), location: ($p.xlog.location // null),
       replayed: ($p.xlog.replayed_location // null), streaming: ($p.replication_state == "streaming")}' \
    <<< "$json" 2>/dev/null || echo '{"fresh": false}'
}

lag() {
  local history="$1" active="$2" busy="$6" out="$7" primary standby entry decision
  [[ "$active" =~ ^(gold|golddr)$ ]] || die "lag: active must be gold or golddr"
  if [ "$active" = gold ]; then primary="$(site_state "$3")" standby="$(site_state "$4")"
  else primary="$(site_state "$4")" standby="$(site_state "$3")"; fi
  entry="$(jq -cn --argjson at "$now" --argjson p "$primary" --argjson s "$standby" --arg repo2 "$5" --arg busy "$busy" '
    {at: $at, busy: ($busy == "true"), detached: ($repo2 == "detached"),
     unknown: (($p.fresh and $s.fresh and $p.location != null and $s.replayed != null) | not),
     behind: (if $p.location != null and $s.replayed != null then $p.location - $s.replayed else null end),
     streaming: $s.streaming}')"
  append "$history" "$entry" "$out.tmp"
  # Each reason alerts once a streak (busy runs are left out of streaks), detached once a day; busy runs never alert
  decision="$(jq -c --argjson now "$now" '
    def held(f): reverse | (map(f) | index(false) // length) as $n | .[:$n];
    def noted(r): any(.alert // [] | index(r));
    . as $h | .[-1] as $e | [$h[] | select(.busy | not)] as $q
    | ($q | held(.unknown)) as $u
    | ($q | held((.unknown | not) and (.behind // 0) > 33554432)) as $b
    | ($q | held((.unknown | not) and (.streaming | not))) as $s
    | [ (if $e.unknown and ($u | noted("unknown") | not) then "unknown" else empty end),
        (if ($b | length) >= 2 and ($b | noted("behind") | not) then "behind" else empty end),
        (if ($s | length) > 0 and ($s[0].at - $s[-1].at) >= 1800 and ($s | noted("not-streaming") | not)
          then "not-streaming" else empty end),
        (if $e.detached and ([$h[:-1][] | select(.at > $now - 86400)] | noted("detached") | not)
          then "detached" else empty end) ]
    | if $e.busy then [] else . end' "$out.tmp")"
  jq -c --argjson a "$decision" '.[-1].alert = $a' "$out.tmp" > "$out" && rm -f "$out.tmp"
  if [ "$decision" = '[]' ]; then
    result false "$(jq -r 'if .unknown then "unknown" else "standby \(.behind) bytes behind, \(if .streaming then "streaming" else "not streaming" end)" end
      + (if .busy then " (a deploy or failover is running)" else "" end)' <<< "$entry")"
    return
  fi
  result true "$(jq -r --argjson e "$entry" 'map(
      if . == "unknown" then "a site'"'"'s dr-agent report is missing or over 3 minutes old"
      elif . == "behind" then "the standby is \($e.behind / 1048576 | floor)MiB behind, over 32MiB in two runs in a row"
      elif . == "not-streaming" then "the standby has not been streaming for 30 minutes"
      else "repo2 is detached: run promote'"'"'s attach-repo2 once OCIO answers (docs/runbooks/database-backup-restore.md)" end)
    | join("; ")' <<< "$decision")"
}

ready() {
  local history="$1" active="$2" out="$4" entry decision
  if [ "$active" = gold ]; then
    echo '[]' > "$out"
    result false "Gold is active"
    return
  fi
  entry="$(jq -c '. + {healthy: ([.edge, .api, .oc] | all(startswith("down") | not))}' "$3")"
  append "$history" "$entry" "$out.tmp"
  decision="$(jq -c '.[-24:] as $last | {n: ($last | length), healthy: ($last | all(.healthy)),
    posted: (reverse | (map(.healthy) | index(false) // length) as $n | .[:$n] | any(.posted == true))}
    | . + {post: (.n == 24 and .healthy and (.posted | not))}' "$out.tmp")"
  jq -c --argjson d "$decision" '.[-1].posted = $d.post' "$out.tmp" > "$out" && rm -f "$out.tmp"
  if [ "$(jq -r .post <<< "$decision")" = true ]; then
    result true "GoldDR is active and Gold has been healthy in each of the last 24 hourly probes: ready to fail back (docs/runbooks/database-backup-restore.md, procedure E)."
  else
    result false "$(jq -r '"Gold healthy in \([.[-24:][] | select(.healthy)] | length) of the last \([.[-24:][]] | length) hourly probes"' "$out")"
  fi
}

history() {
  local name="$1" dir="$2" id
  mkdir -p "$dir"
  # The newest artifact from this workflow's own scheduled or dispatched runs on main; a pull request run never counts
  id="$(gh api "repos/${GITHUB_REPOSITORY}/actions/artifacts?name=${name}&per_page=20" --jq '.artifacts
    | map(select((.expired | not) and .workflow_run.head_branch == "main")) | sort_by(.created_at) | reverse
    | .[].workflow_run.id' | while read -r run; do
      gh api "repos/${GITHUB_REPOSITORY}/actions/runs/${run}" --jq 'select((.path | sub("@.*$"; ""))
        == ".github/workflows/dr-checks.yml" and (.event == "schedule" or .event == "workflow_dispatch")) | .id'
    done | head -n1)"
  if [ -z "$id" ] || ! gh run download "$id" -R "$GITHUB_REPOSITORY" -n "$name" -D "$dir" >/dev/null 2>&1 \
    || ! jq -e 'type == "array"' "$dir/history.json" >/dev/null 2>&1; then
    echo "No usable ${name} history; starting a new one" >&2
    echo '[]' > "$dir/history.json"
  fi
}

case "${1:-}" in
  probe) [ $# -eq 3 ] || die "Usage: $0 probe <portal url> <oc server>"; probe "$2" "$3" ;;
  outage) [ $# -eq 4 ] || die "Usage: $0 outage <history> <probe> <out>"; outage "$2" "$3" "$4" ;;
  lag) [ $# -eq 8 ] || die "Usage: $0 lag <history> <active> <gold status> <golddr status> <repo2> <busy> <out>"
    lag "$2" "$3" "$4" "$5" "$6" "$7" "$8" ;;
  ready) [ $# -eq 5 ] || die "Usage: $0 ready <history> <active> <probe> <out>"; ready "$2" "$3" "$4" "$5" ;;
  history) [ $# -eq 3 ] || die "Usage: $0 history <artifact name> <dir>"; history "$2" "$3" ;;
  *) die "Usage: $0 probe|outage|lag|ready|history ..." ;;
esac
