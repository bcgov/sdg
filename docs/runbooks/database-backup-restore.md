# Database backup and restore

Operator runbook for SDG's Postgres backups (SDG-758): what is backed up and how often, first-time setup, checking
backups, restoring, rotating the keys, and the restore run-through log. Background: `charts/postgres` (values and
`templates/postgrescluster.yaml`) and [docs/architecture.md](../architecture.md).

Everything below that changes a setting, a Secret or a database is done by a person with access to the namespace and
Vault. Automated agents only edit this runbook, the charts and the setup scripts, and run the scripts without `--apply`.

Who may run a restore on PROD (procedures B and C) and who owns this runbook:
[incident response](./incident-response.md#authorizing-a-prod-restore). Recovery from the loss of the whole Gold cluster
is not covered here: [ADR 0002](../adr/0002-single-data-centre-recovery.md).

## What is backed up

Every TEST and PROD release (`sdg-test`, `sdg-prod`) runs a Crunchy PGO `PostgresCluster` (`<release>-postgres`) with
pgBackRest. PR environments are throwaway and have no backups (`postgres.backups.enabled: false`).

| Repo    | Where                                                               | Retention                        | Encryption               |
| ------- | ------------------------------------------------------------------- | -------------------------------- | ------------------------ |
| `repo1` | PVC in the release's namespace (`<release>-postgres-repo1`)         | 2 full backups (about 1–2 weeks) | pgBackRest `aes-256-cbc` |
| `repo2` | OCIO Object Storage (S3), off the cluster, at `/<release>-postgres` | 35 days of full backups          | pgBackRest `aes-256-cbc` |

- **Schedule (UTC):** repo1 full every Sunday 09:00 and differential Monday–Saturday 09:00 (01:00 or 02:00 Pacific);
  repo2 the same an hour later (pgBackRest backs up one repo at a time). PGO runs them as Jobs
  (`postgres.backups.schedules`, `postgres.backups.s3.schedules`).
- **WAL:** archived continuously to both repos; Postgres switches segments at least every 5 minutes
  (`archive_timeout` 300 s), so any moment in the retention window can be restored (point-in-time recovery).
- **Encryption:** pgBackRest encrypts before writing, so the PVC and the bucket only ever hold ciphertext. The
  passphrases and the S3 keys live in Vault and, for PGO, in the Secret `<release>-postgres-pgbackrest` (key `s3.conf`),
  never in GitHub or the chart.
- **Standby (PROD):** `replicas: 2`. Patroni promotes the standby when the primary's pod or node is lost; no restore.

### RPO and RTO

| Objective | Target              | How                                                                                                                                                                                                             |
| --------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPO       | 5 min               | WAL archived at least every 5 minutes to both repos. Losing the primary in PROD loses at most the transactions not yet streamed to the standby.                                                                 |
| RTO       | 1 h, business hours | Pod or node loss (PROD): automatic failover, under a minute. Data loss, corruption or a lost namespace: a restore below, by the on-call developer. Measured in the [run-through log](#restore-run-through-log). |

Outside business hours there is no on-call rota yet; the RTO counts from when the team is reached.

## Rules

- **Never lose a passphrase.** A backup can't be decrypted without its repo's passphrase. Vault is the record; don't
  delete or overwrite a Vault version while any backup made with it is still within retention.
- **Passphrases never sit with the backups.** Not in the bucket, not in a ConfigMap, not in the repository.
- **A repo's cipher can't change once it holds backups.** Rotating a passphrase means a new repo path (below).
- **Restore into a scratch cluster first** unless the live data is already gone: a restore in place replaces the
  database.

## First-time setup

Do this for TEST before the PR that adds encrypted backups merges (the merge deploys TEST, and the deploy stops without
the Secret), and for PROD before its first release with them. `<plate>` is the license plate (for example `d62e77`);
`<role>` is `<plate>-nonprod` for TEST and `<plate>-prod` for PROD, which is also the Vault KV mount;
`<vault namespace>` is the team's Vault namespace (the platform's shared one, `platform-services`, when the team has
none of its own); `<vault path>` is the secret's path in that mount: `test/pgbackrest` for TEST (PRs share
the nonprod mount) and `pgbackrest` for PROD.

1. **Check the endpoint is reachable from the cluster.** The Postgres NetworkPolicy allows HTTPS out of the cluster to
   any address outside the private ranges. Resolve the Object Storage endpoint (`dig +short <endpoint>`); if it resolves
   to a private address (10.x, 172.16–31.x, 192.168.x), set `postgres.networkPolicy.externalEgress` in
   `charts/sdg/values-<env>.yaml` to that address's CIDR and port in a PR first.

2. **Store the passphrases and S3 keys in Vault** (logged in with
   `vault login -namespace="<vault namespace>" -method=oidc`, `VAULT_ADDR=https://vault.developer.gov.bc.ca`; values never
   go on the command line, so they stay out of shell history):

   ```bash
   vault kv put -namespace="<vault namespace>" -mount="<role>" "<vault path>" \
     REPO1_CIPHER_PASS="$(openssl rand -base64 48)" \
     REPO2_CIPHER_PASS="$(openssl rand -base64 48)"
   # paste each key, then Ctrl-D
   vault kv patch -namespace="<vault namespace>" -mount="<role>" "<vault path>" S3_KEY=-
   vault kv patch -namespace="<vault namespace>" -mount="<role>" "<vault path>" S3_KEY_SECRET=-
   ```

   Run the `put` only once per environment: it replaces the whole secret, so a second run makes new passphrases that
   no existing backup was made with (KV v2 keeps the old version, but don't rely on it). Use `patch` for any later
   change. Check it with `vault kv get -namespace="<vault namespace>" -mount="<role>" "<vault path>"` (it prints the
   values, so not on a shared screen).

3. **Create or update the Secret PGO reads**, from Vault, straight into OpenShift (`oc login` to the cluster first;
   safe to re-run, it replaces the Secret's contents):

   ```bash
   vault kv get -format=json -namespace="<vault namespace>" -mount="<role>" "<vault path>" | jq -r '.data.data |
     "[global]\nrepo1-cipher-pass=\(.REPO1_CIPHER_PASS)\nrepo2-cipher-pass=\(.REPO2_CIPHER_PASS)\nrepo2-s3-key=\(.S3_KEY)\nrepo2-s3-key-secret=\(.S3_KEY_SECRET)"' \
     | oc create secret generic <release>-postgres-pgbackrest -n <plate>-<env> --from-file=s3.conf=/dev/stdin \
         --dry-run=client -o yaml | oc apply -f -
   ```

   Check it without printing the values: expect `[global]` and the four keys, each `set`. A `MISSING` one means Vault
   lacks that key (or the `vault kv get` failed and `jq` wrote `null`); fix Vault and run the step again.

   ```bash
   oc get secret <release>-postgres-pgbackrest -n <plate>-<env> -o jsonpath='{.data.s3\.conf}' | base64 -d \
     | awk -F= '/=/ { print $1 ": " (($2 == "" || $2 == "null") ? "MISSING" : "set") } !/=/ { print }'
   ```

4. **Set the GitHub variables** on the environment (`test` or `prod`); none of them is secret:

   ```bash
   gh variable set PGBACKREST_S3_ENDPOINT --env <env> --body <endpoint host>
   gh variable set PGBACKREST_S3_BUCKET --env <env> --body <bucket>
   # Optional: PGBACKREST_S3_REGION (default us-east-1), PGBACKREST_S3_PATH (default /<release>-postgres)
   ```

5. **TEST only, once: empty repo1.** TEST's repo1 already holds an unencrypted backup, and pgBackRest can't add an
   encrypted one to it. Before the merge, in the repo host:

   ```bash
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest stop --stanza=db
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest stanza-delete --stanza=db --repo=1 --force
   ```

   After the deploy, undo the stop (pgBackRest runs nothing in the repo host while it is in place, backups included)
   and look at the repos:

   ```bash
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest start --stanza=db
   oc exec -n <plate>-test sdg-test-postgres-repo-host-0 -c pgbackrest -- pgbackrest info --stanza=db
   ```

   Only if repo1's stanza is reported missing, create it from the primary, where PGO runs it, and run `info` again
   (expect repo1 `status: ok`, `cipher: aes-256-cbc`, no backups until step 7):

   ```bash
   primary="$(oc get pods -n <plate>-test -o name \
     -l postgres-operator.crunchydata.com/cluster=sdg-test-postgres,postgres-operator.crunchydata.com/role=master)"
   oc exec -n <plate>-test "$primary" -c database -- pgbackrest stanza-create --stanza=db --repo=1
   ```

6. **Preview** with `scripts/setup-environments.sh` (no `--apply`): the `PGBACKREST_S3_*` variables (prod) and
   `secret/<release>-postgres-pgbackrest` should say `ok`.

7. **After the deploy, take a first full backup** of each repo instead of waiting for Sunday, then
   [check](#checking-backups) both repos:

   ```bash
   for repo in repo1 repo2; do
     id="$(date +%s)"
     oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge \
       -p "{\"spec\":{\"backups\":{\"pgbackrest\":{\"manual\":{\"repoName\":\"${repo}\",\"options\":[\"--type=full\"]}}}}}"
     oc annotate postgrescluster <release>-postgres -n <plate>-<env> --overwrite \
       postgres-operator.crunchydata.com/pgbackrest-backup="$id"
     # PGO starts the Job a few seconds after the annotation: wait for it to take this one, then for it to finish.
     until [ "$(oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest.manualBackup.id}')" = "$id" ]; do sleep 2; done
     until [ "$(oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest.manualBackup.finished}')" = true ]; do sleep 5; done
     oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath="${repo}: {.status.pgbackrest.manualBackup}{'\n'}"
   done
   ```

## Checking backups

```bash
oc exec -n <plate>-<env> <release>-postgres-repo-host-0 -c pgbackrest -- pgbackrest info
```

Expect, for `stanza: db`, `status: ok`, `cipher: aes-256-cbc`, both repos listed, a full backup no older than 7 days,
a differential no older than 1 day, and a WAL archive range ending within the last few minutes. Also:

- `oc get postgrescluster <release>-postgres -n <plate>-<env> -o jsonpath='{.status.pgbackrest}'`: each repo has
  `stanzaCreated: true`, and the scheduled backups' last runs succeeded.
- `oc get jobs -n <plate>-<env> -l postgres-operator.crunchydata.com/pgbackrest-cronjob`: no failed Jobs.
- `oc exec <primary pod> -c database -- psql -c 'select * from pg_stat_archiver'`: `failed_count` not growing.
  A failing archive keeps WAL on the data volume until it fills; fix it the same day.

Check weekly until backup alerting exists (a follow-up for the observability stack).

## Restoring

Find the primary pod with `oc get pods -n <plate>-<env> -l postgres-operator.crunchydata.com/role=master`. Times are in
UTC, in the form `2026-12-10 18:00:00+00`. Put the edge in maintenance (`MAINTENANCE_MODE=true` on the environment and
redeploy) before restoring in place, so no one writes to a database that is about to be replaced.

### A. Verify a backup in a scratch cluster (the run-through)

Restores repo2 from S3 alone, as after losing the whole namespace, into a throwaway cluster in `<plate>-dev` (TEST's PVC
quota is full). Nothing touches the source's data.

`scripts/restore-check.sh --apply` runs steps 1–4 and writes an evidence log. It previews (read-only) without
`--apply`. It restores to a named restore point that it creates on the source after the latest backup, which only
writes WAL, so the check also proves WAL replay. It compares every `core` table's row count and an md5 of its rows
with the source's at that point, prints PASS or FAIL, the measured RTO and a log row, and always deletes the scratch
cluster and the copied Secret. The steps below are the same thing by hand. The tables live in the `portal` database
(`psql -d portal`).

1. Copy repo2's keys into the dev namespace under a scratch name (it holds TEST's repo2 passphrase, so delete it as
   soon as the check is done). Leave out the `repo1-*` lines: with no repo1 in the data source, pgBackRest refuses
   `--repo=2` (`key '2' is not valid for 'repo' option`). Don't name it `restore-check-pgbackrest`: PGO owns that name
   for the cluster's TLS Secret.
   `oc get secret sdg-test-postgres-pgbackrest -n <plate>-test -o jsonpath='{.data.s3\.conf}' | base64 -d | grep -v '^repo1-' | oc create secret generic restore-check-s3 -n <plate>-dev --from-file=s3.conf=/dev/stdin`

   **Checking PROD (accepted exception):** with `ENVIRONMENT=prod` the copied Secret holds PROD's repo2 passphrase and
   S3 keys, in the dev namespace, which PR environments share. This is accepted only for the length of a check, run by
   a person with access to both namespaces. `scripts/restore-check.sh` deletes the Secret on exit; don't use `KEEP=1`
   for PROD, and confirm afterwards that `oc get secret restore-check-s3 -n <plate>-dev` answers `NotFound`. Note the
   cleanup in the log row.

2. Start a timer and create the cluster (same Postgres and PostGIS versions as `charts/postgres/values.yaml`):

   ```yaml
   apiVersion: postgres-operator.crunchydata.com/v1beta1
   kind: PostgresCluster
   metadata:
     name: restore-check
   spec:
     postgresVersion: 17
     postGISVersion: '3.5'
     dataSource:
       pgbackrest:
         stanza: db
         configuration:
           - secret:
               name: restore-check-s3
         global:
           repo2-path: /sdg-test-postgres
           repo2-s3-uri-style: path
           repo2-cipher-type: aes-256-cbc
         repo:
           name: repo2
           s3: { endpoint: <endpoint>, bucket: <bucket>, region: us-east-1 }
         # Point in time; omit both options for the latest
         options: ['--type=time', '--target="<time>"']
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
   ```

3. Wait for it (`oc get postgrescluster restore-check -n <plate>-dev -w`), then compare with the source: row counts of
   `core.principals`, `core.identities` and `core.service_clients`, and the newest `updated_at`, which should be no
   older than the target time minus 5 minutes. Stop the timer: that is the measured RTO.
4. Clean up: `oc delete postgrescluster restore-check -n <plate>-dev` and `oc delete secret restore-check-s3 -n <plate>-dev`.
5. Add a row to the [run-through log](#restore-run-through-log).

### B. Point-in-time restore in place

For bad data (a broken migration, a mistaken delete) while the cluster still runs. Replaces the live database with its
state at `<time>`.

1. Maintenance on (above). Note `<time>`: just before the damage.
2. Ask PGO to restore from repo1 (repo2 if repo1 doesn't reach back far enough):

   ```bash
   oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge -p '{"spec":{"backups":{"pgbackrest":{"restore":{"enabled":true,"repoName":"repo1","options":["--type=time","--target=\"<time>\""]}}}}}'
   oc annotate postgrescluster <release>-postgres -n <plate>-<env> --overwrite \
     postgres-operator.crunchydata.com/pgbackrest-restore="$(date +%s)"
   ```

3. PGO stops the instances, restores and starts them on a new timeline. Watch `oc get pods -w` and the restore Job's
   log. Check the data, then switch the restore off so a later annotation can't repeat it:
   `oc patch postgrescluster <release>-postgres -n <plate>-<env> --type merge -p '{"spec":{"backups":{"pgbackrest":{"restore":{"enabled":false}}}}}'`
4. Take a full backup ([First-time setup](#first-time-setup), step 7): the new timeline starts here. Maintenance off.

### C. Rebuild after losing the namespace or its volumes

Rebuilds in the same namespace, on the same cluster; it doesn't cover moving to another cluster
([ADR 0002](../adr/0002-single-data-centre-recovery.md)). Rehearsed on a PR environment
([log](#restore-run-through-log)); not covered there: recreating the namespace's
OpenShift setup and Vault access (the dev namespace kept them), and maintenance mode (PRs have none).

1. Recreate the namespace's setup (`scripts/setup-openshift.sh`, Vault access) and the Secret
   ([First-time setup](#first-time-setup), step 3) **before the deploy**. If the deploy runs first, PGO creates
   `<release>-postgres-pgbackrest` itself (the name it uses for its TLS Secret) with only its certificates: the deploy
   passes, but every pgBackRest command fails with `requires option: repo1-cipher-pass`. Step 3 then adds `s3.conf`
   to PGO's Secret, which also works.
2. Run the environment's deploy (merge to `main` for TEST, `release.yml` for PROD) with maintenance on. PGO creates an
   empty cluster. pgBackRest keeps the lost cluster's backups and WAL in repo2 as the stanza's prior history and
   archives the new cluster's WAL beside it, so nothing fails. In `pgbackrest info --stanza=db` (repo host), note the
   label of repo2's newest backup of the lost cluster (`<label>`, for example `20261211-223834F`: under `db (prior)`,
   before the new cluster's first backup). Take no manual backup until step 3 is done.
3. Wait for PGO's first backup Job (to repo1) to finish (`oc get jobs`), then restore in place (B) with
   `"repoName":"repo2","options":["--set=<label>"]` instead of `--type=time`: pgBackRest replays the lost cluster's WAL
   to its end. Never restore repo2's "latest" here: once the new, empty cluster has a backup in repo2, latest restores
   nothing.
4. **Reset the app users' passwords.** The restore brings back the lost cluster's `core`, `portal` and `console` roles
   with their old passwords, but the `<release>-postgres-pguser-*` Secrets were made with new ones, so every API's
   migrate init container fails with `password authentication failed`. Clear each password and PGO generates a new
   one, sets it on the restored role and refills the Secret; then restart the APIs:

   ```bash
   for u in core portal console; do
     oc patch secret <release>-postgres-pguser-$u -n <plate>-<env> --type merge -p '{"data":{"password":"","verifier":""}}'
   done
   # wait until PGO has refilled them: each verifier non-empty
   oc rollout restart deployment/<release>-core-api deployment/<release>-portal-api deployment/<release>-console-api -n <plate>-<env>
   ```

   Not needed after B, which keeps the same Secrets.

5. Check the data (the console shows it), switch the restore off, take full backups of both repos (First-time setup,
   step 7), then maintenance off. PGO records the restored cluster as each repo's current history; `pgbackrest info`
   shows `status: ok`.

## Rotation

- **S3 keys:** get new keys from Object Storage, `vault kv patch` them (as in step 2), update the Secret (step 3),
  then restart the repo host and instances (`oc rollout restart statefulset -n <plate>-<env> -l postgres-operator.crunchydata.com/cluster=<release>-postgres`).
  Revoke the old keys once `pgbackrest info` succeeds.
- **A cipher passphrase** (yearly, or at once if exposed): a repo can't change passphrase, so start a new one. Write the
  new passphrase to Vault as a new key (for example `REPO2_CIPHER_PASS_2027`), recreate the Secret with it, and change
  the repo's path (`postgres.backups.s3.path` through `PGBACKREST_S3_PATH`, or repo1's
  `postgres.backups.path` in `charts/sdg/values-<env>.yaml` through a PR), deploy and take a full backup. Keep the old passphrase in Vault until the old path's
  backups are past retention, then delete the old path's objects and the old key.

## Restore run-through log

| Date       | Environment                  | Procedure                                                                                          | Restore target                                                                                                                         | Measured RTO                                                                     | By             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ---------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-11 | TEST                         | A (scratch cluster in `d62e77-dev`, repo2 from S3 only)                                            | Restore point `restore-check-20261211T001840Z`, after full backup `20261210-235402F` (WAL replayed through `000000050000001000000099`) | 1 min 33 s                                                                       | Sid McLaughlin | PASS: all 7 `core` tables match the source (row count and md5 of rows). A first attempt at 00:00 UTC failed: the copied `s3.conf` included `repo1-cipher-pass`, so pgBackRest refused `--repo=2`; fixed in `scripts/restore-check.sh` and step 1 above. Evidence logs attached to SDG-758.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-12-11 | PROD                         | A (scratch cluster in `d62e77-dev`, repo2 from S3 only)                                            | Restore point `restore-check-20261211T214411Z`, after full backup `20261211-213641F`                                                   | 1 min 12 s                                                                       | Sid McLaughlin | PASS: all 7 `core` tables match the source (row count and md5 of rows). PROD was pre-launch behind maintenance, so every table was empty: this proves the off-cluster restore, decryption and WAL replay, not data volume. Scratch cluster and copied Secret deleted after. Evidence log attached to SDG-758.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-11 | PR (`sdg-152`, `d62e77-dev`) | C (release uninstalled, PVCs and Secret deleted; Secret from Vault, pipeline deploy, B from repo2) | Backup `20261211-223834F` (repo2, `--set`), the lost cluster's WAL replayed to its end                                                 | About 15 min of steps (excludes time away from the desk while diagnosing step 4) | Sid McLaughlin | PASS after a fix: data verified 14 min after the start (all 7 `core` tables match the fingerprint taken before the loss; restore Job 31 s), but the APIs couldn't sign in to the restored database until its users' passwords were reset (C step 4, found in this run; the reset and API restart took under a minute). Also fixed in C: the Secret must precede the deploy, and the restore must pin `--set` (repo2 kept the lost cluster as prior history instead of failing). Lessons learned on SDG-784. Workflow runs (PR #152): [first deploy](https://github.com/bcgov/sdg/actions/runs/48889591535), [uninstall on close](https://github.com/bcgov/sdg/actions/runs/48891174058), [rebuild deploy on reopen](https://github.com/bcgov/sdg/actions/runs/48892003422) (the deploy succeeded; the run is marked failed because one portal-web E2E shard couldn't connect to the host), [final clean-up](https://github.com/bcgov/sdg/actions/runs/48902952042). |

What these runs don't show yet:

- **RPO wasn't measured.** A restores to a restore point and C to the end of the lost cluster's WAL, so neither
  measured how much recent data a real loss would cost against the 5-minute target.
- **B hasn't been rehearsed on its own,** only as step 3 of C on a PR environment.
- **One person ran each, with no witness.** The evidence is the logs attached to SDG-758 and SDG-784 and the workflow
  runs above.

**Next exercises:** rehearse B on TEST, measuring the RPO (the newest write before the target against the newest
after the restore), with a second person watching, as the next exercise; and the next full exercise (A on TEST and
PROD, C on a PR environment) by 2027-12, as [incident response](./incident-response.md#exercises) requires yearly.

## Approval and review

| Version | Approved by (name, role) | Date              | Next review       |
| ------- | ------------------------ | ----------------- | ----------------- |
| 1.0     | _to be completed_        | _to be completed_ | _to be completed_ |

Approved and reviewed together with [incident response](./incident-response.md#approval-and-review). Review at least
once a year, after any major change to the database, backups, deploys or hosting, and after every real restore. The
accountable owner named in incident response keeps it current: the SDG developers make the changes in a pull request,
and the owner approves the result, adding a row here.
