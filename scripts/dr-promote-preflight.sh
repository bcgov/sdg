# shellcheck shell=bash
# Sourced by scripts/dr-promote.sh: the promote run's preflight (SDG-801, KTD11), which lists every failed check before
# it stops. READ_ONLY=true runs only what the narrow dr-monitor tokens can (the PostgresCluster and the agent's status,
# both read), for the summary an approver reads before approving; the approved run repeats it in full.

# find_digests <site>: the site's newest deployed-images record (KTD8) from merge runs (TEST) or release runs (PROD) on
# main or a v* tag, written to $WORK/images.json
find_digests() {
  local name workflow id
  name="deployed-images-${TARGET}$([ "$1" = gold ] || echo -golddr)"
  workflow="$([ "$TARGET" = test ] && echo merge.yml || echo release.yml)"
  id="$(gh api "repos/${REPOSITORY}/actions/artifacts?name=${name}&per_page=50" --jq '.artifacts
    | map(select(.expired | not)) | sort_by(.created_at) | reverse | .[].workflow_run.id' 2>/dev/null \
    | while read -r run; do
        gh api "repos/${REPOSITORY}/actions/runs/${run}" --jq "select(.path == \".github/workflows/${workflow}\") | .id"
      done | head -n1)"
  [ -n "$id" ] && gh run download "$id" -R "$REPOSITORY" -n "$name" -D "$WORK/images" >/dev/null 2>&1 \
    && jq -ce 'select(type == "object" and length > 0)' "$WORK/images/images.json" > "$WORK/images.json" 2>/dev/null
}

# keycloak_url <client id> <site url>: an authorize request with the site's BFF callback as its redirect
keycloak_url() {
  printf '%s/protocol/openid-connect/auth?response_type=code&scope=openid&client_id=%s&redirect_uri=%s' \
    "${KEYCLOAK_ISSUER_URL%/}" "$(jq -rn --arg v "$1" '$v | @uri')" "$(jq -rn --arg v "$2/api/auth/callback" '$v | @uri')"
}

preflight() {
  local failures=() overridden=() status probe code at gold_url golddr_urls url want got generation
  failed() { failures+=("$1"); }
  # overridable <reason>: fails unless the run gives an override reason
  overridable() { if [ -n "${OVERRIDE_REASON:-}" ]; then overridden+=("$1"); else failed "$1 (an override reason lets it pass)"; fi; }

  if ! marker_load; then
    failed "no ${TARGET} marker: run the init action first"
  elif [ "$ACTION" = start ]; then
    [ "$(m .active)" = gold ] || failed "the marker names $(m .active) active; promote moves Gold's role to GoldDR"
    [ -z "$(step)" ] || failed "a $(m .run.kind) is in progress (step $(step)): resume or abort it"
  fi
  generation="$(m '.generation // 1' 2>/dev/null || echo 1)"

  # Gold must not be serving the app (KTD11): from GitHub's runners, and from GoldDR (its agent's last probe)
  gold_url="$( (site_env gold; "${HERE}/deploy-values.sh" outputs) | sed -n 's/^url=//p')"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "${gold_url}/" || true)"
  [ "$code" != 200 ] || overridable "Gold's portal (${gold_url}) serves the app from GitHub's runners"
  if status="$(on golddr get configmap "${RELEASE}-dr-status" -o json 2>/dev/null)"; then
    probe="$(jq -r '.data["peer-probe"] // ""' <<< "$status")"
    code="${probe%% *}" at="${probe##* }"
    if ! [[ "$at" =~ ^[0-9]+$ ]] || [ $(($(date +%s) - at)) -gt 300 ]; then
      overridable "GoldDR's dr-agent hasn't probed Gold's portal in 5 minutes (${probe:-never})"
    elif [ "$code" = 200 ]; then
      overridable "Gold's portal serves the app from inside GoldDR (dr-agent, ${probe})"
    fi
    note "- GoldDR's standby: $(jq -r '.data["patroni.json"] // "{}" | fromjson? // {}
      | "\(.role // "unknown"), \(.replication_state // "not streaming"), replayed \(.xlog.replayed_location // "?")"' <<< "$status")"
  else
    failed "can't read GoldDR's ${RELEASE}-dr-status"
  fi
  if is_standby golddr 2>/dev/null; then :; else failed "GoldDR's ${CLUSTER} isn't a standby"; fi
  find_digests gold || failed "no deployed-images-${TARGET} record from Gold's last $([ "$TARGET" = test ] && echo merge || echo release) run"

  if [ "${READ_ONLY:-false}" != true ]; then
    # Vault, the registry and Keycloak's redirect URIs, from inside GoldDR
    golddr_urls="$(site_urls golddr)"
    while read -r code url; do
      case "$url" in
        */sys/health*) want=200 ;;
        */v2/) want=401 ;;
        *) want=200 ;;
      esac
      [ "$code" = "$want" ] || failed "from GoldDR, ${url%%\?*} answered ${code:-nothing}, not ${want}"
    done < <(probe_urls golddr "${VAULT_HEALTH_URL:-https://vault.developer.gov.bc.ca/v1/sys/health?standbyok=true&perfstandbyok=true}" \
      https://ghcr.io/v2/ \
      "$(keycloak_url "${KEYCLOAK_CLIENT_ID:-}" "$(sed -n 's/^url=//p' <<< "$golddr_urls")")" \
      "$(keycloak_url "${KEYCLOAK_CONSOLE_CLIENT_ID:-}" "$(sed -n 's/^console_url=//p' <<< "$golddr_urls")")")
    # OCIO separately: unreadable takes the degraded path, only with a reason (KTD6)
    if ! repo2_readable golddr "$generation"; then
      overridable "OCIO's generation ${generation} ($(repo2_path "$generation")) can't be read from GoldDR: promoting would detach repo2"
    fi
    # shellcheck disable=SC2016 # $$ quotes SQL
    got="$(sql_on golddr 'select coalesce(max(created_at)::text, $$none$$) from core.__drizzle_migrations' 2>/dev/null || echo unknown)"
    want="$(jq -r '.entries[-1] | "\(.tag) (\(.when))"' "${HERE}/../packages/database/migrations/meta/_journal.json" 2>/dev/null || echo unknown)"
    note "- Migrations: GoldDR's newest applied is ${got}; this checkout's newest is ${want}"
  fi

  # The reason goes to the summary only: never the marker, never the log
  if [ "${#overridden[@]}" -gt 0 ]; then
    [ -z "${SUMMARY:-}" ] || { echo "- **Overridden** (reason: ${OVERRIDE_REASON}):"; printf '  - %s\n' "${overridden[@]}"; } >> "$SUMMARY"
    printf 'Overridden: %s\n' "${overridden[@]}"
  fi
  if [ "${#failures[@]}" -gt 0 ]; then
    note "- **Preflight failed**, nothing changed:"
    printf '  - %s\n' "${failures[@]}" | while IFS= read -r line; do note "$line"; done
    exit 1
  fi
  note "- Preflight passed"
}
