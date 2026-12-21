# Access review

The quarterly review of who holds privileged access to SDG, across every system in the
[privileged access inventory](../privileged-access.md). Covers ISRA PR.AC-1 and PR.AC-4 (SDG-761) and SDG-764's review
cadence. It replaces the narrower backup-key review that used to be in the [secrets runbook](./secrets-rotation.md).

**Holder lists go in Jira, never in this repository.** The review's record (each holder, owner, justification, date
granted and date last reviewed) is the review's Jira ticket. The [log](#review-log) below keeps only the date, the
ticket key and the outcome.

Who: the review owner named in SDG-764, or an SDG team member they delegate to, with namespace access, a BC Gov SSO team role on SDG's integrations and repository admin. Never
an automated agent: the review reads, and may change, access in OpenShift, GitHub and BC Gov SSO.

## When

- **Quarterly**, in the first sprint of January, April, July and October.
- **When someone leaves the team** or changes role: steps for that person only, the same day.
- After an incident that used a [break-glass account](../privileged-access.md#break-glass-accounts).

## Steps

1. **Open the review ticket** in the SDG project ("Access review YYYY-Qn"), linked to SDG-764. Copy last review's holder
   table from its ticket as the starting point.

2. **Collect each system's holders** into the ticket, per environment (`<plate>-dev`, `-test`, `-prod`, `-tools`):

   | System                               | How to list the holders                                                                                                                                                                       |
   | :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Console admin                        | BC Gov SSO request app → the console integration → Roles → `admin` → users, for each environment                                                                                              |
   | SSO team admins and members          | BC Gov SSO request app → the team behind SDG's integrations → members                                                                                                                         |
   | Grafana roles                        | BC Gov SSO request app → the Grafana integration → Roles → `admin`, `editor`                                                                                                                  |
   | Partner service accounts             | console-web → Service accounts, in each environment: every registered client, enabled or not                                                                                                  |
   | Product Registry                     | The Product Registry entry for `<plate>`: its admins                                                                                                                                          |
   | Namespace rolebindings               | `oc get rolebindings -n <plate>-<env> -o wide`: expect the Registry admins, `github-actions`, `shared-ui-resign` (PROD), the Alloy discovery role (with observability) and PGO's own accounts |
   | Repository admin, maintain and write | `gh api repos/<owner>/<repo>/collaborators --paginate --jq '.[] \| [.login, .role_name] \| @tsv'` and `gh api repos/<owner>/<repo>/teams --jq '.[] \| [.slug, .permission] \| @tsv'`          |
   | PROD reviewers                       | `scripts/setup-environments.sh --plate <plate>` (no `--apply`): the "environment prod reviewers" line                                                                                         |
   | Sysdig team managers                 | `oc get sysdigteam -n <plate>-tools -o yaml`: users with `ROLE_TEAM_MANAGER`                                                                                                                  |
   | shared-ui backup key custodian       | Confirm with the custodian that the offline key is still held as the [signing runbook](./shared-ui-signing.md) describes                                                                      |
   | E2E test login                       | The test account behind `PLAYWRIGHT_CLIENT_USERNAME`: confirm it is still a test identity and which client roles it holds                                                                     |

3. **Check every entry** against the inventory: it has an owner and a justification, the person or account still needs
   it, and its level is the least that does the job. Fill in the date last reviewed for each. Repository admins and maintainers also hold the Postgres
   superuser through `OC_TOKEN`: list them under it too.

4. **Act on what doesn't pass:**
   - Remove access that is no longer needed, in the system that grants it.
   - Open a follow-up ticket for anything with no owner or no justification, linked to the review ticket.
   - Rotate every secret a removed person could read ([secrets runbook](./secrets-rotation.md), the
     [backup runbook](./database-backup-restore.md#rotation)).

5. **Backup keys.** Reading a backup needs its passphrase and, for repo2, the S3 keys, which live only in Vault and the
   namespace Secret `<release>-postgres-pgbackrest`. Confirm from steps 2 and 4 that only the Registry admins and the
   `github-actions` service account can read either in `<plate>-prod`.

6. **Inventory and register.** Update [`privileged-access.md`](../privileged-access.md) if a role, account or system
   was added or removed, and repeat the [asset register's reconciliation](../asset-register.md#keeping-it-current).

7. **Sign-off and record.** The sign-off named in SDG-764 signs off the review ticket. Add a line to the log below in a PR.

## Review log

No names here: the ticket holds who did the review and what it found.

| Date       | Jira    | Outcome                                                                                                                                                              |
| ---------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-15 | SDG-764 | Baseline holder list recorded. Removed an unused deploy service account and a duplicate `edit` binding; set two PROD reviewers; reduced two people to `view` in PROD |
