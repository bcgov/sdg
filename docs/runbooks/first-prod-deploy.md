# First PROD deploy

Operator runbook for taking an empty PROD namespace to launch: what must be in place before the first release, the
first release itself (behind maintenance mode), checking it, finishing setup through the console, and launch. Every
later release follows [Releases](./releases.md). Background: [DEVELOPER.md](../../DEVELOPER.md#setup) (Setup).

Everything below that deploys, publishes a release or changes a setting, a Secret or Vault is done by a person with
admin rights on the repository and access to the namespace and Vault. Automated agents only edit this runbook and run
the setup scripts without `--apply`.

Examples use plate `d62e77`, release `sdg-prod` and the Gold cluster.

## 1. Before the first release

Each item says how to check it. The setup scripts confirm a secret exists but can't check its value.

| #   | Needs                                                                                                                                                                                                                  | Check                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The DEVELOPER.md Setup checklist, steps 1 to 11: deploy account, `prod` and `prod-resign` environments, ruleset, packages public                                                                                       | `scripts/setup.sh` ends `All set: nothing to change.`                                                                                 |
| 2   | Required reviewers on `prod`, so no release deploys unapproved                                                                                                                                                         | `scripts/setup-environments.sh` shows `environment prod reviewers: ok (<names>)`                                                      |
| 3   | PROD Keycloak clients (portal BCSC and console IDIR) with the exact `sdg-prod` and `sdg-prod-console` redirect URIs, no wildcards; `KEYCLOAK_ISSUER_URL`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CONSOLE_CLIENT_ID` on `prod` | `scripts/setup-environments.sh`; the redirect URIs in the Keycloak client                                                             |
| 4   | Vault `d62e77-prod/portal-api` and `d62e77-prod/console-api`, each with `SESSION_SECRET` and `KEYCLOAK_CLIENT_SECRET` (the PROD clients')                                                                              | `vault kv get -format=json -namespace=<vault namespace> -mount=d62e77-prod portal-api \| jq '.data.data \| keys'` (and `console-api`) |
| 5   | The `prod` shared-ui keyset: public keys and loader committed, `SHARED_UI_SIGNING_KEY` and its id on `prod` and `prod-resign`                                                                                          | `scripts/setup-environments.sh`; [shared-ui signing runbook](./shared-ui-signing.md)                                                  |
| 6   | `CONSOLE_ALLOWED_RANGES` on `prod` (the government network); the deploy fails without it                                                                                                                               | `scripts/setup-environments.sh`                                                                                                       |
| 7   | Backups: Vault `d62e77-prod/pgbackrest`, the Secret `sdg-prod-postgres-pgbackrest`, `PGBACKREST_S3_ENDPOINT` and `PGBACKREST_S3_BUCKET` on `prod`; the deploy stops without them                                       | `scripts/setup-environments.sh`; [backup runbook](./database-backup-restore.md#first-time-setup), steps 1–6                           |
| 8   | Storage: `charts/sdg/values-prod.yaml`'s volumes fit the namespace's PVC quota (two Postgres instances plus repo1)                                                                                                     | `oc describe quota storage-quota -n d62e77-prod` against `values-prod.yaml`                                                           |
| 9   | `MAINTENANCE_MODE` unset or `true` on `prod`, so PROD comes up behind the placeholder                                                                                                                                  | `gh variable get MAINTENANCE_MODE --env prod` (an error means unset, which is on)                                                     |
| 10  | The PRs that set all this up are merged and their Merge run on `main` passed                                                                                                                                           | `gh run list --workflow merge.yml --branch main -L 3`                                                                                 |

The namespace must be empty of a previous `sdg-prod` (`helm list -n d62e77-prod`, `oc get postgrescluster -n
d62e77-prod`): PGO runs the database's init SQL only when it creates the cluster.

## 2. The first release

Follow [Releases](./releases.md) steps 1 to 3 with the first version, for example:

```bash
gh release create v0.1.0 --target <sha> --generate-notes
```

What is different the first time:

- **It takes longer.** Helm waits up to 15 minutes while PGO creates the `PostgresCluster` (both instances, the repo
  host and its first backup to repo1). core-api, portal-api and console-api sit in `CreateContainerConfigError` until
  PGO creates their database user Secrets, and their migrators retry until Postgres accepts connections. Both are
  expected.
- **Watch it** in a second shell: `oc get pods,postgrescluster,pvc -n d62e77-prod -w`.

### If the first deploy fails

There is no earlier revision to roll back to, so `--rollback-on-failure` uninstalls the release. The `PostgresCluster`'s
volumes may be left behind.

1. Find the cause: the run's log, `oc get events -n d62e77-prod --sort-by=.lastTimestamp | tail -40`, and
   `oc describe pvc -n d62e77-prod` (a `exceeded quota` message is item 8).
2. Fix it (a setting, a Secret, `values-prod.yaml` through a PR and a new Merge run).
3. If a `PostgresCluster` or its PVCs remain and PROD holds no data yet, delete them so the next try creates the
   cluster fresh: `oc delete postgrescluster sdg-prod-postgres -n d62e77-prod`, then `oc get pvc -n d62e77-prod`.
   Never do this after launch.
4. Re-run the release: `gh workflow run release.yml --ref v0.1.0`, or cut `v0.1.1` if the fix needed a new commit.

## 3. Check PROD, still in maintenance

Run [Releases](./releases.md#4-check-prod) step 4, expecting the **Maintenance on** column: the portal and its API
answer 503, the console answers from the VPN and refuses (403) off it, the gateway's API answers 503.

Then check the database and backups:

```bash
oc get postgrescluster sdg-prod-postgres -n d62e77-prod
oc get pods -n d62e77-prod -l postgres-operator.crunchydata.com/cluster=sdg-prod-postgres   # 2 instances, repo host
oc exec -n d62e77-prod sdg-prod-postgres-repo-host-0 -c pgbackrest -- pgbackrest info --stanza=db
```

`pgbackrest info` should show status `ok`, cipher `aes-256-cbc` and the first full backup in repo1. Take repo2's first
full backup and check both repos as in the [backup runbook](./database-backup-restore.md#first-time-setup), step 7.

## 4. Finish setup through the console

The console is never behind maintenance mode, so PROD's setup is finished there before residents can reach the portal.

1. Sign in to `https://sdg-prod-console.apps.gold.devops.gov.bc.ca` with your IDIR. Until you hold console admin you land
   on `/not-authorized`, which records your principal; grant yourself console admin with `grant-admin` as in the
   [OpenFGA cutover runbook](./openfga-cutover.md), then sign in again. Then do its
   [table cutover](./openfga-cutover.md#table-cutover-sdg-809) steps 2 to 4 (`authz-copy`, `authz-reconcile`, the sync
   job), and leave `self_service` off until the team decides to open the console to staff.
2. Set the feature flags for launch (Feature flags) and register the service accounts PROD needs (Service clients).
   Then import the portal's services and publish at least one ([services import](./services-import.md)): the portal's
   list is empty until then.
3. Embedding sites can already load the header and footer from
   `https://sdg-prod.apps.gold.devops.gov.bc.ca/shared-ui/v1/loader.js`: `/shared-ui/*` is never behind maintenance mode.

## 5. Launch

```bash
gh variable set MAINTENANCE_MODE --env prod --body false
gh workflow run release.yml --ref v0.1.0                    # redeploys the same release; approve it
```

Then:

1. Run [Releases](./releases.md#4-check-prod) step 4 again, expecting the **Maintenance off** column.
2. Sign in to the portal with BCSC and go through the main journey once.
3. Set `PROD_URL`, so the Tests workflow warns before PROD's shared-ui manifest expires:
   `gh variable set PROD_URL --body https://sdg-prod.apps.gold.devops.gov.bc.ca`.

## 6. After launch

- **Restore run-through** for PROD, logged in the [backup runbook](./database-backup-restore.md#restore-run-through-log)
  (it needs 640Mi of free PVC quota in the scratch namespace).
- **Optional:** a vanity URL (`ROUTE_HOST`, `cert-keeper.yml`, and its redirect URIs on the PROD Keycloak client),
  Sysdig alerts (`SYSDIG_API_TOKEN`) and the observability stack in `d62e77-prod`; see
  [DEVELOPER.md](../../DEVELOPER.md#optional-values).
- Every later release: [Releases](./releases.md).
