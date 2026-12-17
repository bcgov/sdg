#!/usr/bin/env bash
# Tests scripts/dr-promote.sh (SDG-801, KTD6, KTD7, KTD11, KTD12) against the stub clusters and real marker branch of
# scripts/dr-run.test-lib.sh: the preflight, init, both catch-up branches, the degraded path, the order of the
# promotion's patches, resume, abort, attach-repo2 and the login reset. The pre-Helm guard's detached cases are in
# scripts/dr-state.test.sh.
#
# Usage: scripts/dr-promote.test.sh
# shellcheck disable=SC2016,SC2329 # checks are single-quoted for eval; helpers are called through check
# shellcheck source=scripts/dr-run.test-lib.sh
. "$(dirname "$0")/dr-run.test-lib.sh"
FAILED=0

pass() { echo "PASS: $1"; }
failed() { echo "FAIL: $1"; FAILED=1; }
ok() { if promote "${@:2}"; then pass "$1"; else failed "$1: $(tail -4 "$TMP/out")"; fi; }
stops() {
  if promote "${@:3}"; then failed "$1: it ran"
  elif grep -qF -- "$2" "$TMP/out"; then pass "$1"
  else failed "$1: expected '$2', got: $(tail -4 "$TMP/out")"; fi
}
check() { if "${@:2}"; then pass "$1"; else failed "$1"; fi; }
logged() { grep -qF -- "$1" "$LOG"; }
said() { grep -qF -- "$1" "$TMP/summary"; }
is() { [ "$(current | jq -c "$1")" = "$2" ]; }
# before <a> <b>: the log's first line with a comes before its first line with b
before() { local a b; a="$(grep -nF -- "$1" "$LOG" | head -1 | cut -d: -f1)" b="$(grep -nF -- "$2" "$LOG" | head -1 | cut -d: -f1)"
  [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]; }
times() { [ "$(grep -cF -- "$1" "$LOG")" = "$2" ]; }

echo "Init"
fresh
ok "init writes the first marker" init
check "  ... Gold active at generation 1, sequence 1" is '[.active, .generation, .sequence, .run]' '["gold",1,1,null]'
stops "init refuses when a marker exists" "the test marker exists" init

echo "Preflight"
fresh && marker .
stops "Gold's portal serving the app from the runners stops it" "serves the app from GitHub's runners" preflight GOLD_CODE=200
check "  ... listed with a second failure, from GoldDR's agent" eval 'jq ".data[\"peer-probe\"] = \"200 $(date +%s)\"" "$S/golddr/status.json" > "$S/s" && mv "$S/s" "$S/golddr/status.json" && ! promote preflight GOLD_CODE=200 && grep -q "inside GoldDR" "$TMP/out" && grep -q "GitHub.s runners" "$TMP/out"'
fresh && marker .
ok "with an override reason it proceeds" start GOLD_CODE=200 OVERRIDE_REASON="drill 42 by the on-call"
check "  ... the reason is in the summary" said "drill 42 by the on-call"
check "  ... and nowhere on the marker branch" eval '! git -C "$ORIGIN" log -p dr-state | grep -q "drill 42"'
check "  ... nor in the log" eval '! grep -q "drill 42" "$TMP/out"'
fresh && marker .
stops "no deployed-images record stops it" "no deployed-images-test record" preflight NO_ARTIFACT=1
ok "with one from a merge run it passes" preflight
check "  ... looking in merge runs for TEST" logged ".github/workflows/merge.yml"
fresh && marker . && echo 400 > "$S/golddr/keycloak"
stops "a GoldDR redirect URI Keycloak refuses stops it" "from GoldDR, https://sso.example/realms/r/protocol/openid-connect/auth answered 400" preflight
fresh && marker '.run = {kind: "promote", step: "backup"}'
stops "a run in progress stops start" "resume or abort it" start
ok "  ... but not resume" resume
stops "assume_gold_lost on prod is refused" "TEST's rehearsals only" start TARGET=prod ASSUME_GOLD_LOST=true
stops "assume_repo2_lost on prod is refused" "TEST's rehearsals only" start TARGET=prod ASSUME_REPO2_LOST=true

echo "Gold reachable"
fresh && marker .
ok "a promote with Gold answering" start
check "  ... fences Gold, switches its WAL, waits for GoldDR's replay, then shuts it down" eval \
  'before "gold oc scale deployment" "pg_switch_wal" && before "pg_switch_wal" "replay_lsn() >=" && before "replay_lsn() >=" "gold oc patch postgrescluster sdg-test-postgres --type merge -p {\"spec\":{\"shutdown\":true}}"'
check "  ... and records RPO 0" said "RPO 0"
check "  ... suspends GoldDR's agent before the database patch" before "golddr oc patch cronjob" '"standby":{"enabled":false}'
check "  ... patches repo2-path to generation 2 before standby.enabled" before '"repo2-path":"/sdg-test-postgres-g2"' '"standby":{"enabled":false}'
check "  ... takes a full backup to repo2" logged '"manual":{"repoName":"repo2"'
check "  ... deploys GoldDR as primary at Gold's digests, generation 2, never rolled back" \
  logged 'deploy SITE=golddr ROLE=primary DR_RUN=promote DR_GENERATION=2 DR_REPO2=attached IMAGE_DIGESTS={"core-api":"sha256:gold"}'
check "  ... un-suspends GoldDR's agent last" eval '[ "$(cat "$S/golddr/suspend")" = false ]'
check "  ... and leaves GoldDR active at generation 2 with no run" is '[.active, .generation, .repo2, .run]' '["golddr",2,"attached",null]'
fresh && marker . && touch "$S/gold/switch-hangs"
ok "Gold's API answering but pg_switch_wal hanging" start
check "  ... keeps the fence and catches up from OCIO" eval 'grep -q "keeping Gold.s fence" "$TMP/summary" && ! logged "gold oc set env deployment/sdg-test-edge MAINTENANCE_MODE=off"'
check "  ... recording a loss window" said "Loss window"

echo "Gold unreachable"
fresh && marker . && touch "$S/gold/down"
ok "a promote with Gold down" start
check "  ... waits for GoldDR to replay generation 1's newest WAL" logged "info --output=json"
check "  ... records the loss window from the last replayed commit" said "2026-12-16 10:00:00+00"
fresh && marker . && touch "$S/gold/down" "$S/golddr/ocio-down"
stops "Gold down and OCIO unreadable without a reason stops, naming OCIO" "OCIO's generation 1" start
check "  ... changing nothing" is '[.active, .run]' '["gold",null]'
marker '.run = {kind: "promote", step: "catch-up-archive"}'
stops "  ... and so does a run that finds OCIO gone after its preflight" "no override reason was given" resume
check "  ... before flipping the marker" is '[.active, .run.step]' '["gold","catch-up-archive"]'
fresh && marker . && touch "$S/gold/down" "$S/golddr/ocio-down"
ok "with a reason it promotes from the last streamed position" start OVERRIDE_REASON="OCIO outage, INC-1"
check "  ... removes repo2 from GoldDR in the database patch" eval 'jq -e ".spec.backups.pgbackrest.repos == [{\"name\":\"repo1\"}] and .spec.standby.repoName == null" "$S/golddr/pc.json" >/dev/null'
check "  ... backs up to repo1" logged '"manual":{"repoName":"repo1"'
check "  ... deploys without repo2" logged "DR_GENERATION=2 DR_REPO2=detached"
check "  ... records repo2 detached and the loss window" eval 'is "[.repo2, .generation]" "[\"detached\",2]" && said "no archive_timeout bound"'
ASSUME=(ASSUME_GOLD_LOST=true)
fresh && marker .
ok "assume_gold_lost on TEST takes the unreachable branch" start "${ASSUME[@]}"
check "  ... touching nothing on Gold" eval '! grep -q "^gold oc" "$LOG"'

echo "attach-repo2"
fresh && marker '.active = "golddr" | .generation = 2 | .repo2 = "detached"'
stops "attach-repo2 while OCIO is unreadable refuses" "OCIO still can't be read" attach-repo2 ASSUME_REPO2_LOST=true
check "  ... leaving the marker as it was" is '[.repo2, .run]' '["detached",null]'
ok "attach-repo2 once OCIO answers" attach-repo2
check "  ... redeploys GoldDR's live digests with repo2 at generation 2" logged 'DR_GENERATION=2 DR_REPO2=attached IMAGE_DIGESTS={"core-api":"sha256:live"}'
check "  ... takes a full backup to repo2 and marks it attached" eval 'logged "\"manual\":{\"repoName\":\"repo2\"" && is "[.repo2, .run]" "[\"attached\",null]"'
: > "$LOG"
ok "a second attach-repo2 does nothing" attach-repo2
check "  ... no deploy" eval '! logged deploy'

echo "Resume and abort"
fresh && marker '.active = "golddr" | .generation = 2 | .run = {kind: "promote", step: "repo2-path"}'
jq '.spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g2"' "$S/golddr/pc.json" > "$S/p" && mv "$S/p" "$S/golddr/pc.json"
ok "resume after the path patch, before its step was recorded" resume
check "  ... doesn't patch repo2-path again" eval '! logged "repo2-path\":"'
fresh && marker '.active = "golddr" | .generation = 2 | .run = {kind: "promote", step: "promote-db"}'
jq '.spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g2" | .spec.shutdown = true' "$S/golddr/pc.json" > "$S/p" && mv "$S/p" "$S/golddr/pc.json"
jq '.spec.shutdown = true' "$S/gold/pc.json" > "$S/p" && mv "$S/p" "$S/gold/pc.json"
ok "abort before the database patch" abort
check "  ... suspends Gold's agent before writing the marker" eval 'before "gold oc patch cronjob" "gold oc patch postgrescluster" && grep -q "^false" "$S/gold/suspend"'
check "  ... restores GoldDR's repo2-path to generation 1" eval 'jq -e ".spec.backups.pgbackrest.global[\"repo2-path\"] == \"/sdg-test-postgres\"" "$S/golddr/pc.json" >/dev/null'
check "  ... restores the marker" is '[.active, .generation, .repo2, .run]' '["gold",1,"attached",null]'
check "  ... and un-fences Gold" eval 'logged "gold oc scale deployment sdg-test-core-api --replicas=2" && logged "MAINTENANCE_MODE=off" && jq -e ".spec.shutdown == false" "$S/gold/pc.json" >/dev/null'
fresh && marker '.active = "golddr" | .generation = 2 | .run = {kind: "promote", step: "backup"}'
stops "abort after the database patch refuses" "resume instead" abort

echo "Logins"
fresh && marker . && echo portal > "$S/golddr/badlogin"
ok "a promote where only portal's login fails" start
check "  ... resets portal's Secret" logged "golddr oc patch secret sdg-test-postgres-pguser-portal"
check "  ... and no other" eval 'times "oc patch secret" 1'
check "  ... before the deploy" before "oc patch secret" "deploy SITE=golddr"

exit "$FAILED"
