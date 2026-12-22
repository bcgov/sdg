# OpenFGA cutover

Operator runbook for moving an environment's console admin from the Keycloak `admin` client role to OpenFGA (SDG-808,
[ADR 0002](../adr/0002-openfga-authorization.md)). Do it once per environment, in order: a PR environment first, then
TEST, then PROD. Each environment is cut over by the deploy that first includes OpenFGA; this runbook covers what a
person does before and after it. Background: [access-control](../access-control.md#roles-in-sdg-and-openfga),
[privileged access](../privileged-access.md#sdg-console).

The cutover is hard: from that deploy on, core-api ignores the Keycloak role, and nobody is copied into OpenFGA. Every
console admin is refused until someone grants them again, and the first admin in each environment is granted with the
`grant-admin` command in a core-api pod.

Everything below that deploys, changes Vault, grants a role or changes a Keycloak client is done by a person with
namespace access, Vault access and, for the last step, a BC Gov SSO team role on the console integration. Automated
agents only edit this runbook. Holder names go in the environment's Jira ticket, never in this repository.

## Before you start

- Open a Jira ticket per environment ("OpenFGA cutover: TEST"), linked to SDG-808. The reasons you type below cite it.
- List the environment's current console admins from BC Gov SSO (request app → the console integration → Roles →
  `admin` → users) into the ticket. These are the people to grant again in step 5, if they still need it.

## Steps (each environment)

Examples use `<plate>-<env>` for the namespace and `<release>` for the release (`sdg-<PR number>`, `sdg-test`,
`sdg-prod`).

1. **Vault secret.** OpenFGA and core-api both read `OPENFGA_PRESHARED_KEY` from `<role>/openfga`. PR environments and
   TEST share `<plate>-nonprod/openfga`; PROD uses `<plate>-prod/openfga`. Create it once per role, before the first
   deploy that needs it (without it the openfga and core-api pods stay in `Init`):

   ```bash
   openssl rand -base64 48 | tr -d '\n' \
     | vault kv put -namespace="<vault namespace>" -mount="<plate>-nonprod" openfga OPENFGA_PRESHARED_KEY=-
   vault kv get -format=json -namespace="<vault namespace>" -mount="<plate>-nonprod" openfga | jq '.data.data | keys'
   ```

   Use `-mount="<plate>-prod"` for PROD. To give TEST its own key, write it to another path (for example
   `<plate>-nonprod/test/openfga`) and set `gh variable set OPENFGA_VAULT_SECRET_PATH --env test --body <path>`.

2. **Postgres space.** OpenFGA's data goes in a new `openfga` database in the release's Postgres cluster. It starts at a
   few MB, but check there is room first:

   ```bash
   primary="$(oc get pods -n <plate>-<env> -o name \
     -l postgres-operator.crunchydata.com/cluster=<release>-postgres,postgres-operator.crunchydata.com/role=master)"
   oc exec -n <plate>-<env> "$primary" -c database -- df -h /pgdata
   ```

   With less than a quarter free, raise `postgres.instances.storage` in `charts/sdg/values-<env>.yaml` in a PR first,
   and keep `max_wal_size` and `wal_keep_size` at a quarter of it or less. TEST and PROD fill their 1Gi PVC quota
   exactly (`oc describe quota -n <plate>-<env>`), so growing them needs a larger quota from Platform Services first.
   PR environments are recreated on each PR and need no check.

3. **Deploy.** A PR environment deploys when the PR is opened or pushed, TEST when it merges, PROD through
   [Releases](./releases.md). Watch `oc get pods -n <plate>-<env> -w`: the openfga pods wait until PGO has created the
   `openfga` login's Secret, then create their schema and run `openfga migrate`; core-api's `authz-setup` initContainer
   then creates the store and model. Once core-api is ready, every console admin is refused (see
   [Expected refusals](#expected-refusals)).

4. **First admin.** Sign in to the environment's console with your IDIR. You land on `/not-authorized`, which records
   you as a console principal. Then list the console principals and grant yourself:

   ```bash
   oc exec -n <plate>-<env> deploy/<release>-core-api -c core-api -- \
     node --env-file=/vault/secrets/core-api.env dist/grant-admin.js --list
   oc exec -n <plate>-<env> deploy/<release>-core-api -c core-api -- \
     node --env-file=/vault/secrets/core-api.env dist/grant-admin.js \
     --email <your email> --operator <your IDIR username> --reason "OpenFGA cutover, <Jira key>"
   ```

   It grants only to someone the list shows, and exits 0 when granted or already an admin. In TEST (and PROD, after its
   first release) the existing admins have signed in before, so they are already on the list. Sign in again: you reach
   the console.

5. **Other admins.** On the console's Users page (Console users), open each person in the ticket who still needs
   console admin and use Grant console admin on their page, with the ticket as the reason. Only people who have signed
   in to that console at least once can be granted: someone missing from Console users signs in once (and is refused)
   first. Grant nobody else.

6. **Reconcile.** Check OpenFGA matches the history:

   ```bash
   oc exec -n <plate>-<env> deploy/<release>-core-api -c core-api -- \
     node --env-file=/vault/secrets/core-api.env dist/authz-reconcile.js
   ```

   Expect exit 0 and no difference. Record the summary lines in the ticket. A difference that is gone on a second run
   was a change in flight; a `tuple-without-grant` is an incident ([access review](./access-review.md), step 4).

7. **Accept, then remove the Keycloak role.** Once the environment's checks pass (for PROD, [Releases](./releases.md)
   step 4) and the admins have signed in, delete the `admin` role from the console client in the BC Gov SSO request app
   for that environment. Nothing reads it any more, and removing it means the old release can no longer admit anyone
   by it. Do DEV's last: every open PR shares its client, so remove it only when no open PR is still deployed without
   OpenFGA. Record the date in the ticket and the [log](#cutover-log).

## Expected refusals

After the deploy, core-api's and the BFFs' logs show a burst of refusals. They are expected, not an incident:

- **403 with reason `console-admin-required`** for every console request and sign-in until the person is granted again
  (steps 4 and 5). console-web sends them to `/not-authorized`.
- **401 on portal routes**, once per resident whose session started before the release. portal-web sends them through
  sign-in, which grants portal user (actor `system`), and they continue. The Role History page then shows one system
  grant per resident.

A 503 instead means OpenFGA isn't answering: check the openfga pods and core-api's `OpenFGA could not answer` warnings.

PROD's portal stays behind maintenance mode until launch, so its portal half does nothing at the cutover: no resident
reaches core-api, and residents are granted portal user at their first sign-in after launch.

## Rolling back

Until step 7, rolling back is redeploying the previous release ([Releases, Roll back](./releases.md#roll-back) for
PROD; for TEST, revert the merge). The previous release reads the Keycloak role again, so the admins who still hold it
get back in. Its migrations are not undone: the `openfga` database, the history and the store ids stay, and a later
deploy of OpenFGA picks them up again with the grants made so far.

After step 7, the previous release admits no console admin at all. Fix forward instead.

## Table cutover (SDG-809)

From SDG-809, SDG's tables (`core.principal_roles`, `core.workspace_members`) hold every role and OpenFGA follows them
([ADR 0002, amendment](../adr/0002-openfga-authorization.md#amendment-sdg-809-sdgs-tables-are-the-source-of-truth)).
Console staff, the workspace roles and the workspaces' `platform` and `archived` tuples sync from the tables from the
first deploy. Console admin and portal user already have holders in OpenFGA, so each environment copies them into
`core.principal_roles` once with `authz-copy`. Until a role's copy is recorded in `core.authz_cutover`, OpenFGA still
decides who holds it (sign-in grants, the console admin rules and the admin list read OpenFGA), and the sync job
removes none of its tuples. Nobody gains or loses access at this cutover; stop and raise it in the ticket if the steps
below would change who holds either role.

Do it per environment, a PR environment first, then TEST, then PROD, after the [OpenFGA cutover](#steps-each-environment)
above (an environment cut over by both at once does steps 1 to 7 above first). Open a Jira ticket per environment
("Role tables cutover: TEST"), linked to SDG-809. Run every command in the core-api pod:

```bash
run() { oc exec -n <plate>-<env> deploy/<release>-core-api -c core-api -- \
  node --env-file=/vault/secrets/core-api.env "$@"; }
```

1. **Deploy** the release that includes SDG-809, through GitHub Actions as usual (PR push, merge for TEST,
   [Releases](./releases.md) for PROD). Its migration creates the tables and seeds the `self_service` flag off at 0%,
   so only console admins reach the console. The `authz-sync` and `authz-drift` CronJobs start with it (`authzSync.enabled`,
   on by default) and are safe before the copy: it removes nothing for the two roles not yet cut over.

2. **Copy.** Run `run dist/authz-copy.js` (`--help` explains it). Per role it prints the rows it copied and either
   `<n> holder(s) match; cutover recorded` or the differences, one tab-separated line each:
   - `only-in-openfga` or `only-in-table`: a change was in flight (a grant or revoke saved but not yet in OpenFGA, which
     the sync job pushes within 5 minutes). Wait a sync run and run the copy again.
   - `not-a-principal-id`: OpenFGA holds the role for a user that isn't `user:<uuid>`. core-api never writes one, so it
     was written outside core-api: handle it as an incident ([incident response](./incident-response.md)). The copy
     can't record the role until that tuple is gone.

   A `not-a-principal` line is not a difference: OpenFGA holds the role for a `user:<uuid>` that is no principal here
   (for example, one written outside core-api). It grants nobody access, since core-api resolves every caller to a
   principal, and it can't be copied. The copy records the role anyway, and from the next sync run the job removes the
   tuple as drift (the hourly `authz-drift` run), counted toward its removal limit ([More than 10 drift removals](#the-sync-job)). Record the lines'
   count in the ticket; more than a handful means OpenFGA was written outside core-api, so raise it as an incident.

   Expect exit 0 and `cutover recorded` (or `cutover already recorded`) for `console-admin` and `portal-user`. The copy
   never deletes and leaves a recorded role alone, so it is safe to run again until both are recorded. Record the
   holder counts in the ticket, not the names.

3. **Compare.** Run `run dist/authz-reconcile.js`. Expect exit 0, no table of differences, and a summary line per role
   and one for the workspaces ending `(the tables decide); no differences`. A difference that is gone on a second run
   was a change in flight; the columns are `kind, role, object, principal, detail` (`--help` lists the kinds). Record
   the summary lines in the ticket.

4. **Sync job.** Confirm it runs and its last run passed:

   ```bash
   oc get cronjob <release>-core-api-authz-sync -n <plate>-<env>        # SUSPEND False, LAST SCHEDULE within 5 min
   oc get cronjob <release>-core-api-authz-drift -n <plate>-<env>       # SUSPEND False, LAST SCHEDULE within the hour
   oc get jobs -n <plate>-<env> -l app.kubernetes.io/name=core-api-authz-sync \
     --sort-by=.metadata.creationTimestamp                                # the newest COMPLETIONS 1/1
   oc logs -n <plate>-<env> job/<newest job> | tail -n 1                 # the JSON summary line
   ```

   Both CronJobs' Jobs carry `app.kubernetes.io/name=core-api-authz-sync`; `sdg.gov.bc.ca/authz-sync-job` (`pending`
   or `drift`) tells them apart. Check the newest of each.

   The summary line is `{"level":"info","msg":"authz sync completed",...}` with `settledHistory`, `pendingFound`,
   `pushed`, `skipped`, `refused`, `oldestPendingAgeSeconds`, `driftFound`, `driftFixed`, `removalsRefused` and
   `openfgaUnavailable`. Add the date to the [log](#cutover-log).

5. **Staff access** stays closed until the team decides to open it ([Opening the console to staff](#opening-the-console-to-staff)).

### The sync job

Two CronJobs run `dist/authz-reconcile.js --repair`, each one run at a time with no retry but the next schedule.
`authz-sync` runs every 5 minutes (4-minute limit) with `--pending-only`: it settles pending history rows older than
30 seconds from OpenFGA and pushes every row still `sync = pending` (removals first), so a failed removal keeps old
access for at most about 5 minutes while OpenFGA is up. `authz-drift` runs hourly at :17 (50-minute limit, 1Gi) and
does the same, then compares OpenFGA with the tables and fixes the drift. Both take each change's lock, so they can
overlap safely. A run records each role tuple it changes as a role-history row with actor `system` and each
workspace tuple as a workspace event. It adds a console admin tuple only when that person's latest console-admin
history row is a grant: a row someone inserted through the `core` database login without history is reported, never
pushed. It exits 1 when OpenFGA or Postgres is unreachable or the removal threshold trips, which fails the Job.

**Health check.** Part of every deploy's checks ([Releases](./releases.md#4-check-prod) step 4 for PROD) and the
[access review](./access-review.md): the sync is unhealthy when the newest Job of either CronJob failed, or its
summary line's `oldestPendingAgeSeconds` is over 900 (a change saved in SDG that OpenFGA hasn't had for 15 minutes).
Failed Jobs (the last three are kept) and that log line are its only signals this release; nothing alerts on them.
A failed run's log names the cause: `OpenFGA unavailable` (check the openfga pods), or `held back drift removals over
the threshold`.

**Memory.** The drift run holds every portal-user tuple in memory: its 1Gi limit fits about 600k residents (883MB was
measured at 1M). Raise `authzSync.drift.resources.limits.memory` to 1536Mi before PROD nears 500k residents.

**More than 10 drift removals.** Only `authz-drift` compares, so only it can trip this. After a role's cutover, a run that would remove more than `--max-removals` (default 10) OpenFGA tuples with no active row behind them removes none of them, still pushes pending rows, and exits 1; its
output lists each as `not-removed`. Saved revokes are pending rows, never drift, so this many drift removals means
OpenFGA or the tables were changed outside core-api (an OpenFGA write with the preshared key, a database restore,
rows deleted through the `core` login). Don't force it to make the Job pass. Find the cause in the ticket first; only
once every `not-removed` line is a tuple that must go (for example, an OpenFGA restore brought back revoked roles) run
the repair once by hand, capped at the number you checked:

```bash
run dist/authz-reconcile.js --repair --max-removals <the number checked>
```

`--force` removes every drift tuple whatever the count; use it only when the count is too large to cap and the whole
list was checked. If the tables are what was lost, restore them ([backup runbook](./database-backup-restore.md))
instead: a forced run would remove the access the lost rows held.

### Opening the console to staff

Every IDIR sign-in to the console is granted console staff (actor `system`). Staff who aren't console admins get in
only while the `self_service` flag (console audience) is enabled for them; console admins never depend on it. A console
admin changes it in the console under Platform → Settings → Feature Flags → `self_service`:

- **Off** (as seeded): staff are refused with "SDG Console isn't open to staff right now".
- **On at 0%**: only staff given a per-person override on the flag's page get in; the others are refused and asked to
  contact a console admin. Raise the rollout percentage to let a share of staff in, or 100% for all.

A change reaches every core-api replica within the flag cache's 30 seconds, including staff already signed in, who are
sent to not-authorized on their next request. Neither message names the flag. The migration seeded the flag without a
flag-history event (no admin existed), so its history starts at the first change. Deleting `self_service` closes the
console to staff (a missing flag reads as off); creating it again with the same key, console audience, restores the
gate with its new settings. Record when staff access was opened, and to whom, in the environment's ticket.

## Cutover log

No names here: the Jira ticket holds who was granted and by whom.

| Date | Environment | Jira | Notes |
| ---- | ----------- | ---- | ----- |
