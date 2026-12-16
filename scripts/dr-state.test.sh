#!/usr/bin/env bash
# Tests scripts/dr-state.sh (SDG-801, KTD1, KTD2): marker verification, the compare-and-swap write against a local bare
# repository, the head check, the pre-Helm guard against a stub `oc`, and the deploy-order plan.
#
# Usage: scripts/dr-state.test.sh
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/dr-state.sh"
FAILED=0
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1

key() { openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1.pem" 2>/dev/null
  openssl pkey -in "$1.pem" -pubout -out "$1.pub" 2>/dev/null; }
key trusted && key other
export DR_STATE_SIGNING_KEY DR_STATE_PUBLIC_KEYS
DR_STATE_SIGNING_KEY="$(cat trusted.pem)"
DR_STATE_PUBLIC_KEYS="$(cat trusted.pub)"

# payload <jq updates>: a valid prod payload, changed by the jq expression
payload() { "$SCRIPT" initial prod | jq -cS "${1:-.}"; }
# raw_envelope <signing key file> <payload text>: signs any bytes, bypassing sign's payload check
raw_envelope() {
  printf '%s' "$2" > raw.payload
  { printf 'sdg-dr-state-v1\n'; cat raw.payload; } > raw.signed
  openssl dgst -sha256 -sign "$1" -out raw.sig raw.signed
  local id
  id="$(openssl pkey -in "$1" -pubout -outform DER 2>/dev/null | openssl dgst -sha256 -r | cut -c1-16)"
  jq -cn --arg id "$id" --arg p "$(openssl base64 -A < raw.payload | tr '+/' '-_' | tr -d '=')" \
    --arg s "$(openssl base64 -A < raw.sig | tr '+/' '-_' | tr -d '=')" '{keyId: $id, payload: $p, sig: $s}'
}
pass() { echo "PASS: $1"; }
# check <name> <command...>: passes when the command succeeds
check() { local name="$1"; shift; if "$@"; then pass "$name"; else failed "$name"; fi; }
failed() { echo "FAIL: $1"; FAILED=1; }
# accepts <name> <command...> / refuses <name> <expected stderr text> <command...>
accepts() { local name="$1"; shift; if "$@" > out 2> err; then pass "$name"; else failed "$name: $(cat err)"; fi; }
refuses() {
  local name="$1" needle="$2"
  shift 2
  if "$@" > out 2> err; then failed "${name}: accepted"
  elif grep -qF -- "$needle" err; then pass "$name"
  else failed "${name}: expected '${needle}', got: $(cat err)"; fi
}

echo "Verify"
payload > good.json
"$SCRIPT" sign prod good.json > good.env
accepts "a signed prod marker verifies" "$SCRIPT" verify prod good.env
check "verify prints the payload" grep -q '"active":"gold"' out
accepts "resolve reads it" "$SCRIPT" resolve prod good.env
check "resolve names the standby and generation" grep -qx -e 'standby=golddr' out
check "resolve names the generation" grep -qx -e 'generation=1' out
jq -c '.sig = ""' good.env > unsigned.env
refuses "an unsigned marker" "bad signature" "$SCRIPT" verify prod unsigned.env
jq -c '.payload = "e30"' good.env > swapped.env
refuses "a payload under another payload's signature" "bad signature" "$SCRIPT" verify prod swapped.env
DR_STATE_SIGNING_KEY="$(cat other.pem)" "$SCRIPT" sign prod good.json > other.env
refuses "a marker signed by another key" "untrusted key" "$SCRIPT" verify prod other.env
"$SCRIPT" initial test > test.json && "$SCRIPT" sign test test.json > test.env
refuses "a TEST marker read as PROD's" "not a prod marker" "$SCRIPT" verify prod test.env
raw_envelope trusted.pem "$(payload 'del(.active)')" > noactive.env
refuses "a marker without the active site" "does not match" "$SCRIPT" verify prod noactive.env
raw_envelope trusted.pem "$(payload '.active = "silver"')" > silver.env
refuses "a marker naming an unknown site" "does not match" "$SCRIPT" verify prod silver.env
raw_envelope trusted.pem "$(payload '.generation = 1.5')" > half.env
refuses "a fractional generation" "does not match" "$SCRIPT" verify prod half.env
raw_envelope trusted.pem "$(payload '.generation = "2"')" > string.env
refuses "a generation given as a string" "does not match" "$SCRIPT" verify prod string.env
raw_envelope trusted.pem "$(payload '.reason = "free text"')" > extra.env
refuses "a marker with a key outside the schema" "does not match" "$SCRIPT" verify prod extra.env
raw_envelope trusted.pem 'not json' > notjson.env
refuses "a payload that isn't JSON" "not JSON" "$SCRIPT" verify prod notjson.env
refuses "a lower sequence than one accepted (a replay)" "replay" "$SCRIPT" verify prod good.env --min-sequence 2
DR_STATE_PUBLIC_KEYS="$(cat other.pub trusted.pub)" accepts "a rotation can trust two keys" "$SCRIPT" verify prod good.env
DR_STATE_PUBLIC_KEYS='' refuses "no trusted keys" "no trusted keys" "$SCRIPT" verify prod good.env
payload '.run = {kind: "promote", step: "replayed"}' > running.json
"$SCRIPT" sign prod running.json > running.env
accepts "a marker recording a promote in progress" "$SCRIPT" resolve prod running.env
check "resolve reports the run's step" grep -qx 'run=promote:replayed' out
refuses "sign refuses a payload outside the schema" "does not match" "$SCRIPT" sign prod <(payload '.active = "x"')

echo "Write"
git init -q --bare origin.git
git clone -q origin.git seed 2>/dev/null
git -C seed checkout -q -b dr-state
cp good.env seed/prod.json && git -C seed add prod.json
git -C seed -c user.name=t -c user.email=t@example.com commit -q -m seed && git -C seed push -q origin dr-state
git clone -q -b dr-state origin.git clone
head="$(git -C clone rev-parse HEAD)"
payload '.active = "golddr" | .generation = 2 | .sequence = 2' > two.json && "$SCRIPT" sign prod two.json > two.env
accepts "a write on the current head" "$SCRIPT" write "$PWD/clone" prod two.env "$head"
check "the write reached dr-state" [ "$(git --git-dir origin.git show dr-state:prod.json)" = "$(cat two.env)" ]
moved="$(git --git-dir origin.git rev-parse dr-state)"
payload '.sequence = 3' > three.json && "$SCRIPT" sign prod three.json > three.env
refuses "a write on a stale head" "stale head" "$SCRIPT" write "$PWD/clone" prod three.env "$head"
check "a stale write leaves dr-state unchanged" [ "$(git --git-dir origin.git rev-parse dr-state)" = "$moved" ]
refuses "a write that doesn't raise the sequence" "not above" "$SCRIPT" write "$PWD/clone" prod two.env "$moved"
accepts "the head check accepts a rising sequence" "$SCRIPT" check-head "$PWD/clone" prod
# Someone with push access replays the older signed marker on top
cp good.env seed/prod.json && git -C seed pull -q origin dr-state 2>/dev/null; cp good.env seed/prod.json
git -C seed -c user.name=t -c user.email=t@example.com commit -q -am replay && git -C seed push -q origin dr-state
refuses "the head check rejects a head whose sequence isn't above its parent's" "not above its parent" \
  "$SCRIPT" check-head "$PWD/clone" prod

echo "Guard"
mkdir bin
cat > bin/oc <<'EOF'
#!/usr/bin/env bash
case "${OC_STUB:-}" in fail) echo "error: Unauthorized" >&2; exit 1 ;; none) exit 0 ;; *) cat "$OC_STUB" ;; esac
EOF
chmod +x bin/oc
cluster() { jq -n --argjson standby "$1" --arg path "$2" '{spec: ({backups: {pgbackrest: {global: (if $path == ""
  then {} else {"repo2-path": $path} end)}}} + (if $standby == null then {} else {standby: {enabled: $standby}} end))}'; }
cluster null /sdg-prod-postgres > primary.json
cluster true /sdg-prod-postgres > standby.json
cluster false /sdg-prod-postgres-g2 > gen2.json
# shellcheck disable=SC2329 # called through accepts and refuses
guard() { env PATH="$PWD/bin:$PATH" release=sdg-prod DR_GENERATION=1 "$@" "$SCRIPT" guard; }
refuses "a live primary with the standby role" "is a primary" guard OC_STUB=primary.json ROLE=standby
refuses "a live standby with the primary role" "is a standby" guard OC_STUB=standby.json ROLE=primary
accepts "a live standby with the primary role during promote" guard OC_STUB=standby.json ROLE=primary DR_RUN=promote
accepts "an absent standby field counts as primary" guard OC_STUB=primary.json ROLE=primary
accepts "a live standby with the standby role" guard OC_STUB=standby.json ROLE=standby
refuses "a repo2-path other than the marker's generation" "generation 1" guard OC_STUB=gen2.json ROLE=primary
accepts "the marker's generation 2 path" guard OC_STUB=gen2.json ROLE=primary DR_GENERATION=2
refuses "repo2 still configured while the marker says detached" "detached" \
  guard OC_STUB=gen2.json ROLE=primary DR_GENERATION=2 DR_REPO2=detached
refuses "an unreadable PostgresCluster" "can't read" guard OC_STUB=fail ROLE=primary
accepts "no PostgresCluster yet" guard OC_STUB=none ROLE=standby

echo "Plan"
# state_repo <name> [<target>:<envelope>...]: a bare origin <name>.git with a main branch and, given markers, a dr-state
# branch committing each in turn; then a shallow single-branch clone of main, as actions/checkout makes
state_repo() {
  local name="$1" spec
  shift
  git init -q --bare "$name.git" && git clone -q "$name.git" "$name.seed" 2>/dev/null
  git -C "$name.seed" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m main
  git -C "$name.seed" push -q origin HEAD:refs/heads/main
  if [ $# -gt 0 ]; then
    git -C "$name.seed" checkout -q --orphan dr-state
    for spec in "$@"; do
      cp "${spec#*:}" "$name.seed/${spec%%:*}.json" && git -C "$name.seed" add .
      git -C "$name.seed" -c user.name=t -c user.email=t@example.com commit -q -m "$spec"
    done
    git -C "$name.seed" push -q origin dr-state
  fi
  git clone -q --depth 1 --single-branch -b main "file://$PWD/$name.git" "$name.clone" 2>/dev/null
}
# shellcheck disable=SC2329 # called through accepts and refuses
plan() { env GITHUB_ENVIRONMENTS="$1" "$SCRIPT" plan "$PWD/$2.clone" prod; }
# shellcheck disable=SC2329 # called through check
has() { grep -qx -- "$1" out; }
payload '.run = {kind: "promote", step: "replayed"} | .sequence = 2' > run.json && "$SCRIPT" sign prod run.json > run.env
"$SCRIPT" initial test > test.json && "$SCRIPT" sign test test.json > test.env
state_repo none
state_repo test-only test:test.env
state_repo gold prod:good.env
state_repo golddr prod:good.env prod:two.env
state_repo running prod:good.env prod:run.env
state_repo replayed prod:good.env prod:two.env prod:good.env
accepts "no dr-state branch: Gold first" plan "test prod" none
check "  ... at generation 1" has generation=1
check "  ... in the target's own environment" has active_environment=prod
check "  ... with no standby leg" has standby=skip
accepts "no marker for the target: Gold first" plan "test prod prod-dr" test-only
check "  ... with no standby leg, even with GoldDR configured" has standby=skip
accepts "a marker naming Gold, GoldDR configured" plan "prod prod-dr" gold
check "  ... deploys Gold first" has active_site=gold
check "  ... then GoldDR" has standby_environment=prod-dr
check "  ... as a leg" has standby=deploy
accepts "a marker naming GoldDR" plan "prod prod-dr" golddr
check "  ... deploys GoldDR first" has active_site=golddr
check "  ... in its own environment" has active_environment=prod-dr
check "  ... then Gold" has standby_site=gold
check "  ... in prod" has standby_environment=prod
check "  ... at the marker's generation" has generation=2
accepts "a marker naming Gold, GoldDR not configured" plan "prod" gold
check "  ... skips the standby leg" has standby=skip
check "  ... saying why" has "reason=the standby's environment prod-dr isn't configured"
refuses "a marker naming an unconfigured GoldDR active" "prod-dr isn't configured" plan "prod" golddr
refuses "a promote in progress stops the deploy" "promote is in progress (step replayed)" plan "prod prod-dr" running
refuses "a replayed head stops the deploy" "not above its parent" plan "prod prod-dr" replayed
# shellcheck disable=SC2329 # called through refuses
unreachable() { env GITHUB_ENVIRONMENTS=prod "$SCRIPT" plan "$PWD/gold.clone" prod; }
git -C gold.clone remote set-url origin "file://$PWD/missing.git"
refuses "an unreadable origin stops the deploy" "can't read origin" unreachable

exit "$FAILED"
