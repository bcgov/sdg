#!/usr/bin/env bash
# Tests scripts/label-pr-types.sh's title-to-labels mapping (--labels-for), with no GitHub access.
#
# Usage: scripts/label-pr-types.test.sh
set -uo pipefail

SCRIPT="$(dirname "$0")/label-pr-types.sh"
FAILED=0

# expect <title> <labels, comma-separated, or empty>
expect() {
  local got
  got="$("$SCRIPT" --labels-for "$1" | paste -sd, -)"
  if [ "$got" = "$2" ]; then echo "PASS: '$1' -> '${2}'"
  else echo "FAIL: '$1': want '${2}', got '${got}'"; FAILED=1; fi
}

expect 'feat: SDG-785: add maintenance mode at the edge' feat
expect 'fix: SDG-758: size PROD to fit its quota' fix
expect 'docs: SDG-776: document data in transit' docs
expect 'refactor: SDG-774: one loader' refactor
expect 'ci: label PRs by type' ci
expect 'feat(console)!: drop the v1 API' feat,breaking
expect 'feat!: drop the v1 API' feat,breaking
expect 'chore(deps): update pnpm to v12.27.0' chore,dependencies
expect 'fix(deps): update dependency foo to v1.2.3 [security]' fix,dependencies
expect 'build(docker): pin the base image' build
expect 'Update README' ''
expect 'feature: not a conventional type' ''
expect 'feat:missing space' ''
expect 'Feat: capitalised type' ''

exit "$FAILED"
