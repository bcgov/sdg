#!/usr/bin/env bash
# Promotes GoldDR to the target's primary (SDG-801, KTD6, KTD7, KTD11, KTD12), run by .github/workflows/dr-promote.yml;
# docs/runbooks/database-backup-restore.md, procedure D. Every step is recorded in the marker before it acts, and checks
# the live state first, so resume repeats none of what's done.
#
#   scripts/dr-promote.sh preflight      the checks only (READ_ONLY=true: what the dr-monitor tokens can read)
#   scripts/dr-promote.sh init           write the target's first marker (Gold active, generation 1); refuses if one exists
#   scripts/dr-promote.sh start          preflight, then the run: catch up with Gold, flip the marker, promote, deploy
#   scripts/dr-promote.sh resume         carry on from the marker's recorded step
#   scripts/dr-promote.sh abort          before the database patch only: everything back to Gold active
#   scripts/dr-promote.sh attach-repo2   after a promote that detached repo2, once OCIO answers again
#
# Environment: scripts/dr-run-lib.sh's and scripts/dr-run-steps.sh's, GH_TOKEN, and OVERRIDE_REASON (lets the overridable
# checks and the degraded path pass; it goes in the job summary only), ASSUME_GOLD_LOST and ASSUME_REPO2_LOST (TEST
# only: skip every Gold action, treat OCIO as unreadable). Bounds, in seconds: WAL_SWITCH_WAIT (60), REPLAY_WAIT (300),
# CATCHUP_WAIT (3600), HOLD_POLL (60), MERGE_WAIT (1500, the deploy's timeout).
set -euo pipefail

ACTION="${1:-}"
here="$(dirname "$0")"
# shellcheck source=scripts/dr-run-lib.sh
. "${here}/dr-run-lib.sh"
# shellcheck source=scripts/dr-run-steps.sh
. "${here}/dr-run-steps.sh"
# shellcheck source=scripts/dr-promote-preflight.sh
. "${here}/dr-promote-preflight.sh"
WAL_SWITCH_WAIT="${WAL_SWITCH_WAIT:-60}"
REPLAY_WAIT="${REPLAY_WAIT:-300}"
CATCHUP_WAIT="${CATCHUP_WAIT:-3600}"
HOLD_POLL="${HOLD_POLL:-60}"
MERGE_WAIT="${MERGE_WAIT:-1500}"
GOLD_LOST="${ASSUME_GOLD_LOST:-false}"

if [ "$TARGET" = prod ] && { [ "$GOLD_LOST" = true ] || [ "${ASSUME_REPO2_LOST:-false}" = true ]; }; then
  die "assume_gold_lost and assume_repo2_lost are for TEST's rehearsals only"
fi
gold_reachable() { [ "$GOLD_LOST" != true ] && reachable gold; }

# merge_idle: no deploy of the target running (KTD11): merge.yml for TEST, release.yml for PROD
merge_idle() {
  local workflow
  workflow="$([ "$TARGET" = test ] && echo merge.yml || echo release.yml)"
  [ "$(gh api "repos/${REPOSITORY}/actions/workflows/${workflow}/runs?per_page=30" \
    --jq '[.workflow_runs[] | select(.status != "completed")] | length')" = 0 ]
}

# --- Catching up with Gold (KTD11). Each ends by flipping the marker: GoldDR active at generation N+1.
flip() { record promote repo2-path ".active = \"golddr\" | .generation += 1 | .repo2 = \"$1\""; }

replayed_past() { [ "$(sql_on golddr "select pg_last_wal_replay_lsn() >= '$1'::pg_lsn" 2>/dev/null)" = t ]; }
fence_gold() {
  local lsn
  note "- Gold answered: maintenance on and its APIs at zero, then a WAL switch for GoldDR to replay"
  fence gold
  if lsn="$(bounded "$WAL_SWITCH_WAIT" sql_on gold 'select pg_switch_wal()')" && [[ "$lsn" =~ ^[0-9A-F]+/[0-9A-F]+$ ]] \
    && wait_until "$REPLAY_WAIT" replayed_past "$lsn"; then
    note "- GoldDR replayed past Gold's switch at ${lsn}: **RPO 0**"
    record promote shutdown-gold
  else
    note "- Gold's WAL switch didn't reach GoldDR in time: keeping Gold's fence and catching up from OCIO instead"
    record promote catch-up-archive
  fi
}
shutdown_gold() {
  if gold_reachable; then on gold patch postgrescluster "$CLUSTER" --type merge -p '{"spec":{"shutdown":true}}' >/dev/null
  else note "- Gold stopped answering before its shutdown; its dr-agent fences it once it reads the new marker"; fi
  flip attached
}
LAST_REPLAY='' HELD=0
# caught_up: GoldDR's replay is in generation N's newest segment and hasn't moved for two polls
caught_up() {
  local now newest
  now="$(sql_on golddr 'select pg_last_wal_replay_lsn()')" || return 1
  if [ "$now" = "$LAST_REPLAY" ]; then HELD=$((HELD + 1)); else HELD=0 LAST_REPLAY="$now"; fi
  newest="$(newest_archived golddr)" || return 1
  [ -n "$newest" ] && [[ ! "$(segment_of "$now")" < "$newest" ]] && [ "$HELD" -ge 2 ]
}
loss_window() {
  note "- **Loss window:** anything Gold committed after GoldDR's last replayed commit," \
    "$(sql_on golddr "select coalesce(pg_last_xact_replay_timestamp()::text, 'unknown')"), may be lost${1:-}"
}
catch_up_archive() {
  local generation
  generation="$(m .generation)"
  if repo2_readable golddr "$generation"; then
    POLL="$HOLD_POLL" wait_until "$CATCHUP_WAIT" caught_up || die "GoldDR hasn't replayed generation ${generation}'s newest WAL"
    note "- GoldDR replayed generation ${generation}'s newest WAL (${LAST_REPLAY})"
    loss_window
    flip attached
  elif [ -n "${OVERRIDE_REASON:-}" ]; then
    note "- OCIO's generation ${generation} can't be read from GoldDR: promoting from the last streamed position (override)"
    record promote catch-up-streamed
  else
    die "OCIO's generation ${generation} can't be read from GoldDR and no override reason was given. Resume once OCIO answers, or abort and start again with a reason to promote from the last streamed position (repo2 is then detached)."
  fi
}
replay_reached() { [ "$(sql_on golddr "select pg_last_wal_replay_lsn() >= '$1'::pg_lsn")" = t ]; }
catch_up_streamed() {
  local received
  received="$(sql_on golddr 'select coalesce(pg_last_wal_receive_lsn(), pg_last_wal_replay_lsn())')"
  [[ "$received" =~ ^[0-9A-F]+/[0-9A-F]+$ ]] || die "GoldDR reports no WAL position"
  wait_until "$REPLAY_WAIT" replay_reached "$received" || die "GoldDR hasn't replayed what it received (${received})"
  note "- Promoting from the last position GoldDR received by streaming, ${received}"
  loss_window "; with no archive_timeout bound if streaming had already fallen back to repo2"
  flip detached
}

# --- GoldDR's promotion, in KTD6's order
repo2_step() {
  agent_suspend golddr
  if [ "$(m .repo2)" = attached ]; then set_repo2_path golddr "$(m .generation)"; fi
  record promote promote-db
}
promote_step() {
  if is_standby golddr; then promote_db golddr "$(m .repo2)"
  else wait_until "$PROMOTE_WAIT" writable golddr || die "GoldDR isn't a standby and isn't writable"; fi
  record promote backup
}
backup_step() {
  if [ "$(m .repo2)" = attached ]; then full_backup golddr repo2
  else full_backup golddr repo1; note "- repo2 is **detached**: run attach-repo2 once OCIO answers"; fi
  record promote logins
}
deploy_step() {
  find_digests gold || die "no deployed-images-${TARGET} record from Gold's last deploy"
  IMAGE_DIGESTS="$(cat "$WORK/images.json")" deploy_site golddr primary promote
  record promote smoke
}
smoke_step() {
  smoke golddr || die "GoldDR's smoke test failed; fix it and resume"
  note "- GoldDR serves the target:"
  site_urls golddr | while IFS='=' read -r _ url; do note "  - ${url}"; done
  note "- **For residents:** \"The service had an outage and is running again. Anything you submitted in the last few minutes before it went down may need to be entered again.\""
  record promote resume-agent
}
run_promote() {
  while :; do
    case "$(step)" in
      fence-gold) fence_gold ;;
      shutdown-gold) shutdown_gold ;;
      catch-up-archive) catch_up_archive ;;
      catch-up-streamed) catch_up_streamed ;;
      repo2-path) repo2_step ;;
      promote-db) promote_step ;;
      backup) backup_step ;;
      logins) check_logins golddr; record promote deploy ;;
      deploy) deploy_step ;;
      smoke) smoke_step ;;
      resume-agent) agent_resume golddr; marker_set '.run = null'; note "- Promote done: GoldDR is ${TARGET}'s primary"; return ;;
      attach-repo2) attach_repo2; return ;;
      *) die "unknown step '$(step)'" ;;
    esac
  done
}

start() {
  preflight
  if gold_reachable; then record promote fence-gold; else note "- Gold didn't answer: catching up from OCIO"; record promote catch-up-archive; fi
  wait_until "$MERGE_WAIT" merge_idle || die "a deploy of ${TARGET} is still running; resume once it ends"
  run_promote
}

abort() {
  local generation
  marker_load || die "no ${TARGET} marker"
  [ "$(m '.run.kind // ""')" = promote ] || die "no promote is in progress"
  case "$(step)" in
    backup | logins | deploy | smoke | resume-agent) die "past the database patch (step $(step)): resume instead" ;;
    promote-db) is_standby golddr || die "GoldDR is already promoted: resume instead" ;;
    attach-repo2) die "attach-repo2 doesn't abort: resume it" ;;
  esac
  generation="$(m .generation)"
  if [ "$(m .active)" = golddr ]; then
    generation=$((generation - 1))
    if [ "$(m .repo2)" = attached ]; then set_repo2_path golddr "$generation"; fi
  fi
  if gold_reachable; then agent_suspend gold; fi
  marker_set ".active = \"gold\" | .generation = ${generation} | .repo2 = \"attached\" | .run = null"
  on golddr patch cronjob "${RELEASE}-dr-agent" --type merge -p '{"spec":{"suspend":false}}' >/dev/null || true
  if gold_reachable; then
    unfence gold
    agent_resume gold
    note "- Aborted: Gold is active again and un-fenced"
  else
    note "- Aborted: the marker names Gold again. **Gold didn't answer:** when it does, start its database, APIs and edge as the runbook says (procedure D, abort) and un-suspend its dr-agent"
  fi
}

attach_repo2() {
  repo2_readable golddr "$(m .generation)" || die "OCIO still can't be read from GoldDR"
  KUBECONFIG="$KUBECONFIG_GOLDDR" helm get values "$RELEASE" -n "$OC_NAMESPACE" --all -o json \
    | jq -ce '.global.image.digests | select(type == "object" and length > 0)' > "$WORK/images.json" \
    || die "GoldDR's release has no image digests to redeploy"
  IMAGE_DIGESTS="$(cat "$WORK/images.json")" DEPLOY_REPO2=attached deploy_site golddr primary promote
  full_backup golddr repo2
  marker_set '.repo2 = "attached" | .run = null'
  note "- repo2 is attached again at generation $(m .generation) ($(repo2_path "$(m .generation)")), with a full backup"
}

init() {
  if marker_load; then die "the ${TARGET} marker exists (sequence $(m .sequence)); init writes only the first"; fi
  "$DR_STATE" initial "$TARGET" > "$WORK/initial.json"
  "$DR_STATE" sign "$TARGET" "$WORK/initial.json" > "$WORK/envelope.json"
  if [ -n "$HEAD_SHA" ]; then
    "$DR_STATE" write "$DR_STATE_CLONE" "$TARGET" "$WORK/envelope.json" "$HEAD_SHA"
  else
    # The branch's first commit: a push that creates it, refused if anything created it meanwhile
    git -C "$DR_STATE_CLONE" checkout -q --orphan dr-state-init
    git -C "$DR_STATE_CLONE" rm -rqf --cached . >/dev/null 2>&1 || true
    cp "$WORK/envelope.json" "${DR_STATE_CLONE}/${TARGET}.json"
    git -C "$DR_STATE_CLONE" add "${TARGET}.json"
    git -C "$DR_STATE_CLONE" -c user.name=sdg-dr-state -c user.email=sdg-dr-state@users.noreply.github.com \
      commit -q -m "dr-state: ${TARGET} sequence 1"
    git -C "$DR_STATE_CLONE" push -q origin HEAD:refs/heads/dr-state || die "dr-state appeared during init: run it again"
  fi
  marker_load
  note "- ${TARGET}'s marker written: Gold active, generation 1"
}

case "$ACTION" in
  preflight) preflight ;;
  init) init ;;
  start) start ;;
  resume)
    marker_load || die "no ${TARGET} marker"
    [ "$(m '.run.kind // ""')" = promote ] || die "no promote is in progress to resume"
    note "- Resuming at step $(step)"
    run_promote ;;
  abort) abort ;;
  attach-repo2)
    marker_load || die "no ${TARGET} marker"
    if [ "$(m .repo2)" = attached ] && [ -z "$(step)" ]; then note "- repo2 is attached: nothing to do"; exit 0; fi
    [ "$(m .active)" = golddr ] && [ -z "$(step)" ] || die "attach-repo2 needs GoldDR active with no run in progress"
    repo2_readable golddr "$(m .generation)" || die "OCIO still can't be read from GoldDR"
    record promote attach-repo2
    run_promote ;;
  *) die "Usage: $0 preflight|init|start|resume|abort|attach-repo2" ;;
esac
