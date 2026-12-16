#!/usr/bin/env bash
# The GoldDR active-site marker (SDG-801, KTD1, KTD2, KTD6): one signed JSON file per target, <target>.json on the
# protected dr-state branch. Used by the promote and failback runs (which sign and write it), by the deploy's guard,
# and in the dr-agent image by the gate and the agent (which read it).
#
#   verify <target> <file> [--min-sequence N]  check the envelope against DR_STATE_PUBLIC_KEYS and the payload
#                                              strictly, and print the payload; exit 1 with "refused: <reason>"
#   resolve <target> <file>                    verify, then print active=, standby=, generation=, repo2=, sequence=
#                                              and run= lines
#   initial <target>                           print the first payload (Gold active, generation 1, sequence 1)
#   sign <target> <payload file>               check the payload and print its envelope, signed with
#                                              DR_STATE_SIGNING_KEY (a P-256 private key, PEM)
#   write <clone> <target> <envelope> <head>   commit <target>.json in <clone> (a checkout of dr-state) on top of
#                                              <head> and push without force: a moved branch head refuses it
#   check-head <clone> <target>                verify origin/dr-state's marker, and that its sequence is above its
#                                              parent commit's
#   plan <clone> <target>                      the order a release or merge deploys the sites in (below)
#   guard                                      the pre-Helm guard (below)
#
# Envelope: {"keyId", "payload", "sig"}, as shared-ui's manifest: payload is the base64url of the payload's exact bytes,
# sig the base64url of an ECDSA P-256/SHA-256 signature (DER) over "sdg-dr-state-v1\n" followed by those bytes, keyId
# the first 16 hex digits of the SHA-256 of the signing key's public key (DER). DR_STATE_PUBLIC_KEYS holds one or more
# PEM public keys, so a rotation can trust two.
#
# Payload: {"schema": "sdg-dr-state/v1", "target": "test"|"prod", "active": "gold"|"golddr", "generation": N >= 1,
# "repo2": "attached"|"detached", "sequence": N >= 1, "run": null | {"kind": "promote"|"failback", "step": "..."}},
# no other keys. Free text (an override reason) never goes in it.
set -euo pipefail

DOMAIN=$'sdg-dr-state-v1\n'
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SCHEMA=sdg-dr-state/v1

die() { echo "$*" >&2; exit 1; }
refuse() { echo "refused: $*" >&2; exit 1; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
unb64url() {
  local text
  text="$(tr -- '-_' '+/')"
  case $((${#text} % 4)) in 2) text+='==' ;; 3) text+='=' ;; 1) return 1 ;; esac
  printf '%s' "$text" | openssl base64 -d -A
}
key_id() { openssl pkey -pubin -outform DER 2>/dev/null | openssl dgst -sha256 -r | cut -c1-16; }
is_p256() { openssl pkey -pubin -noout -text 2>/dev/null | grep -q 'prime256v1\|P-256'; }
target_ok() { [[ "$1" =~ ^(test|prod)$ ]] || die "target must be test or prod, got '$1'"; }

# check_payload <target> <payload file>: the payload's shape, strictly
check_payload() {
  jq -e --arg target "$1" --arg schema "$SCHEMA" '
    def count: type == "number" and . == floor and . >= 1;
    type == "object"
    and (keys == ["active", "generation", "repo2", "run", "schema", "sequence", "target"])
    and .schema == $schema and .target == $target
    and (.active == "gold" or .active == "golddr")
    and (.generation | count) and (.sequence | count)
    and (.repo2 == "attached" or .repo2 == "detached")
    and (.run == null or (.run | type == "object" and keys == ["kind", "step"]
      and (.kind == "promote" or .kind == "failback") and (.step | type == "string" and length > 0)))
  ' "$2" >/dev/null 2>&1
}

verify() {
  local target="$1" file="$2" min=0 tmp key_dir id key payload_b64 sig_b64 found=''
  shift 2
  [ "${1:-}" != --min-sequence ] || { [[ "${2:-}" =~ ^[0-9]+$ ]] || die "--min-sequence needs a number"; min="$2"; }
  target_ok "$target"
  [ -n "${DR_STATE_PUBLIC_KEYS:-}" ] || refuse "no trusted keys (DR_STATE_PUBLIC_KEYS)"
  tmp="$(mktemp -d "$WORK/d.XXXXXX")"
  jq -e 'type == "object" and (keys == ["keyId", "payload", "sig"]) and ([.[] | type] | all(. == "string"))' \
    "$file" >/dev/null 2>&1 || refuse "not an envelope"
  id="$(jq -r .keyId "$file")" payload_b64="$(jq -r .payload "$file")" sig_b64="$(jq -r .sig "$file")"
  # One file per trusted PEM key; the envelope's keyId selects one
  key_dir="$tmp/keys" && mkdir "$key_dir"
  awk -v dir="$key_dir" '/-----BEGIN PUBLIC KEY-----/{n++} n{print > (dir "/" n ".pem")}' <<< "$DR_STATE_PUBLIC_KEYS"
  for key in "$key_dir"/*.pem; do
    if [ -e "$key" ] && is_p256 < "$key" && [ "$(key_id < "$key")" = "$id" ]; then found="$key"; fi
  done
  [ -n "$found" ] || refuse "signed by an untrusted key"
  printf '%s' "$payload_b64" | unb64url > "$tmp/payload" 2>/dev/null || refuse "payload is not base64url"
  printf '%s' "$sig_b64" | unb64url > "$tmp/sig" 2>/dev/null || refuse "signature is not base64url"
  { printf '%s' "$DOMAIN"; cat "$tmp/payload"; } > "$tmp/signed"
  openssl dgst -sha256 -verify "$found" -signature "$tmp/sig" "$tmp/signed" >/dev/null 2>&1 || refuse "bad signature"
  jq -e . "$tmp/payload" >/dev/null 2>&1 || refuse "payload is not JSON"
  [ "$(jq -r '.target? // empty' "$tmp/payload" 2>/dev/null)" = "$target" ] || refuse "not a ${target} marker"
  check_payload "$target" "$tmp/payload" || refuse "payload does not match ${SCHEMA}"
  [ "$(jq .sequence "$tmp/payload")" -ge "$min" ] || refuse "sequence below ${min}, the highest accepted (a replay)"
  cat "$tmp/payload"
}

resolve() {
  local payload
  payload="$(verify "$@")"
  jq -r '"active=\(.active)", "standby=\(if .active == "gold" then "golddr" else "gold" end)",
    "generation=\(.generation)", "repo2=\(.repo2)", "sequence=\(.sequence)",
    "run=\(if .run == null then "" else "\(.run.kind):\(.run.step)" end)"' <<< "$payload"
}

initial() {
  target_ok "$1"
  jq -cnS --arg target "$1" --arg schema "$SCHEMA" \
    '{schema: $schema, target: $target, active: "gold", generation: 1, repo2: "attached", sequence: 1, run: null}'
}

sign() {
  local target="$1" file="$2" tmp
  target_ok "$target"
  check_payload "$target" "$file" || die "payload does not match ${SCHEMA}"
  [ -n "${DR_STATE_SIGNING_KEY:-}" ] || die "DR_STATE_SIGNING_KEY is not set"
  tmp="$(mktemp -d "$WORK/d.XXXXXX")"
  (umask 077 && printf '%s\n' "$DR_STATE_SIGNING_KEY" > "$tmp/key.pem")
  openssl pkey -in "$tmp/key.pem" -pubout -out "$tmp/pub.pem" 2>/dev/null || die "DR_STATE_SIGNING_KEY is not a private key"
  is_p256 < "$tmp/pub.pem" || die "DR_STATE_SIGNING_KEY is not a P-256 key"
  # The exact bytes signed are the ones published: compact, sorted keys, no trailing newline
  jq -cS . "$file" | tr -d '\n' > "$tmp/payload"
  { printf '%s' "$DOMAIN"; cat "$tmp/payload"; } > "$tmp/signed"
  openssl dgst -sha256 -sign "$tmp/key.pem" -out "$tmp/sig" "$tmp/signed"
  jq -cn --arg keyId "$(key_id < "$tmp/pub.pem")" --arg payload "$(b64url < "$tmp/payload")" \
    --arg sig "$(b64url < "$tmp/sig")" '{keyId: $keyId, payload: $payload, sig: $sig}'
}

# fetch_state <clone>: origin's dr-state into origin/dr-state, also in a shallow single-branch checkout
fetch_state() { git -C "$1" fetch -q origin +refs/heads/dr-state:refs/remotes/origin/dr-state || die "can't fetch dr-state"; }

# sequence_at <clone> <rev> <target>: the verified sequence of <target>.json at <rev>, 0 when the file isn't there
sequence_at() {
  local file
  file="$(mktemp "$WORK/f.XXXXXX")"
  if ! git -C "$1" show "$2:$3.json" > "$file" 2>/dev/null; then echo 0; return; fi
  verify "$3" "$file" | jq .sequence
}

write() {
  local clone="$1" target="$2" envelope="$3" head="$4" current next
  target_ok "$target"
  next="$(verify "$target" "$envelope" | jq .sequence)" || die "the new marker doesn't verify"
  fetch_state "$clone"
  [ "$(git -C "$clone" rev-parse origin/dr-state)" = "$head" ] || die "stale head: dr-state is no longer ${head}"
  current="$(sequence_at "$clone" "$head" "$target")" || die "the current ${target} marker doesn't verify"
  [ "$next" -gt "$current" ] || die "sequence ${next} is not above the current ${current}"
  git -C "$clone" checkout -q --detach "$head"
  cp "$envelope" "$clone/$target.json"
  git -C "$clone" add "$target.json"
  git -C "$clone" -c user.name=sdg-dr-state -c user.email=sdg-dr-state@users.noreply.github.com \
    commit -q -m "dr-state: ${target} sequence ${next}"
  # Not forced: if anything moved dr-state since <head>, this is not a fast-forward and the remote refuses it
  git -C "$clone" push -q origin HEAD:refs/heads/dr-state 2>/dev/null || die "stale head: dr-state moved during the write"
}

check_head() {
  local clone="$1" target="$2" file head parent
  target_ok "$target"
  fetch_state "$clone"
  head="$(git -C "$clone" rev-parse origin/dr-state)"
  file="$(mktemp "$WORK/f.XXXXXX")"
  git -C "$clone" show "$head:$target.json" > "$file" 2>/dev/null || refuse "no ${target} marker"
  verify "$target" "$file"
  if parent="$(git -C "$clone" rev-parse -q --verify "$head^" 2>/dev/null)" \
    && [ "$(sequence_at "$clone" "$head" "$target")" -le "$(sequence_at "$clone" "$parent" "$target")" ]; then
    refuse "the head's ${target} sequence is not above its parent's"
  fi
}

# plan <clone> <target> (KTD8): which site a release or merge deploys first, from origin's dr-state head, as
# active_site=, active_environment=, standby_site=, standby_environment=, standby=deploy|skip, generation=, repo2=,
# sequence= and reason= lines. GITHUB_ENVIRONMENTS lists the repository's GitHub environments (space-separated); Gold's
# is the target's own, GoldDR's <target>-dr. Without the branch or the target's marker (DR not set up), Gold is active at
# generation 1 with no standby leg. A marker must pass check-head; a promote or failback in progress stops the deploy;
# an unconfigured standby environment skips its leg, and an unconfigured active one stops.
plan() {
  local clone="$1" target="$2" rc=0 payload active standby envs=" ${GITHUB_ENVIRONMENTS:-} " leg=deploy reason=''
  target_ok "$target"
  git -C "$clone" ls-remote --exit-code origin refs/heads/dr-state >/dev/null 2>&1 || rc=$?
  [ "$rc" = 0 ] || [ "$rc" = 2 ] || die "plan: can't read origin's branches"
  if [ "$rc" = 0 ]; then fetch_state "$clone"; fi
  if [ "$rc" = 2 ] || ! git -C "$clone" cat-file -e "origin/dr-state:${target}.json" 2>/dev/null; then
    payload="$(initial "$target")" leg=skip reason="no ${target} marker: DR isn't set up"
  else
    payload="$(check_head "$clone" "$target")" || exit 1
    [ "$(jq -r .run <<< "$payload")" = null ] \
      || die "plan: a $(jq -r .run.kind <<< "$payload") is in progress (step $(jq -r .run.step <<< "$payload")); deploy after it ends"
  fi
  active="$(jq -r .active <<< "$payload")"
  standby="$([ "$active" = gold ] && echo golddr || echo gold)"
  site_env() { if [ "$1" = gold ]; then echo "$target"; else echo "${target}-dr"; fi; }
  [[ "$envs" == *" $(site_env "$active") "* ]] \
    || die "plan: the marker names ${active} active and its environment $(site_env "$active") isn't configured"
  if [ "$leg" = deploy ] && [[ "$envs" != *" $(site_env "$standby") "* ]]; then
    leg=skip reason="the standby's environment $(site_env "$standby") isn't configured"
  fi
  echo "active_site=${active}"
  echo "active_environment=$(site_env "$active")"
  echo "standby_site=${standby}"
  echo "standby_environment=$(site_env "$standby")"
  echo "standby=${leg}"
  jq -r '"generation=\(.generation)", "repo2=\(.repo2)", "sequence=\(.sequence)"' <<< "$payload"
  echo "reason=${reason}"
}

# guard (KTD2): before Helm, the live PostgresCluster must match the deploy's role and the marker's repo2 generation.
# Environment: release, ROLE (primary|standby), DR_GENERATION, DR_REPO2 (attached|detached), DR_RUN (promote|failback
# while one of those runs deploys; empty otherwise), PGBACKREST_S3_PATH (as deploy-values.sh). No PostgresCluster
# passes (a first install); an unreadable one stops.
guard() {
  local live name standby path expected
  : "${release:?release is required}" "${ROLE:?ROLE is required}" "${DR_GENERATION:?DR_GENERATION is required}"
  name="${release}-postgres"
  live="$(oc get postgrescluster "$name" --ignore-not-found -o json)" || die "guard: can't read PostgresCluster ${name}"
  [ -n "$live" ] || { echo "guard: no PostgresCluster ${name} yet"; return 0; }
  standby="$(jq -r 'if .spec.standby.enabled == true then "standby" else "primary" end' <<< "$live")" \
    || die "guard: can't parse PostgresCluster ${name}"
  if [ "$ROLE" = standby ] && [ "$standby" = primary ]; then
    die "guard: ${name} is a primary and this deploy's role is standby; only promote and failback change roles"
  fi
  if [ "$ROLE" = primary ] && [ "$standby" = standby ] && [ -z "${DR_RUN:-}" ]; then
    die "guard: ${name} is a standby and this deploy's role is primary; only promote and failback change roles"
  fi
  path="$(jq -r '.spec.backups.pgbackrest.global["repo2-path"] // empty' <<< "$live")"
  if [ "${DR_REPO2:-attached}" = detached ]; then
    [ -z "$path" ] || die "guard: the marker says repo2 is detached and ${name} still has ${path}"
  elif [ -n "$path" ]; then
    expected="${PGBACKREST_S3_PATH:-/${name}}"
    [ "$DR_GENERATION" -eq 1 ] || expected+="-g${DR_GENERATION}"
    [ "$path" = "$expected" ] || die "guard: ${name}'s repo2-path is ${path}; the marker's generation ${DR_GENERATION} is ${expected}"
  fi
  echo "guard: ${name} is a ${standby} on ${path:-no repo2}, as expected"
}

case "${1:-}" in
  verify) [ $# -ge 3 ] || die "Usage: $0 verify <target> <file> [--min-sequence N]"; shift; verify "$@" ;;
  resolve) [ $# -ge 3 ] || die "Usage: $0 resolve <target> <file> [--min-sequence N]"; shift; resolve "$@" ;;
  initial) [ $# -eq 2 ] || die "Usage: $0 initial <target>"; initial "$2" ;;
  sign) [ $# -eq 3 ] || die "Usage: $0 sign <target> <payload file>"; sign "$2" "$3" ;;
  write) [ $# -eq 5 ] || die "Usage: $0 write <clone> <target> <envelope> <expected head>"; write "$2" "$3" "$4" "$5" ;;
  check-head) [ $# -eq 3 ] || die "Usage: $0 check-head <clone> <target>"; check_head "$2" "$3" ;;
  plan) [ $# -eq 3 ] || die "Usage: $0 plan <clone> <target>"; plan "$2" "$3" ;;
  guard) guard ;;
  *) die "Usage: $0 verify|resolve|initial|sign|write|check-head|plan|guard ..." ;;
esac
