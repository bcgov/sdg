#!/usr/bin/env bash
# Moves the target's primary back from GoldDR to Gold (SDG-801, KTD6, KTD7, KTD12, KTD13), run by
# .github/workflows/dr-failback.yml; docs/runbooks/database-backup-restore.md, procedure E. Every step is recorded in the
# marker before it acts, and checks the live state first, so resume repeats none of what's done.
#
#   scripts/dr-failback.sh preflight  the checks only (READ_ONLY=true: what the dr-monitor tokens can read)
#   scripts/dr-failback.sh start      preflight, then Gold's tail: archived to generation N, its gap past the fork reported
#   scripts/dr-failback.sh resume     carry on from the marker's recorded step
#   scripts/dr-failback.sh abort      before Gold's promotion only: GoldDR primary and serving again
#   scripts/dr-failback.sh phase      phase=tail or phase=rebuild, for the run in progress
#
# Steps: tail, then (approval) keep-gold-pvc (override only), delete-gold, standby-gold, switchover, then with the marker
# flip repo2-path, promote-gold (the point of no return), backup, logins, deploy, smoke, resume-agent, rebuild-golddr.
# APPROVAL_GATE=true stops a run before the first step after tail and writes next=rebuild to OUTPUT, so the workflow's
# rebuild job asks for approval with the gap in front of the approver.
#
# Environment: scripts/dr-run-lib.sh's and scripts/dr-run-steps.sh's, GH_TOKEN, and OVERRIDE_REASON (lets a missing
# ready report pass, and a tail Gold can't archive, whose data PVCs are then kept; it goes in the job summary only).
# Bounds, in seconds: WAL_SWITCH_WAIT (60), ARCHIVE_WAIT (300), REPLAY_WAIT (300), CATCHUP_WAIT (3600), SHUTDOWN_WAIT
# (300), DELETE_WAIT (900), MERGE_WAIT (1500, the deploy's timeout).
set -euo pipefail

ACTION="${1:-}"
here="$(dirname "$0")"
# shellcheck source=scripts/dr-run-lib.sh
. "${here}/dr-run-lib.sh"
# shellcheck source=scripts/dr-run-steps.sh
. "${here}/dr-run-steps.sh"
# shellcheck source=scripts/dr-failback-preflight.sh
. "${here}/dr-failback-preflight.sh"
WAL_SWITCH_WAIT="${WAL_SWITCH_WAIT:-60}"
ARCHIVE_WAIT="${ARCHIVE_WAIT:-300}"
REPLAY_WAIT="${REPLAY_WAIT:-300}"
CATCHUP_WAIT="${CATCHUP_WAIT:-3600}"
SHUTDOWN_WAIT="${SHUTDOWN_WAIT:-300}"
DELETE_WAIT="${DELETE_WAIT:-900}"
MERGE_WAIT="${MERGE_WAIT:-1500}"
PGO=postgres-operator.crunchydata.com
KEPT=sdg.gov.bc.ca/dr-kept-generation

lsn_ok() { [[ "$1" =~ ^[0-9A-F]+/[0-9A-F]+$ ]]; }
live_pc() { on "$1" get postgrescluster "$CLUSTER" --ignore-not-found -o json; }
set_shutdown() { on "$1" patch postgrescluster "$CLUSTER" --type merge -p "{\"spec\":{\"shutdown\":$2}}" >/dev/null; }
# old_generation: Gold's generation before the flip, N (GoldDR's is the marker's, N+1)
old_generation() { echo $(($(m .generation) - 1)); }
kept() { on gold get pvc -l "${KEPT}=$(old_generation)" -o name; }

# --- Gold's tail (KTD13): its former primary started behind the fence, its last WAL in generation N, and what only it
# held, against the fork point in GoldDR's timeline history
archived_past() { local newest; newest="$(newest_archived gold)" && [ -n "$newest" ] && [[ ! "$newest" < "$1" ]]; }
report_gap() {
  local tli fork bytes
  tli="$(sql_on gold 'select timeline_id from pg_control_checkpoint()')"
  fork="$(sql_on golddr "select pg_read_file('pg_wal/' || lpad(upper(to_hex(timeline_id)), 8, '0') || '.history')
    from pg_control_checkpoint()" | awk -v t="$tli" '$1 == t { print $2 }' | tail -n1)"
  if ! lsn_ok "$fork"; then
    note "- **Gap:** unknown: GoldDR's timeline history doesn't name Gold's timeline ${tli:-?}"
    return
  fi
  bytes="$(sql_on gold "select pg_wal_lsn_diff('$1', '${fork}')")"
  case "$bytes" in
    -* | 0) note "- **Gap:** none. Gold's WAL ends at $1, at or before GoldDR's fork at ${fork}" ;;
    *) note "- **Gap: ${bytes} bytes.** Gold's WAL ends at $1, past GoldDR's fork at ${fork} (timeline ${tli})." \
      "Only Gold held them; they stay in generation $(old_generation) ($(repo2_path "$(old_generation)")) for procedure A." \
      "A few hundred bytes are Gold's own shutdown and startup records." ;;
  esac
}
archive_tail() {
  local end segment
  set_shutdown gold false
  wait_until "$PROMOTE_WAIT" writable gold || { note "- Gold's database didn't start"; return 1; }
  end="$(bounded "$WAL_SWITCH_WAIT" sql_on gold 'select pg_switch_wal()')" || true
  lsn_ok "$end" || { note "- Gold's WAL switch didn't return"; return 1; }
  segment="$(sql_on gold "select pg_walfile_name('${end}')" | cut -c9-24)"
  if ! wait_until "$ARCHIVE_WAIT" archived_past "$segment"; then
    note "- Generation $(old_generation) doesn't hold Gold's last WAL segment (${segment})"
    return 1
  fi
  note "- Gold's tail is archived: generation $(old_generation) holds its WAL up to ${end}"
  report_gap "$end"
}
tail_step() {
  local live path
  live="$(live_pc gold)"
  if [ -z "$live" ] || [ "$(jq -r '.spec.standby.enabled // false' <<< "$live")" = true ]; then
    note "- Gold has $([ -z "$live" ] && echo "no ${CLUSTER}" || echo "GoldDR's standby already"): no tail to archive"
    record failback standby-gold
    return
  fi
  path="$(jq -r '.spec.backups.pgbackrest.global["repo2-path"] // ""' <<< "$live")"
  [ "$path" = "$(repo2_path "$(old_generation)")" ] \
    || die "Gold's repo2-path is '${path}', not generation $(old_generation)'s: its tail must never reach another generation"
  agent_suspend gold
  fence gold
  if archive_tail; then
    set_shutdown gold true
    record failback delete-gold
    return
  fi
  set_shutdown gold true || true
  [ -n "${OVERRIDE_REASON:-}" ] || die "Gold couldn't start or archive its tail and no override reason was given; nothing was deleted. Resume with a reason to keep Gold's data PVCs through the rebuild, or abort."
  note "- Gold's tail isn't archived: its data PVCs are kept through the rebuild (override)"
  record failback keep-gold-pvc
}

# --- Gold rebuilt as GoldDR's standby. keep_step (override): every Gold data PVC loses its owner and PGO's labels, so the
# delete leaves it, and is labelled with generation N; a database that can't start names no leader.
keep_step() {
  local pvc
  for pvc in $(on gold get pvc -l "${PGO}/cluster=${CLUSTER},${PGO}/data=postgres" -o name); do
    on gold patch "$pvc" --type merge -p "$(jq -cn --arg p "$PGO" --arg k "$KEPT" --arg n "$(old_generation)" \
      '{metadata: {ownerReferences: null, labels: ({($k): $n} + ([
        "cluster", "data", "instance", "instance-set", "role"] | map({key: "\($p)/\(.)", value: null}) | from_entries))}}')" >/dev/null
  done
  [ -n "$(kept)" ] || die "Gold has no data PVC to keep"
  note "- **Kept** through the rebuild, labelled ${KEPT}=$(old_generation): $(kept | tr '\n' ' ')(procedure A; a person deletes them once done)"
  record failback delete-gold
}
gone() { [ -z "$(live_pc "$1")" ] && [ -z "$(on "$1" get pvc -l "${PGO}/cluster=${CLUSTER}" -o name)" ]; }
# delete_cluster <site>: the PostgresCluster and its volumes gone, so the next one fits the quota
delete_cluster() {
  on "$1" delete postgrescluster "$CLUSTER" --ignore-not-found --wait=false >/dev/null
  wait_until "$DELETE_WAIT" gone "$1" || die "$1's ${CLUSTER} or its volumes are still there ${DELETE_WAIT}s after the delete"
  log "$1: ${CLUSTER} and its volumes are deleted"
}
caught_up() {
  [ "$(sql_on gold 'select status from pg_stat_wal_receiver' 2>/dev/null)" = streaming ] \
    && [ "$(sql_on gold "select pg_last_wal_replay_lsn() >= '$1'::pg_lsn" 2>/dev/null)" = t ]
}
standby_step() {
  local position
  live_digests golddr || die "GoldDR's release has no image digests"
  IMAGE_DIGESTS="$(cat "$WORK/images.json")" deploy_site gold standby failback
  position="$(sql_on golddr 'select pg_current_wal_lsn()')"
  wait_until "$CATCHUP_WAIT" caught_up "$position" || die "Gold's standby isn't streaming past GoldDR's ${position}"
  note "- Gold is GoldDR's standby, streaming, past ${position}"
  record failback switchover
}

# --- The switchover, every writer stopped: GoldDR fenced, its last position captured, shut down, and Gold past it
received_past() { [ "$(sql_on gold "select pg_last_wal_receive_lsn() >= '$1'::pg_lsn" 2>/dev/null)" = t ]; }
stopped() { [ -z "$(leader_of "$1" 2>/dev/null)" ]; }
switchover_step() {
  local position
  fence golddr
  set_shutdown golddr false # a resumed switchover captures again
  wait_until "$PROMOTE_WAIT" writable golddr || die "GoldDR's database isn't writable"
  position="$(bounded "$WAL_SWITCH_WAIT" sql_on golddr 'select pg_switch_wal()')" || true
  lsn_ok "$position" || die "GoldDR's WAL switch didn't return: resume, or abort"
  set_shutdown golddr true
  wait_until "$SHUTDOWN_WAIT" stopped golddr || die "GoldDR's database hasn't stopped: resume, or abort"
  if ! wait_until "$REPLAY_WAIT" received_past "$position"; then
    restore_golddr
    die "Gold hadn't received GoldDR's last position ${position}, so it wasn't promoted: GoldDR serves again, with Gold still its standby. Start a new failback once the stream is healthy."
  fi
  note "- GoldDR stopped at ${position}, and Gold received past it"
  record failback repo2-path '.active = "gold" | .generation += 1'
}

# --- Gold's promotion, in KTD6's order, then GoldDR rebuilt as its standby
repo2_step() {
  agent_suspend gold
  set_repo2_path gold "$(m .generation)"
  record failback promote-gold
}
promote_step() {
  if is_standby gold; then promote_db gold attached
  else wait_until "$PROMOTE_WAIT" writable gold || die "Gold isn't a standby and isn't writable"; fi
  record failback backup
}
deploy_step() {
  live_digests golddr || die "GoldDR's release has no image digests"
  IMAGE_DIGESTS="$(cat "$WORK/images.json")" deploy_site gold primary failback
  record failback smoke
}
smoke_step() {
  smoke gold || die "Gold's smoke test failed; fix it and resume"
  note "- Gold serves the target again:"
  site_urls gold | while IFS='=' read -r _ url; do note "  - ${url}"; done
  record failback resume-agent
}
rebuild_step() {
  live_digests gold || die "Gold's release has no image digests"
  is_standby golddr || delete_cluster golddr
  IMAGE_DIGESTS="$(cat "$WORK/images.json")" deploy_site golddr standby failback
  marker_set '.run = null'
  note "- Failback done: Gold is ${TARGET}'s primary on generation $(m .generation), and GoldDR is its standby"
}
run_failback() {
  while :; do
    if [ "${APPROVAL_GATE:-false}" = true ] && [ "$(step)" != tail ]; then
      note "- Next: step $(step), once the rebuild job is approved"
      [ -z "${OUTPUT:-}" ] || echo next=rebuild >> "$OUTPUT"
      return
    fi
    case "$(step)" in
      tail) tail_step ;;
      keep-gold-pvc) keep_step ;;
      delete-gold) delete_cluster gold; note "- Gold's former ${CLUSTER} is deleted; generation $(old_generation) stays"; record failback standby-gold ;;
      standby-gold) standby_step ;;
      switchover) switchover_step ;;
      repo2-path) repo2_step ;;
      promote-gold) promote_step ;;
      backup) full_backup gold repo2; record failback logins ;;
      logins) check_logins gold; record failback deploy ;;
      deploy) deploy_step ;;
      smoke) smoke_step ;;
      resume-agent) agent_resume gold; record failback rebuild-golddr ;;
      rebuild-golddr) rebuild_step; return ;;
      *) die "unknown step '$(step)'" ;;
    esac
  done
}

# --- Aborts (KTD13): GoldDR is primary until Gold's promotion. restore_golddr: GoldDR serving again, its dr-agent
# suspended first and resumed under KTD7's rule; Gold's agent un-suspended, since Gold is then a standby or empty.
restore_golddr() {
  agent_suspend golddr
  if [ "$(m .active)" = gold ]; then
    if is_standby gold; then set_repo2_path gold "$(old_generation)"; fi
    marker_set ".active = \"golddr\" | .generation = $(old_generation) | .run = null"
  else
    marker_set '.run = null'
  fi
  unfence golddr
  agent_resume golddr
  on gold patch cronjob "${RELEASE}-dr-agent" --type merge -p '{"spec":{"suspend":false}}' >/dev/null || true
}
# refence_gold: Gold's former primary shut down behind its fence again, and its dr-agent back on
refence_gold() {
  [ -z "$(kept)" ] || die "Gold's data PVCs are already kept apart from its ${CLUSTER}: resume instead"
  set_shutdown gold true
  marker_set '.run = null'
  on gold patch cronjob "${RELEASE}-dr-agent" --type merge -p '{"spec":{"suspend":false}}' >/dev/null
  note "- Aborted: Gold's former primary is shut down behind its fence again; GoldDR stays primary"
}
drop_gold_standby() {
  on gold delete postgrescluster "$CLUSTER" --ignore-not-found --wait=false >/dev/null
  restore_golddr
  note "- Aborted: Gold's standby is deleted; GoldDR stays primary"
}
abort() {
  local live
  marker_load || die "no ${TARGET} marker"
  [ "$(m '.run.kind // ""')" = failback ] || die "no failback is in progress"
  case "$(step)" in
    backup | logins | deploy | smoke | resume-agent | rebuild-golddr) die "past Gold's promotion (step $(step)): resume instead" ;;
    promote-gold) is_standby gold || die "Gold is already promoted: resume instead"
      restore_golddr; note "- Aborted: the marker names GoldDR again, which serves; Gold stays its standby" ;;
    repo2-path) restore_golddr; note "- Aborted: the marker names GoldDR again, which serves; Gold stays its standby" ;;
    tail | keep-gold-pvc) refence_gold ;;
    delete-gold)
      live="$(live_pc gold)"
      if [ -n "$live" ] && [ -z "$(jq -r '.metadata.deletionTimestamp // ""' <<< "$live")" ]; then refence_gold
      else drop_gold_standby; fi ;;
    standby-gold) drop_gold_standby ;;
    switchover)
      if [ "$(pc golddr | jq -r '.spec.shutdown // false')" = true ]; then
        restore_golddr; note "- Aborted: GoldDR is started again and serves; Gold stays its standby"
      else drop_gold_standby; fi ;;
    *) die "unknown step '$(step)'" ;;
  esac
}

start() {
  preflight
  record failback tail
  wait_until "$MERGE_WAIT" merge_idle || die "a deploy of ${TARGET} is still running; resume once it ends"
  run_failback
}

case "$ACTION" in
  preflight) preflight ;;
  start) start ;;
  resume)
    marker_load || die "no ${TARGET} marker"
    [ "$(m '.run.kind // ""')" = failback ] || die "no failback is in progress to resume"
    note "- Resuming at step $(step)"
    run_failback ;;
  abort) abort ;;
  phase)
    marker_load || die "no ${TARGET} marker"
    [ "$(m '.run.kind // ""')" = failback ] || die "no failback is in progress"
    echo "phase=$([ "$(step)" = tail ] && echo tail || echo rebuild)" ;;
  *) die "Usage: $0 preflight|start|resume|abort|phase" ;;
esac
