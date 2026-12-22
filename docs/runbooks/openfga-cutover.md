# OpenFGA cutover

Operator runbook for moving an environment's console admin from the Keycloak `admin` client role to OpenFGA (SDG-808,
[ADR 0002](../adr/0002-openfga-authorization.md)). Do it once per environment, in order: a PR environment first, then
TEST, then PROD. Each environment is cut over by the deploy that first includes OpenFGA; this runbook covers what a
person does before and after it. Background: [access-control](../access-control.md#roles-in-openfga),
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

## Cutover log

No names here: the Jira ticket holds who was granted and by whom.

| Date | Environment | Jira | Notes |
| ---- | ----------- | ---- | ----- |
