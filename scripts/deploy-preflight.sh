#!/usr/bin/env bash
# Secrets a deploy needs that no chart renders, checked before Helm touches anything (reusable-deploy.yml): people create
# them from Vault (docs/runbooks/database-backup-restore.md), and PGO or the DR tunnel can't start without them.
#   - TEST and PROD (ENVIRONMENT set): <release>-postgres-pgbackrest, key s3.conf (SDG-758)
#   - POSTGRES_CUSTOM_TLS=true: <release>-postgres-tls and <release>-postgres-replication-tls, keys ca.crt, tls.crt and
#     tls.key (the target's CA, SDG-801 KTD4)
#   - DR_ENABLED=true: <release>-pg-tunnel-tls, keys ca.crt, server.crt, server.key, client.crt and client.key (SDG-801
#     KTD3)
# Every missing Secret or key is reported, then the script fails.
#
# Environment: release (as `scripts/deploy-values.sh outputs` names it), ENVIRONMENT, POSTGRES_CUSTOM_TLS, DR_ENABLED.
# Needs `oc`, logged in to the namespace.
#
# Usage: scripts/deploy-preflight.sh
set -euo pipefail

: "${release:?release is required}"
missing=0

# require_keys <secret> <key>...: report each key the Secret lacks (or every key, when the Secret is missing)
require_keys() {
  local secret="$1" key value
  shift
  for key in "$@"; do
    value="$(oc get secret "$secret" -o jsonpath="{.data.${key//./\\.}}" 2>/dev/null || true)"
    if [ -z "$value" ]; then
      echo "::error::Secret ${secret} (key ${key}) is missing: see docs/runbooks/database-backup-restore.md"
      missing=1
    fi
  done
}

[ -z "${ENVIRONMENT:-}" ] || require_keys "${release}-postgres-pgbackrest" s3.conf
if [ "${POSTGRES_CUSTOM_TLS:-}" = true ]; then
  require_keys "${release}-postgres-tls" ca.crt tls.crt tls.key
  require_keys "${release}-postgres-replication-tls" ca.crt tls.crt tls.key
fi
if [ "${DR_ENABLED:-}" = true ]; then
  require_keys "${release}-pg-tunnel-tls" ca.crt server.crt server.key client.crt client.key
fi

exit "$missing"
