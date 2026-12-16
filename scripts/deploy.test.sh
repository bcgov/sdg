#!/usr/bin/env bash
# Tests scripts/deploy.sh (SDG-801, KTD2) with stub helm, oc and curl, and stub preflight and guard scripts beside a
# copy of it: pending-release recovery across a role change, the rollback flag, the guard, the deferred manifest patch
# and the standby check.
#
# Usage: scripts/deploy.test.sh
set -uo pipefail

SOURCE="$(cd "$(dirname "$0")" && pwd)/deploy.sh"
FAILED=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1
mkdir bin scripts ui
cp "$SOURCE" scripts/deploy.sh
# shellcheck disable=SC2016 # expanded when the stubs run
printf '#!/usr/bin/env bash\necho preflight >> "$LOG"\n' > scripts/deploy-preflight.sh
# shellcheck disable=SC2016 # likewise
printf '#!/usr/bin/env bash\necho "guard $1 ROLE=$ROLE" >> "$LOG"\n' > scripts/dr-state.sh

# helm: logs each call; STATUS is the release's status, HISTORY its history, ROLES the revision:role pairs it ran
cat > bin/helm <<'EOF'
#!/usr/bin/env bash
echo "helm $*" >> "$LOG"
case "$1" in
  status) [[ "$*" != *"-o json"* ]] || printf '{"info":{"status":"%s"}}' "$STATUS" ;;
  history) printf '%s' "$HISTORY" ;;
  get) rev="$(sed -n 's/.*--revision \([0-9]*\).*/\1/p' <<< "$*")"
    role="$(tr ' ' '\n' <<< "$ROLES" | sed -n "s/^${rev}://p")"
    if [ "$role" = standby ]; then echo '{"postgres":{"standby":{"enabled":true}}}'; else echo '{"postgres":{}}'; fi ;;
  rollback) [ -z "${ROLLBACK_FAILS:-}" ] || exit 1 ;;
esac
EOF
# oc: the live manifest ConfigMap (LIVE_MANIFEST), the PostgresCluster's standby field (LIVE_STANDBY) and the dr-agent's
# report (DR_STATUS)
cat > bin/oc <<'EOF'
#!/usr/bin/env bash
echo "oc $*" >> "$LOG"
case "$*" in
  "get configmap ${release}-shared-ui-manifest"*) [ -n "${LIVE_MANIFEST:-}" ] && printf '%s' "$LIVE_MANIFEST" ;;
  "get postgrescluster"*) printf '%s' "${LIVE_STANDBY:-}" ;;
  "get configmap ${release}-dr-status"*) printf '%s' "${DR_STATUS:-}" ;;
esac
EOF
# curl: the edge's answer, EDGE ("placeholder" or "app")
cat > bin/curl <<'EOF'
#!/usr/bin/env bash
if [ "$EDGE" = placeholder ]; then printf 'HTTP/2 503\r\nretry-after: 3600\r\nx-robots-tag: noindex, nofollow\r\n\r\n'
else printf 'HTTP/2 200\r\ncontent-type: text/html\r\n\r\n'; fi
EOF
chmod +x bin/* scripts/*
echo '{"signed":"new"}' > ui/manifest.json

pass() { echo "PASS: $1"; }
failed() { echo "FAIL: $1"; FAILED=1; }
# shellcheck disable=SC2329 # called through check
logged() { grep -q -- "$1" log; }
# run [VAR=value...]: deploy.sh with the defaults below, its output in out and its calls in log
run() {
  : > log
  env PATH="$TMP/bin:$PATH" LOG="$TMP/log" release=sdg-test url=https://sdg-test.example values_file=charts/sdg/values-test.yaml \
    DEPLOY_VALUES=deploy.yaml SHARED_UI_DIR="$TMP/ui" STATUS=deployed HISTORY='[]' ROLES='' EDGE=app STANDBY_WAIT=0 \
    STANDBY_POLL=0 "$@" scripts/deploy.sh > out 2>&1
}
expect_ok() { if run "${@:2}"; then pass "$1"; else failed "$1: $(tail -3 out)"; fi; }
expect_stop() {
  if run "${@:3}"; then failed "$1: deployed"
  elif grep -qF -- "$2" out; then pass "$1"
  else failed "$1: expected '$2', got: $(tail -3 out)"; fi
}
check() { if "${@:2}"; then pass "$1"; else failed "$1"; fi; }

echo "Pending releases"
HIST='[{"revision":4,"status":"superseded"},{"revision":5,"status":"deployed"},{"revision":6,"status":"pending-upgrade"}]'
expect_ok "a pending upgrade over the same role rolls back" STATUS=pending-upgrade HISTORY="$HIST" ROLES="5:primary"
check "  ... reading revision 5, the one it rolls back to" logged "helm get values sdg-test --revision 5"
check "  ... and rolls back" logged "helm rollback sdg-test"
expect_stop "a pending upgrade over a role change stops" "not rolling back across a role change" \
  STATUS=pending-upgrade HISTORY="$HIST" ROLES="5:standby"
check "  ... without rolling back" eval '! logged "helm rollback"'
check "  ... or touching Helm's release" eval '! logged "helm upgrade"'
expect_ok "a pending first install with nothing to roll back to is uninstalled" STATUS=pending-install \
  HISTORY='[{"revision":1,"status":"pending-install"}]' ROLLBACK_FAILS=1
check "  ... after its rollback fails" logged "helm uninstall sdg-test"
expect_ok "a deployed release isn't rolled back"
check "  ... before the upgrade" eval '! logged "helm rollback"'

echo "Upgrade"
check "an ordinary deploy rolls back on failure" logged "--rollback-on-failure"
check "  ... after the preflight" grep -qx preflight log
check "  ... with no guard while DR is off" eval '! logged "guard"'
check "  ... and the signed manifest when there's no live one" logged "shared-ui.manifest=${TMP}/ui/manifest.json"
expect_ok "a promote or failback deploy" DR_RUN=promote
check "  ... never rolls back" eval '! logged "--rollback-on-failure"'
expect_ok "with DR on" DR_ENABLED=true ROLE=standby LIVE_STANDBY=true EDGE=placeholder \
  DR_STATUS="{\"data\":{\"checked-at\":\"9999999999\",\"patroni.json\":\"{\\\"role\\\":\\\"standby_leader\\\"}\"}}"
check "  ... the guard runs with the deploy's role" logged "guard guard ROLE=standby"
expect_ok "with a live manifest" LIVE_MANIFEST='{"signed":"old"}'
check "  ... Helm keeps it during the rollout" logged "shared-ui.manifest=${TMP}/ui/live-manifest.json"
check "  ... and the new one is patched in after" logged "oc patch configmap sdg-test-shared-ui-manifest"

echo "Standby"
report() { printf '{"data":{"checked-at":"%s","patroni.json":"{\\"role\\":\\"%s\\"}"}}' "$1" "$2"; }
expect_ok "a standby serving the placeholder with a standby leader passes" ROLE=standby LIVE_STANDBY=true EDGE=placeholder \
  DR_STATUS="$(report 9999999999 standby_leader)"
expect_stop "a standby whose edge serves the apps fails" "not the maintenance placeholder" ROLE=standby \
  LIVE_STANDBY=true EDGE=app DR_STATUS="$(report 9999999999 standby_leader)"
expect_stop "a standby whose PostgresCluster isn't one fails" "is not a standby" ROLE=standby LIVE_STANDBY='' \
  EDGE=placeholder DR_STATUS="$(report 9999999999 standby_leader)"
expect_stop "a standby whose Patroni reports a leader fails" "last role: master" ROLE=standby LIVE_STANDBY=true \
  EDGE=placeholder DR_STATUS="$(report 9999999999 master)"
expect_stop "a report from before the deploy doesn't count" "last role: standby_leader" ROLE=standby \
  LIVE_STANDBY=true EDGE=placeholder DR_STATUS="$(report 1 standby_leader)"
expect_stop "no report fails" "last role: none" ROLE=standby LIVE_STANDBY=true EDGE=placeholder
expect_ok "a primary skips the standby check" EDGE=app
check "  ... and reads no dr-agent report" eval '! logged "dr-status"'

exit "$FAILED"
