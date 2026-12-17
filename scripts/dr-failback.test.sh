#!/usr/bin/env bash
# Tests scripts/dr-failback.sh (SDG-801, KTD6, KTD7, KTD13) against the stub clusters and real marker branch of
# scripts/dr-run.test-lib.sh: the preflight, Gold's tail and its gap, the approval gate, the override path's kept PVCs,
# the switchover's order and its A2 fallback, Gold's new generation, GoldDR's rebuild, resume and every abort.
#
# Usage: scripts/dr-failback.test.sh
# shellcheck disable=SC2016,SC2034,SC2329 # checks are single-quoted for eval; helpers are called through check
# shellcheck source=scripts/dr-run.test-lib.sh
. "$(dirname "$0")/dr-run.test-lib.sh"
FAILED=0

pass() { echo "PASS: $1"; }
failed() { echo "FAIL: $1"; FAILED=1; }
ok() { if failback "${@:2}"; then pass "$1"; else failed "$1: $(tail -4 "$TMP/out")"; fi; }
stops() {
  if failback "${@:3}"; then failed "$1: it ran"
  elif grep -qF -- "$2" "$TMP/out"; then pass "$1"
  else failed "$1: expected '$2', got: $(tail -4 "$TMP/out")"; fi
}
check() { if "${@:2}"; then pass "$1"; else failed "$1"; fi; }
logged() { grep -qF -- "$1" "$LOG"; }
said() { grep -qF -- "$1" "$TMP/summary"; }
is() { [ "$(current | jq -c "$1")" = "$2" ]; }
before() { local a b; a="$(grep -nF -- "$1" "$LOG" | head -1 | cut -d: -f1)" b="$(grep -nF -- "$2" "$LOG" | head -1 | cut -d: -f1)"
  [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]; }
pcset() { jq "$2" "$S/$1/pc.json" > "$S/p" && mv "$S/p" "$S/$1/pc.json"; }
spec() { jq -e "$2" "$S/$1/pc.json" >/dev/null; }
SHUT_GOLDDR='golddr oc patch postgrescluster sdg-test-postgres --type merge -p {"spec":{"shutdown":true}}'
START_GOLDDR='golddr oc patch postgrescluster sdg-test-postgres --type merge -p {"spec":{"shutdown":false}}'
PROMOTE_GOLD='gold oc patch postgrescluster sdg-test-postgres --type merge -p {"spec":{"standby":{"enabled":false}}}'

# promoted [marker filter]: as a promote leaves the pair: GoldDR primary at generation 2, Gold's former primary shut down
promoted() {
  fresh
  marker ".active = \"golddr\" | .generation = 2 | ${1:-.}"
  pcset golddr '.spec.standby = {enabled: false} | .spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g2"'
  echo f > "$S/golddr/recovery"
  pcset gold '.spec.shutdown = true' && touch "$S/gold/stopped"
}
# gold_standby: Gold rebuilt as GoldDR's standby (generation 2's path)
gold_standby() {
  pcset gold 'del(.spec.shutdown) | .spec.standby = {enabled: true} | .spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g2"'
  rm -f "$S/gold/stopped" && echo t > "$S/gold/recovery"
}

echo "Preflight"
fresh && marker .
stops "the marker naming Gold stops it" "failback moves GoldDR's role back to Gold" start
promoted '.repo2 = "detached"'
stops "repo2 detached stops it, naming attach-repo2" "run DR Promote's attach-repo2" start
promoted
stops "no ready report and no override reason stops it" "no ready-to-fail-back report" preflight NO_READY=1
ok "  ... with an override reason it passes" preflight NO_READY=1 OVERRIDE_REASON="Gold back per INC-2"
check "  ... the reason only in the summary" eval 'said "Gold back per INC-2" && ! grep -q "INC-2" "$TMP/out"'
promoted
ok "the read-only preflight passes on a promoted pair" preflight READ_ONLY=true
check "  ... reading no Helm release" eval '! grep -q helm "$LOG"'
promoted && pcset gold '.spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g2"'
stops "Gold's repo2-path on GoldDR's generation stops it before Gold starts" "must never reach another generation" start
check "  ... with Gold still shut down" eval '! logged "gold oc patch postgrescluster sdg-test-postgres --type merge -p {\"spec\":{\"shutdown\":false}}"'

echo "Gold's tail"
promoted
ok "start archives Gold's tail and stops for approval" start APPROVAL_GATE=true OUTPUT="$TMP/output"
check "  ... suspends Gold's agent before starting its database" before "gold oc patch cronjob" '"shutdown":false'
check "  ... waits for generation 1 to hold the switched segment" before "pg_walfile_name" "info --output=json"
check "  ... reports the gap past the fork in bytes" said "Gap: 1048576 bytes."
check "  ... shuts Gold down again" spec gold '.spec.shutdown == true'
check "  ... deletes nothing" eval '! logged "delete postgrescluster"'
check "  ... records the next step and hands it to the rebuild job" eval 'is .run.step "\"delete-gold\"" && grep -qx next=rebuild "$TMP/output"'
promoted && echo -16 > "$S/gold/gap"
ok "Gold's end at the fork" start APPROVAL_GATE=true
check "  ... reports no gap" said "**Gap:** none"
promoted && touch "$S/gold/archive-stuck"
stops "Gold's archiving failing with no override reason stops" "no override reason was given" start
check "  ... before deleting anything" eval '! logged "delete postgrescluster" && ! logged "oc patch persistentvolumeclaim" && is .run.step "\"tail\""'
ok "  ... and resuming with a reason runs the whole failback" resume OVERRIDE_REASON="Gold's disk lost, INC-3"
check "  ... keeping Gold's data PVC, without its owner or PGO's labels" eval 'logged "\"ownerReferences\":null" && grep -qx "persistentvolumeclaim/sdg-test-postgres-00-abcd-pgdata" "$S/gold/kept"'
check "  ... before Gold's cluster is deleted" before "oc patch persistentvolumeclaim" "gold oc delete postgrescluster"
check "  ... naming it in the summary" said "Kept** through the rebuild, labelled sdg.gov.bc.ca/dr-kept-generation=1: persistentvolumeclaim/sdg-test-postgres-00-abcd-pgdata"
promoted && gold_standby
ok "Gold already GoldDR's standby (an earlier abort)" start APPROVAL_GATE=true
check "  ... skips the tail" eval 'said "no tail to archive" && is .run.step "\"standby-gold\""'

echo "The whole failback"
promoted
ok "a failback" start
check "  ... deletes Gold's former cluster, waits for its volumes, then deploys it as GoldDR's standby" eval \
  'before "gold oc delete postgrescluster" "gold oc get pvc -l postgres-operator.crunchydata.com/cluster=sdg-test-postgres -o name" && before "gold oc get pvc" "deploy SITE=gold ROLE=standby DR_RUN=failback DR_GENERATION=2 DR_REPO2=attached"'
check "  ... captures GoldDR's position only after its APIs are at zero" \
  before "golddr oc scale deployment" "pod/golddr-leader -c database -- psql -d postgres -XAtqc select pg_switch_wal()"
check "  ... shuts GoldDR down before promoting Gold" before "$SHUT_GOLDDR" "$PROMOTE_GOLD"
check "  ... checks Gold received past it before promoting" before "receive_lsn() >=" "$PROMOTE_GOLD"
check "  ... patches Gold's repo2-path to GoldDR's generation plus one, before standby.enabled" \
  before '"repo2-path":"/sdg-test-postgres-g3"' "$PROMOTE_GOLD"
check "  ... takes a full backup to repo2" logged 'gold oc patch postgrescluster sdg-test-postgres --type merge -p {"spec":{"backups":{"pgbackrest":{"manual":{"repoName":"repo2"'
check "  ... deploys Gold as primary at GoldDR's digests, generation 3, never rolled back" \
  logged 'deploy SITE=gold ROLE=primary DR_RUN=failback DR_GENERATION=3 DR_REPO2=attached IMAGE_DIGESTS={"core-api":"sha256:live"}'
check "  ... un-suspends Gold's agent" eval '[ "$(cat "$S/gold/suspend")" = false ]'
check "  ... rebuilds GoldDR as Gold's standby" eval 'before "golddr oc delete postgrescluster" "deploy SITE=golddr ROLE=standby DR_RUN=failback DR_GENERATION=3" && spec golddr ".spec.standby.enabled == true"'
check "  ... and leaves Gold active at generation 3 with no run" is '[.active, .generation, .repo2, .run]' '["gold",3,"attached",null]'
promoted && echo f > "$S/gold/received"
stops "Gold not past GoldDR's captured position" "it wasn't promoted" start
check "  ... never promotes Gold" eval '! logged "$PROMOTE_GOLD"'
check "  ... starts GoldDR again, its agent suspended first" eval 'spec golddr ".spec.shutdown == false" && before "golddr oc patch cronjob" "golddr oc scale deployment sdg-test-core-api --replicas=2"'
check "  ... with maintenance off and the marker unchanged" eval 'logged "golddr oc set env deployment/sdg-test-edge MAINTENANCE_MODE=off" && is "[.active, .generation, .run]" "[\"golddr\",2,null]"'
check "  ... keeping Gold's standby" eval 'spec gold ".spec.standby.enabled == true"'

echo "Resume"
promoted '.run = {kind: "failback", step: "standby-gold"}'
check "phase names the rebuild past the tail" eval 'failback phase && grep -qx phase=rebuild "$TMP/out"'
ok "resume behind the approval gate does nothing" resume APPROVAL_GATE=true OUTPUT="$TMP/output2"
check "  ... but hands over to the rebuild job" eval '! logged "deploy SITE" && grep -qx next=rebuild "$TMP/output2"'
promoted '.active = "gold" | .generation = 3 | .run = {kind: "failback", step: "rebuild-golddr"}'
pcset gold '.spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g3" | del(.spec.shutdown)' && rm -f "$S/gold/stopped"
pcset golddr '.spec.shutdown = true'
ok "resume after Gold's promotion" resume
check "  ... rebuilds GoldDR without touching Gold" eval 'logged "deploy SITE=golddr ROLE=standby" && ! grep -q "^gold oc" "$LOG"'

echo "Abort"
promoted '.run = {kind: "failback", step: "tail"}'
pcset gold '.spec.shutdown = false'
ok "abort during Gold's tail" abort
check "  ... shuts Gold down again and un-suspends its agent" eval 'spec gold ".spec.shutdown == true" && [ "$(cat "$S/gold/suspend")" = false ] && is .run null'
promoted '.run = {kind: "failback", step: "delete-gold"}'
echo persistentvolumeclaim/sdg-test-postgres-00-abcd-pgdata > "$S/gold/kept"
stops "abort once Gold's data PVC is kept refuses" "resume instead" abort
promoted '.run = {kind: "failback", step: "switchover"}' && gold_standby
ok "abort after Gold's standby is built, before GoldDR shuts down" abort
check "  ... deletes Gold's standby" logged "gold oc delete postgrescluster"
check "  ... leaves GoldDR primary with maintenance off" eval 'spec golddr ".spec.standby.enabled == false" && logged "golddr oc set env deployment/sdg-test-edge MAINTENANCE_MODE=off" && is "[.active, .run]" "[\"golddr\",null]"'
promoted '.run = {kind: "failback", step: "switchover"}' && gold_standby
pcset golddr '.spec.shutdown = true' && touch "$S/golddr/stopped"
ok "abort after GoldDR shuts down, before the marker flip" abort
check "  ... starts GoldDR again, its agent suspended first" eval 'spec golddr ".spec.shutdown == false" && before "golddr oc patch cronjob" "$START_GOLDDR"'
check "  ... keeping Gold's standby" eval '! logged "gold oc delete postgrescluster"'
promoted '.active = "gold" | .generation = 3 | .run = {kind: "failback", step: "promote-gold"}' && gold_standby
pcset gold '.spec.backups.pgbackrest.global["repo2-path"] = "/sdg-test-postgres-g3"'
pcset golddr '.spec.shutdown = true' && touch "$S/golddr/stopped"
ok "abort after the marker flip, before Gold's promotion" abort
check "  ... restores the marker" is '[.active, .generation, .run]' '["golddr",2,null]'
check "  ... and Gold's repo2-path to GoldDR's generation" spec gold '.spec.backups.pgbackrest.global["repo2-path"] == "/sdg-test-postgres-g2"'
check "  ... starts GoldDR again, its agent suspended first" eval 'spec golddr ".spec.shutdown == false" && before "golddr oc patch cronjob" "$START_GOLDDR"'
promoted '.active = "gold" | .generation = 3 | .run = {kind: "failback", step: "backup"}'
stops "abort after Gold's promotion refuses" "resume instead" abort

exit "$FAILED"
