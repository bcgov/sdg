#!/usr/bin/env bash
# Restore run-through (docs/runbooks/database-backup-restore.md, Restoring, A): proves an environment's off-cluster
# backup (repo2, S3) restores on its own, to a point in time after the latest backup, into a throwaway cluster.
#
#   scripts/restore-check.sh             preview: read-only checks of the source, the backups and the scratch namespace
#   scripts/restore-check.sh --apply     the run-through (a person runs this, not an agent)
#
# --apply creates a named restore point on the source (WAL only, no table changes), copies repo2's keys from the
# pgBackRest Secret into the scratch namespace, restores repo2 to that restore point in a PostgresCluster there, and compares a fingerprint
# (row count and md5 of every row) of each core table with the source's at the restore point. It always deletes the
# scratch cluster and the copied Secret on exit (KEEP=1 keeps them to debug; delete them by hand after). Everything is
# written to an evidence log (EVIDENCE, default restore-check-<env>-<UTC time>.log here), which holds no secrets.
#
# With GoldDR set up (SDG-801), the environment's signed marker on the dr-state branch names the active site and repo2's
# generation: the source is the active site (log in to that cluster), repo2 is read at <path>-g<N> for generation N > 1,
# and a detached repo2 stops the check. Without a marker, Gold at generation 1, as before.
#
# Env: PLATE (d62e77), ENVIRONMENT (test), SCRATCH_NS (<plate>-dev), DB (portal), PGBACKREST_S3_ENDPOINT,
# PGBACKREST_S3_BUCKET, PGBACKREST_S3_PATH, PGBACKREST_S3_REGION (default from the GitHub environment's variables),
# DR_STATE_PUBLIC_KEYS (default the DR_STATE_PUBLIC_KEYS_<ENV> repository variable).
set -euo pipefail

apply=false
[ "${1:-}" = --apply ] && apply=true

plate="${PLATE:-d62e77}"
env_name="${ENVIRONMENT:-test}"
src_ns="${plate}-${env_name}"
dst_ns="${SCRATCH_NS:-${plate}-dev}"
release="sdg-${env_name}"
db="${DB:-portal}"
name=restore-check
# Not <name>-pgbackrest: PGO owns that name for its TLS Secret and writes its certificates into it.
secret="${name}-s3"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
evidence="${EVIDENCE:-$PWD/restore-check-${env_name}-${stamp}.log}"
tables=(principals identities service_clients service_client_events feature_flags feature_flag_overrides feature_flag_events)

log() { printf '\n[%s] %s\n' "$(date -u '+%F %T UTC')" "$*"; }
die() { printf 'restore-check: %s\n' "$*" >&2; exit 1; }

gh_var() { gh variable get "$1" --env "$env_name" 2>/dev/null || true; }
endpoint="${PGBACKREST_S3_ENDPOINT:-$(gh_var PGBACKREST_S3_ENDPOINT)}"
bucket="${PGBACKREST_S3_BUCKET:-$(gh_var PGBACKREST_S3_BUCKET)}"
s3_path="${PGBACKREST_S3_PATH:-$(gh_var PGBACKREST_S3_PATH)}"
s3_path="${s3_path:-/${release}-postgres}"
region="${PGBACKREST_S3_REGION:-$(gh_var PGBACKREST_S3_REGION)}"
region="${region:-us-east-1}"
[ -n "$endpoint" ] && [ -n "$bucket" ] || die "no PGBACKREST_S3_ENDPOINT/BUCKET for ${env_name}: repo2 isn't configured"

# The marker: generation N > 1 reads repo2 at <path>-g<N>, as scripts/deploy-values.sh writes it
generation=1 active=gold
marker="$(mktemp)"
if gh api -H 'Accept: application/vnd.github.raw' "repos/$(gh repo view --json nameWithOwner -q .nameWithOwner)/contents/${env_name}.json?ref=dr-state" \
  > "$marker" 2>/dev/null && [ -s "$marker" ]; then
  keys="${DR_STATE_PUBLIC_KEYS:-$(gh variable get "DR_STATE_PUBLIC_KEYS_$(tr '[:lower:]' '[:upper:]' <<< "$env_name")" 2>/dev/null || true)}"
  payload="$(DR_STATE_PUBLIC_KEYS="$keys" scripts/dr-state.sh verify "$env_name" "$marker")" \
    || die "the ${env_name} marker on dr-state doesn't verify"
  generation="$(jq -r .generation <<< "$payload")" active="$(jq -r .active <<< "$payload")"
  [ "$(jq -r .repo2 <<< "$payload")" = attached ] \
    || die "the marker records repo2 detached: nothing off-cluster to check until DR Promote's attach-repo2"
fi
rm -f "$marker"
[ "$generation" -eq 1 ] || s3_path+="-g${generation}"
server="$(oc whoami --show-server)"
if [ "$active" = golddr ] && [[ "$server" != *api.golddr.* ]]; then die "the marker names GoldDR active: log in to GoldDR"; fi
if [ "$active" = gold ] && [[ "$server" == *api.golddr.* ]]; then die "the marker names Gold active: log in to Gold"; fi

primary_of() {
  oc get pods -n "$1" -o name \
    -l "postgres-operator.crunchydata.com/cluster=$2,postgres-operator.crunchydata.com/role=master" | head -1
}

psql_in() { # namespace pod sql
  oc exec -n "$1" "$2" -c database -- psql -d "$db" -X -q -v ON_ERROR_STOP=1 -Atc "$3"
}

# One row per core table: name|rows|md5 of every row in a fixed order, in UTC so timestamps print the same everywhere.
fingerprint_sql() {
  local sql="set timezone='UTC';" t
  for t in "${tables[@]}"; do
    sql+=" select '${t}', count(*), coalesce(md5(string_agg(x::text, E'\\n' order by x::text)), '-') from core.${t} x;"
  done
  printf '%s' "$sql"
}

src_primary="$(primary_of "$src_ns" "${release}-postgres")"
[ -n "$src_primary" ] || die "no primary pod for ${release}-postgres in ${src_ns}"

exec > >(tee -a "$evidence") 2>&1
log "Restore run-through: ${release}-postgres (${src_ns}) repo2 -> ${name} (${dst_ns})"
echo "Operator: $(oc whoami)   Cluster: $(oc whoami --show-server)   Commit: $(git rev-parse --short HEAD 2>/dev/null || echo -)"
echo "repo2: s3://${bucket}${s3_path} at ${endpoint} (${region}), generation ${generation} (${active} active), database: ${db}, source primary: ${src_primary}"

log "Source backups (pgbackrest info)"
oc exec -n "$src_ns" "${release}-postgres-repo-host-0" -c pgbackrest -- pgbackrest info --stanza=db

log "Source fingerprint (now)"
psql_in "$src_ns" "$src_primary" "$(fingerprint_sql)"

if oc get postgrescluster "$name" -n "$dst_ns" >/dev/null 2>&1; then die "postgrescluster/${name} already exists in ${dst_ns}"; fi
if oc get secret "${secret}" -n "$dst_ns" >/dev/null 2>&1; then die "secret/${secret} already exists in ${dst_ns}"; fi
oc auth can-i create postgresclusters.postgres-operator.crunchydata.com -n "$dst_ns" >/dev/null \
  || die "can't create a PostgresCluster in ${dst_ns}"

if ! $apply; then
  log "Preview only. Run with --apply to create a restore point and restore into ${dst_ns}. Log: ${evidence}"
  exit 0
fi

cleanup() {
  local status=$?
  if [ "${KEEP:-0}" = 1 ]; then
    log "KEEP=1: left postgrescluster/${name} and secret/${secret} in ${dst_ns}; delete them when done"
  else
    log "Cleanup"
    oc delete postgrescluster "$name" -n "$dst_ns" --ignore-not-found --wait=false || true
    oc delete secret "${secret}" -n "$dst_ns" --ignore-not-found || true
  fi
  log "Evidence log: ${evidence}"
  exit "$status"
}
trap cleanup EXIT

log "Restore point on the source (WAL only)"
restore_point="${name}-${stamp}"
src_print="$(psql_in "$src_ns" "$src_primary" "$(fingerprint_sql)")"
target_wal="$(psql_in "$src_ns" "$src_primary" \
  "select pg_create_restore_point('${restore_point}'); select pg_walfile_name(pg_switch_wal());" | tail -1)"
echo "Restore point: ${restore_point}   WAL segment: ${target_wal}"
echo "Source fingerprint at the restore point:"
echo "$src_print"
[ "$(psql_in "$src_ns" "$src_primary" "$(fingerprint_sql)")" = "$src_print" ] \
  || echo "Note: a core table changed around the restore point; a mismatch below may be that change, not the restore."

log "Waiting for ${target_wal} to be archived (both repos)"
for _ in $(seq 1 60); do
  archived="$(psql_in "$src_ns" "$src_primary" "select coalesce(last_archived_wal, '') from pg_stat_archiver;")"
  [ "${archived:8}" \> "${target_wal:8}" ] || [ "${archived:8}" = "${target_wal:8}" ] && break
  sleep 5
done
echo "Last archived: ${archived}"
[ "${archived:8}" \> "${target_wal:8}" ] || [ "${archived:8}" = "${target_wal:8}" ] || die "${target_wal} not archived after 5 minutes"

log "Copying the pgBackRest Secret into ${dst_ns} as ${secret}"
# Only repo2's settings: a repo1-* option here, with no repo1 in the data source, makes pgBackRest refuse --repo=2.
oc get secret "${release}-postgres-pgbackrest" -n "$src_ns" -o jsonpath='{.data.s3\.conf}' | base64 -d \
  | grep -v '^repo1-' | oc create secret generic "$secret" -n "$dst_ns" --from-file=s3.conf=/dev/stdin

pg_version="$(sed -n 's/^postgresVersion: *//p' charts/postgres/values.yaml)"
postgis_version="$(sed -n "s/^postGISVersion: *//p" charts/postgres/values.yaml)"
start="$(date -u +%s)"
log "RTO timer started. Creating postgrescluster/${name} from repo2, target restore point ${restore_point}"
oc apply -n "$dst_ns" -f - <<YAML
apiVersion: postgres-operator.crunchydata.com/v1beta1
kind: PostgresCluster
metadata:
  name: ${name}
spec:
  postgresVersion: ${pg_version}
  postGISVersion: ${postgis_version}
  dataSource:
    pgbackrest:
      stanza: db
      configuration:
        - secret:
            name: ${secret}
      global:
        repo2-path: ${s3_path}
        repo2-s3-uri-style: path
        repo2-cipher-type: aes-256-cbc
      repo:
        name: repo2
        s3: { endpoint: '${endpoint}', bucket: '${bucket}', region: '${region}' }
      options: ['--type=name', '--target=${restore_point}']
  instances:
    - name: db
      replicas: 1
      dataVolumeClaimSpec:
        accessModes: [ReadWriteOnce]
        resources: { requests: { storage: 384Mi } }
  backups:
    pgbackrest:
      repos:
        - name: repo1
          volume:
            volumeClaimSpec:
              accessModes: [ReadWriteOnce]
              resources: { requests: { storage: 256Mi } }
YAML

log "Waiting for the restored instance (up to 30 minutes)"
dst_primary=""
for _ in $(seq 1 180); do
  dst_primary="$(primary_of "$dst_ns" "$name")"
  if [ -n "$dst_primary" ] && oc exec -n "$dst_ns" "$dst_primary" -c database -- pg_isready -q 2>/dev/null; then break; fi
  dst_primary=""
  sleep 10
done
end="$(date -u +%s)"
oc get postgrescluster,pods,jobs -n "$dst_ns" -l "postgres-operator.crunchydata.com/cluster=${name}" || true
log "Restore Job log"
oc logs -n "$dst_ns" -l "postgres-operator.crunchydata.com/cluster=${name},postgres-operator.crunchydata.com/pgbackrest-restore" \
  --tail=-1 --all-containers 2>/dev/null | grep -vi -E 'cipher-pass|s3-key' || echo "(restore Job log not available)"
[ -n "$dst_primary" ] || die "restored instance not ready after 30 minutes (events: oc get events -n ${dst_ns})"

log "Restored copy"
psql_in "$dst_ns" "$dst_primary" "select 'in recovery: ' || pg_is_in_recovery(); select 'timeline: ' || timeline_id from pg_control_checkpoint(); select 'postgres: ' || version();"
dst_print="$(psql_in "$dst_ns" "$dst_primary" "$(fingerprint_sql)")"
echo "Restored fingerprint:"
echo "$dst_print"

rto=$((end - start))
log "Result"
echo "Measured RTO: $((rto / 60)) min $((rto % 60)) s (cluster created -> restored instance accepting connections)"
if [ "$dst_print" = "$src_print" ]; then
  echo "PASS: every core table matches the source at restore point ${restore_point}"
else
  diff <(echo "$src_print") <(echo "$dst_print") || true
  die "FAIL: the restored copy differs from the source at ${restore_point}"
fi
echo "Log row: | $(date -u +%F) | $(echo "$env_name" | tr '[:lower:]' '[:upper:]') | A (scratch cluster, repo2 only) | restore point ${restore_point} | $((rto / 60)) min | $(oc whoami) | PASS, ${#tables[@]} core tables match (count + md5) |"
