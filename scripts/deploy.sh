#!/usr/bin/env bash
# The deploy's cluster steps, run by reusable-deploy.yml (and the promote and failback runs) through
# bcgov/action-oc-runner, logged in to the target namespace, from the repository root:
#   1. A release a cancelled run left pending-* is rolled back, or uninstalled when it never installed, since it blocks
#      every later upgrade. When the revision it would roll back to ran the other role, it stops instead: a rollback
#      must never undo a promote or failback (SDG-801, KTD2).
#   2. The Secrets no chart renders (scripts/deploy-preflight.sh) and, with DR_ENABLED, the marker guard
#      (scripts/dr-state.sh guard): the live PostgresCluster must match ROLE and the marker's repo2 generation.
#   3. Helm. The live shared-ui manifest stays in place during the rollout, and the new one replaces it afterwards.
#      Without DR_RUN a failed upgrade rolls back; promote and failback (DR_RUN set) never roll back, because they patch
#      the PostgresCluster's role before Helm.
#   4. A standby (ROLE=standby) must then answer the edge's maintenance placeholder and report a Patroni standby leader.
#
# Environment: release, url, values_file (scripts/deploy-values.sh outputs), DEPLOY_VALUES (its values file),
# SHARED_UI_DIR (manifest.json, signed for this deploy), ROLE, DR_ENABLED, DR_RUN, and the guard's DR_GENERATION,
# DR_REPO2 and PGBACKREST_S3_PATH. STANDBY_WAIT (seconds, default 180) bounds step 4's wait for the dr-agent's report.
#
# Usage: scripts/deploy.sh
set -euo pipefail

: "${release:?}" "${url:?}" "${values_file:?}" "${DEPLOY_VALUES:?}" "${SHARED_UI_DIR:?}"
ROLE="${ROLE:-primary}"
here="$(dirname "$0")"

# role_of <revision>: the role a revision of the release ran Postgres as
role_of() {
  helm get values "$release" --revision "$1" --all -o json \
    | jq -r 'if .postgres.standby.enabled == true then "standby" else "primary" end'
}

recover_pending() {
  local status previous role
  status="$(helm status "$release" -o json 2>/dev/null | jq -r .info.status || true)"
  [[ "$status" == pending-* ]] || return 0
  previous="$(helm history "$release" -o json \
    | jq -r '[.[] | select(.status | startswith("pending-") | not)] | last | .revision // empty')"
  if [ -n "$previous" ] && role="$(role_of "$previous")" && [ "$role" != "$ROLE" ]; then
    echo "Release ${release} is ${status}, and revision ${previous} ran it as a ${role}, not a ${ROLE}: not rolling" \
      "back across a role change. A person recovers it (docs/runbooks/database-backup-restore.md, procedures D and E)." >&2
    exit 1
  fi
  echo "Release ${release} is ${status}; rolling back"
  helm rollback "$release" --server-side=true --force-conflicts --wait --timeout 5m \
    || helm uninstall "$release" --wait --timeout 5m
}

helm_upgrade() {
  local chart helm_manifest="${SHARED_UI_DIR}/manifest.json" defer_manifest_patch=false rollback=(--rollback-on-failure)
  # file:// dependencies: leaf charts before the umbrella, which packages them
  for chart in portal-web portal-api console-web console-api gateway-api core-api shared-ui edge postgres dr-agent sdg; do
    helm dependency build "charts/${chart}" > /dev/null
  done
  # On an upgrade where a live manifest ConfigMap already exists, keep the live manifest untouched while Helm rolls out
  # the new pods, so old pods never serve a manifest pointing at a bundle hash they don't ship (nor break for up to 15m
  # if the new pod fails to become Ready). Once helm upgrade succeeds, patch the ConfigMap with the new manifest.
  if oc get configmap "${release}-shared-ui-manifest" -o jsonpath='{.data.manifest\.json}' \
    > "${SHARED_UI_DIR}/live-manifest.json" 2>/dev/null && [ -s "${SHARED_UI_DIR}/live-manifest.json" ]; then
    helm_manifest="${SHARED_UI_DIR}/live-manifest.json"
    defer_manifest_patch=true
  fi
  [ -z "${DR_RUN:-}" ] || rollback=()
  # A first install waits for PGO's cluster and the migrator's retries. Server-side apply with forced conflicts: the
  # re-signer patches the manifest ConfigMap under its own field manager (shared-ui-resign.yml), and the chart's values
  # must win again here, as with client-side apply. A failed upgrade's rollback inherits both flags.
  helm upgrade --install "$release" charts/sdg \
    -f "$values_file" -f "$DEPLOY_VALUES" \
    --set-file "shared-ui.manifest=${helm_manifest}" \
    --server-side=true --force-conflicts \
    ${rollback[@]+"${rollback[@]}"} --timeout 15m
  if [ "$defer_manifest_patch" = true ]; then
    jq -n --rawfile manifest "${SHARED_UI_DIR}/manifest.json" '{data: {"manifest.json": $manifest}}' \
      > "${SHARED_UI_DIR}/deploy-patch.json"
    oc patch configmap "${release}-shared-ui-manifest" --type=merge --field-manager=shared-ui-deploy \
      --patch-file "${SHARED_UI_DIR}/deploy-patch.json"
  fi
  helm status "$release"
}

# check_standby <deploy start, epoch seconds>: the edge serves the placeholder, and the dr-agent has reported a Patroni
# standby leader since the deploy started (it runs every minute)
check_standby() {
  local started="$1" headers status deadline data checked role=''
  headers="$(curl -sS -o /dev/null -D - --max-time 15 "${url}/" | tr -d '\r')" || true
  status="$(awk 'NR == 1 {print $2}' <<< "$headers")"
  if [ "$status" != 503 ] || ! grep -qi '^x-robots-tag: noindex' <<< "$headers"; then
    echo "The standby's edge answered ${url}/ with ${status:-nothing}, not the maintenance placeholder" >&2
    exit 1
  fi
  [ "$(oc get postgrescluster "${release}-postgres" -o jsonpath='{.spec.standby.enabled}')" = true ] \
    || { echo "PostgresCluster ${release}-postgres is not a standby" >&2; exit 1; }
  deadline=$((started + ${STANDBY_WAIT:-180}))
  while :; do
    data="$(oc get configmap "${release}-dr-status" -o json 2>/dev/null || echo '{}')"
    checked="$(jq -r '.data["checked-at"] // "0"' <<< "$data")"
    role="$(jq -r '.data["patroni.json"] // "{}" | fromjson? | .role // empty' <<< "$data")"
    if [[ "$checked" =~ ^[0-9]+$ ]] && [ "$checked" -ge "$started" ] && [ "$role" = standby_leader ]; then
      echo "The standby's edge serves the placeholder and Patroni reports a standby leader"
      return 0
    fi
    if [ "$(date +%s)" -ge "$deadline" ]; then
      echo "No dr-agent report of a Patroni standby leader since the deploy (last role: ${role:-none})" >&2
      exit 1
    fi
    sleep "${STANDBY_POLL:-15}"
  done
}

started="$(date +%s)"
recover_pending
# Secrets no chart renders (pgBackRest, the target's CA, the DR tunnel): PGO and the tunnel can't start without them,
# so stop before Helm touches the database (docs/runbooks/database-backup-restore.md)
"${here}/deploy-preflight.sh"
if [ "${DR_ENABLED:-}" = true ]; then ROLE="$ROLE" "${here}/dr-state.sh" guard; fi
helm_upgrade
if [ "$ROLE" = standby ]; then check_standby "$started"; fi
