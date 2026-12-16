# shellcheck shell=bash
# Sourced by setup-github.sh with --dr, not run on its own: the GoldDR warm standby's rulesets (SDG-801, KTD1, KTD9).
# Uses that script's REPO, APPLY and status function.
#   dr-state      the marker branch: no creation, update, deletion or force-push, except by repository admins and deploy
#                 keys (the -failover environments' marker deploy key). A ruleset can't name one deploy key, so the
#                 per-target signature, not this, keeps TEST's key from writing PROD's marker.
#   release-tags  v* tags: only the prod reviewers team may create, move or delete one, since a v* tag reaches prod-dr,
#                 which has no reviewers of its own (Q6, decided 2026-12-16: the prod reviewers are one GitHub team, which
#                 is prod's required reviewer). The bypass list is prod's reviewing teams. Users can't bypass a ruleset,
#                 so a user still named as a prod reviewer is reported, to be replaced by the team.

# Only the fields managed here, in a comparable order
DR_NORMALIZE='{target, enforcement, include: .conditions.ref_name.include,
  bypass: ([.bypass_actors[]? | {actor_id, actor_type, bypass_mode}] | sort_by(.actor_type, .actor_id)),
  rules: ([.rules[]? | .type] | sort)}'

# put_ruleset <ruleset JSON>: create it, or replace the one with its name and target when it differs
put_ruleset() {
  local desired="$1" name target id current
  name="$(jq -r .name <<< "$desired")" target="$(jq -r .target <<< "$desired")"
  id="$(gh api "repos/${REPO}/rulesets" --jq ".[] | select(.name == \"${name}\" and .target == \"${target}\") | .id" | head -n1)"
  if [ -z "$id" ]; then
    status "ruleset ${name}" change "create"
    [ "$APPLY" = false ] || gh api -X POST "repos/${REPO}/rulesets" --input - <<< "$desired" >/dev/null
    return
  fi
  current="$(gh api "repos/${REPO}/rulesets/${id}")"
  if [ "$(jq -c "$DR_NORMALIZE" <<< "$current")" = "$(jq -c "$DR_NORMALIZE" <<< "$desired")" ]; then
    status "ruleset ${name}" ok
  else
    status "ruleset ${name}" change "replace its conditions, bypass list and rules"
    [ "$APPLY" = false ] || gh api -X PUT "repos/${REPO}/rulesets/${id}" --input - <<< "$desired" >/dev/null
  fi
}

# locked <name> <target> <ref pattern> <bypass actors JSON>: a ruleset blocking creation, update, deletion and force-push
locked() {
  jq -nc --arg name "$1" --arg target "$2" --arg ref "$3" --argjson bypass "$4" '{name: $name, target: $target,
    enforcement: "active", conditions: {ref_name: {include: [$ref], exclude: []}}, bypass_actors: $bypass,
    rules: [{type: "creation"}, {type: "update"}, {type: "deletion"}, {type: "non_fast_forward"}]}'
}

dr_state_ruleset() {
  put_ruleset "$(locked dr-state branch refs/heads/dr-state '[{"actor_id": 5, "actor_type": "RepositoryRole",
    "bypass_mode": "always"}, {"actor_id": null, "actor_type": "DeployKey", "bypass_mode": "always"}]')"
}

release_tags_ruleset() {
  local prod teams users
  if ! prod="$(gh api "repos/${REPO}/environments/prod" 2>/dev/null)"; then
    fix "ruleset release-tags: the prod environment doesn't exist yet; run scripts/setup-environments.sh first"
    return
  fi
  teams="$(jq -c '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]
    | select(.type == "Team") | {actor_id: .reviewer.id, actor_type: "Team", bypass_mode: "always"}]' <<< "$prod")"
  users="$(jq -r '[.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[]
    | select(.type == "User") | .reviewer.login] | join(", ")' <<< "$prod")"
  [ -z "$users" ] || fix "ruleset release-tags: prod reviewer(s) ${users} are users, which can't bypass a ruleset; add them to the prod reviewers team and make it prod's only reviewer: scripts/setup-environments.sh --reviewers <org>/<team>"
  if [ "$teams" = '[]' ]; then
    fix "ruleset release-tags: prod has no reviewing team, so no one could release; create the prod reviewers team, then scripts/setup-environments.sh --reviewers <org>/<team> --apply"
    return
  fi
  put_ruleset "$(locked release-tags tag 'refs/tags/v*' "$teams")"
}
