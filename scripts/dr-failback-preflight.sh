# shellcheck shell=bash
# Sourced by scripts/dr-failback.sh: the failback run's preflight (SDG-801, KTD13), which lists every failed check
# before it stops. READ_ONLY=true runs only what the narrow dr-monitor tokens can (the PostgresClusters, read), with the
# ready report, for the summary an approver reads before approving; the approved run repeats it in full.

# ready_posted: the scheduled ready-to-fail-back check (dr-checks.yml, scripts/dr-check.sh ready) posted during Gold's
# current healthy streak, and its newest entry is under READY_MAX_AGE seconds (default 7200) old
ready_posted() {
  GITHUB_REPOSITORY="$REPOSITORY" "${HERE}/dr-check.sh" history "dr-check-ready-${TARGET}" "$WORK/ready" >/dev/null 2>&1 \
    || return 1
  jq -e --argjson since "$(($(date +%s) - ${READY_MAX_AGE:-7200}))" '(.[-1].at // 0) >= $since
    and (reverse | (map(.healthy) | index(false) // length) as $n | .[:$n] | any(.posted == true))' \
    "$WORK/ready/history.json" >/dev/null
}

preflight() {
  # shellcheck disable=SC2034 # read by preflight_result (scripts/dr-run-lib.sh)
  local failures=() overridden=() live generation=1
  if ! marker_load; then
    failed "no ${TARGET} marker: DR isn't set up"
  else
    generation="$(m .generation)"
    if [ "$ACTION" = start ]; then
      [ "$(m .active)" = golddr ] || failed "the marker names $(m .active) active; failback moves GoldDR's role back to Gold"
      [ -z "$(step)" ] || failed "a $(m .run.kind) is in progress (step $(step)): resume or abort it"
    fi
    [ "$(m .repo2)" = attached ] || failed "repo2 is detached: run DR Promote's attach-repo2 once OCIO answers; failback needs generation $((generation - 1)) for Gold's tail"
  fi
  ready_posted || overridable "no ready-to-fail-back report from Gold's current healthy streak (DR Checks, ready)"

  # Gold answers and holds either its old, fenced primary or (after an earlier abort) GoldDR's standby or nothing
  if live="$(on gold get postgrescluster "$CLUSTER" --ignore-not-found -o json 2>/dev/null)"; then
    note "- Gold's ${CLUSTER}: $(jq -r 'if . == null then "none"
      elif .spec.standby.enabled == true then "GoldDR'"'"'s standby"
      else "its former primary, \(if .spec.shutdown == true then "shut down" else "running" end), on \(.spec.backups.pgbackrest.global["repo2-path"] // "no repo2")" end' \
      <<< "${live:-null}")"
  else
    failed "Gold's cluster doesn't answer"
  fi
  if is_standby golddr 2>/dev/null || ! on golddr get postgrescluster "$CLUSTER" -o name >/dev/null 2>&1; then
    failed "GoldDR's ${CLUSTER} isn't a primary"
  fi

  if [ "${READ_ONLY:-false}" != true ]; then
    writable golddr || failed "GoldDR's database isn't writable"
    live_digests golddr || failed "GoldDR's release has no image digests for Gold's deploys"
    repo2_readable gold "$generation" \
      || failed "OCIO's generation ${generation} ($(repo2_path "$generation")) can't be read from Gold: Gold's standby restores from it"
  fi
  preflight_result
}
