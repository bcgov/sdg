#!/usr/bin/env bash
# Labels pull requests by their conventional-commit type, so GitHub's generated release notes
# (`gh release create --generate-notes`) group them by `.github/release.yml` (docs/runbooks/releases.md).
#
#   feat(scope)!: ...   ->  feat, breaking
#   chore(deps): ...    ->  chore, dependencies
#
# PR Validate runs it for each PR after checking the title, from main's copy of this script. A person runs it with --all
# once to label PRs merged before it existed. Labels it manages that no longer match the title are removed; any other
# label is left alone.
#
# Without --apply it prints what it would change and exits non-zero if anything differs; --apply makes the changes
# (creating any missing label first). Safe to re-run.
#
# Usage: scripts/label-pr-types.sh (--pr <number> | --all) [--repo OWNER/NAME] [--apply]
#        scripts/label-pr-types.sh --labels-for '<title>'     prints the labels for a title, no GitHub access
set -euo pipefail

# name|color|description: one per conventional-commit type (amannn/action-semantic-pull-request's defaults), plus two
LABELS=(
  'feat|1d76db|A new feature'
  'fix|d73a4a|A bug fix'
  'docs|0075ca|Documentation only'
  'style|c5def5|Formatting, no code change'
  'refactor|bfdadc|A code change that neither fixes a bug nor adds a feature'
  'perf|fbca04|A performance improvement'
  'test|c2e0c6|Tests only'
  'build|5319e7|The build system or external dependencies'
  'ci|ededed|CI configuration and scripts'
  'chore|ededed|Other changes that do not touch src or tests'
  'revert|e99695|Reverts an earlier change'
  'breaking|b60205|A breaking change (! in the PR title)'
  'dependencies|0366d6|Dependency updates (scope deps)'
)

managed_names() { local l; for l in "${LABELS[@]}"; do echo "${l%%|*}"; done; }

# labels_for <title>: the managed labels a title earns, one per line; none if it isn't a conventional title
labels_for() {
  local re='^([a-z]+)(\(([^)]*)\))?(!)?: ' type scope
  [[ "$1" =~ $re ]] || return 0
  type="${BASH_REMATCH[1]}" scope="${BASH_REMATCH[3]}"
  managed_names | grep -qxF -- "$type" || return 0
  echo "$type"
  [ -z "${BASH_REMATCH[4]}" ] || echo breaking
  [ "$scope" != deps ] || echo dependencies
}

mode='' pr='' repo='' apply=false
while [ $# -gt 0 ]; do
  case "$1" in
    --labels-for) labels_for "${2:?--labels-for needs a title}"; exit 0 ;;
    --pr) mode=pr pr="${2:?--pr needs a number}"; shift 2 ;;
    --all) mode=all; shift ;;
    --repo) repo="${2:?--repo needs OWNER/NAME}"; shift 2 ;;
    --apply) apply=true; shift ;;
    *) echo "label-pr-types: unknown argument $1 (see the usage at the top of the script)" >&2; exit 2 ;;
  esac
done
[ -n "$mode" ] || { echo "label-pr-types: give --pr <number> or --all" >&2; exit 2; }
[[ "$mode" != pr || "$pr" =~ ^[0-9]+$ ]] || { echo "label-pr-types: --pr takes a number, not '$pr'" >&2; exit 2; }
repo="${repo:-${GITHUB_REPOSITORY:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}}"

changes=0
existing="$(gh label list -R "$repo" -L 500 --json name --jq '.[].name')"
for l in "${LABELS[@]}"; do
  IFS='|' read -r name color description <<< "$l"
  grep -qxF -- "$name" <<< "$existing" && continue
  changes=$((changes + 1))
  if $apply; then
    gh label create "$name" -R "$repo" --color "$color" --description "$description" > /dev/null
    echo "label ${name}: created"
  else
    echo "label ${name}: missing (--apply creates it)"
  fi
done

# number<TAB>title<TAB>comma-separated labels
if [ "$mode" = pr ]; then
  prs="$(gh pr view "$pr" -R "$repo" --json number,title,labels --jq '"\(.number)\t\(.title)\t\(.labels | map(.name) | join(","))"')"
else
  prs="$(gh pr list -R "$repo" --state merged -L 1000 --json number,title,labels \
    --jq '.[] | "\(.number)\t\(.title)\t\(.labels | map(.name) | join(","))"')"
fi

managed="$(managed_names)"
while IFS=$'\t' read -r number title current; do
  [ -n "$number" ] || continue
  want="$(labels_for "$title")"
  have="$(tr ',' '\n' <<< "$current" | grep -xF -f <(echo "$managed") || true)"
  add="$(comm -13 <(sort <<< "$have") <(sort <<< "$want") | paste -sd, -)"
  remove="$(comm -23 <(sort <<< "$have") <(sort <<< "$want") | paste -sd, -)"
  [ -n "$add$remove" ] || continue
  changes=$((changes + 1))
  summary="#${number}: ${add:+add ${add}}${add:+${remove:+, }}${remove:+remove ${remove}}"
  if $apply; then
    gh pr edit "$number" -R "$repo" ${add:+--add-label "$add"} ${remove:+--remove-label "$remove"} > /dev/null
    echo "${summary} (${title})"
  else
    echo "${summary} (${title}) (--apply changes it)"
  fi
done <<< "$prs"

if [ "$changes" -eq 0 ]; then echo "All set: nothing to change."
elif $apply; then echo "Done: ${changes} changed."
else echo "${changes} to change; run with --apply."; exit 1; fi
