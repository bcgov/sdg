# Incident response

What to do when SDG's PROD service is down, degraded, losing data or may have exposed information: who leads, the
first steps, which runbook fixes which failure, and how an incident is closed and learned from. The detailed fixes are
in the other runbooks; this one routes to them.

Who: the SDG developers, who are also on call during business hours. There is no on-call rota outside business hours
yet; an incident then starts when the team is reached, and the RTO counts from there
([backup runbook](./database-backup-restore.md#rpo-and-rto)).

**Accountable owner:** _to be completed_ (by role, for example the SDG product owner). **Alternate:** _to be
completed_ (by role). The accountable owner answers for this plan and the [backup runbook](./database-backup-restore.md),
approves a restore of PROD's database ([below](#authorizing-a-prod-restore)), and keeps both reviewed
([Approval and review](#approval-and-review)); the alternate does the same when the owner can't be reached.

**Contacts:** the contact list (team, product owner, Platform Services, OCIO, Keycloak/BCSC, security) is kept in Jira,
in a comment on [SDG-784](https://citz-csbcsp.atlassian.net/browse/SDG-784), not in this repository. Check it is
current at each [exercise](#exercises).

## Severity

| Severity | Meaning                                                                                                      | Examples                                                                                     | Respond            |
| -------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------ |
| 1        | Residents or service accounts can't use SDG, data is lost or corrupted, or information may have been exposed | Portal or gateway down; database lost; secret leaked; unexpected access to `core` data       | At once, all hands |
| 2        | A part is broken or degraded, with a workaround or no data at risk                                           | Sign-in failing for some users; console down; header/footer not loading on other sites; slow | Same business day  |
| 3        | No user impact yet                                                                                           | A backup Job failed; certificate expiring soon; one replica down while the other serves      | Next business day  |

When unsure, pick the higher one. A severity can go down once the cause is known.

## Roles

One person can hold more than one role in a small incident, but name them.

- **Incident lead:** decides what to do next, keeps the timeline and closes the incident. The first developer to
  respond until they hand it over.
- **Operator:** runs the fixes (`oc`, Vault, GitHub workflows). Someone with access to the namespace and Vault; never an
  automated agent.
- **Communications:** keeps the product owner and affected partners informed (contact list) at least every hour for a
  severity 1.

### Authorizing a PROD restore

[Procedure B](./database-backup-restore.md#b-point-in-time-restore-in-place) (point-in-time restore in place) and
[procedure C](./database-backup-restore.md#c-rebuild-after-losing-the-namespace-or-its-volumes) (rebuild) replace PROD's
live database, and B discards every change after its target time. On PROD, the incident lead decides to run one, and
the accountable owner (or the alternate) approves it before the Operator starts. Record in the incident's Jira issue
who approved, when (UTC), which procedure and the restore target. The standby's automatic failover and
[procedure A](./database-backup-restore.md#a-verify-a-backup-in-a-scratch-cluster-the-run-through) (scratch cluster,
nothing touches PROD's data) need no approval. On TEST and PR environments the Operator may run B or C without it.

## First 15 minutes

1. **Open the incident.** Create a Jira issue in SDG (`Incident: <short description>`), set the severity and note the
   time it started and the time it was noticed. Every action from here goes into its comments with the time (UTC),
   so the timeline writes itself.
2. **Tell people.** The team, then the product owner (contact list). For a severity 1, Communications starts the hourly
   updates.
3. **Look before changing anything:**

   ```bash
   oc get pods -n <plate>-prod                                        # crash loops, pending pods
   oc get postgrescluster -n <plate>-prod                             # database state
   oc get events -n <plate>-prod --sort-by=.lastTimestamp | tail -30
   curl -sI https://<portal host>/ https://<gateway host>/api/v1/gateway/me   # gateway: 401 means it is up
   ```

   With observability on, Grafana's dashboards and logs show when the errors started. Check the Platform Services
   status channels (contact list) for a cluster, Keycloak or Vault outage before debugging SDG itself.

4. **Contain.** If residents could see wrong data or a half-broken service, or data is being damaged, turn
   [maintenance mode](./releases.md#maintenance-mode) on: the portal shows a placeholder and portal and gateway `/api`
   answer 503, while the console stays up for the fix.
5. **Information incident?** If personal information may have been seen, changed or lost by someone who shouldn't
   have (a leaked secret or backup key counts), it is also a B.C. government information incident: report it at once
   through the government's Information Incident process (contact list), keep evidence (logs, timeline), and don't
   delete data to "clean up". Then fix it below.

## Fixes by failure

| What happened                                           | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A release broke something                               | [Roll back](./releases.md#roll-back) to the previous tag through `release.yml`. Never `helm rollback` by hand. If a migration makes that unsafe, fix forward with a new release.                                                                                                                                                                                                                                                                                                                                                                                         |
| A deploy failed                                         | It rolls itself back; see [If the deploy fails](./releases.md#if-the-deploy-fails).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Database pod or node lost                               | PROD fails over to the standby on its own (under a minute). Check `oc get pods` shows a new primary; nothing else to do.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Bad data (broken migration, mistaken delete)            | [Point-in-time restore in place](./database-backup-restore.md#b-point-in-time-restore-in-place), to just before the damage.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Namespace or database volumes lost                      | [Rebuild after losing the namespace](./database-backup-restore.md#c-rebuild-after-losing-the-namespace-or-its-volumes), from the off-cluster repo2.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Backups failing                                         | [Checking backups](./database-backup-restore.md#checking-backups). Severity 3 unless both repos have been failing past the RPO.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A secret may be exposed                                 | Rotate it at once: [secrets rotation](./secrets-rotation.md) (sessions, Keycloak, tokens) or [backup key rotation](./database-backup-restore.md#rotation). Treat as an information incident until shown otherwise.                                                                                                                                                                                                                                                                                                                                                       |
| shared-ui header/footer broken on other sites           | [Withdrawing a release](./shared-ui-signing.md#withdrawing-a-release) or [rolling back PROD](./shared-ui-signing.md#rolling-back-prod).                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| shared-ui signing key may be exposed                    | [Key rotation and compromise](./shared-ui-signing.md#key-rotation-and-compromise).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Console reachable from outside the allowed ranges       | Check `CONSOLE_ALLOWED_RANGES` on the `prod` environment and redeploy; review console-api's logs for sign-ins from the gap.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Keycloak, BCSC, Vault, OpenShift or Object Storage down | Not ours to fix: contact the owner (contact list), turn maintenance on if residents are affected, and record their incident number.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Gold cluster unavailable (data-centre outage)           | A platform incident: SDG is down until Gold returns, and maintenance mode can't be turned on (the edge runs on Gold). Contact Platform Services, record their incident number and keep the product owner informed. Gold's fallback cluster is GoldDR, but SDG has nothing there yet, so restoring on it isn't covered by a runbook: [procedure C](./database-backup-restore.md#c-rebuild-after-losing-the-namespace-or-its-volumes) rebuilds in the same namespace on Gold. See [ADR 0002](../adr/0002-single-data-centre-recovery.md) for what exists and what doesn't. |

## Closing

1. **Check the service** as after a release ([Check PROD](./releases.md#4-check-prod)), then turn maintenance off.
2. **Close the Jira issue** with the end time, the impact (who, how long, what data) and the cause, once known.
3. **Review within five business days,** without blame, for every severity 1 and 2 and every information incident, and
   record it as below.

## Lessons-learned record

Kept in Jira: a comment on the incident's issue (or, for an exercise, on its ticket), so the record sits next to the
timeline. Use this outline:

- **Summary:** what happened, in two or three sentences.
- **Impact:** who was affected, for how long, and what data, if any.
- **Timeline (UTC):** started, noticed, contained, recovered, closed.
- **Measured:** time to recover against the RTO (1 h), data lost against the RPO (5 min).
- **What went well.**
- **What went wrong or was slow,** including the cause.
- **Actions:** each a Jira issue with an owner; for a runbook or script fix, the change that made it.

## Exercises

Rehearse recovery at least once a year and after any big change to the database, backups or deploys, and record each
run in the [restore run-through log](./database-backup-restore.md#restore-run-through-log) with a lessons-learned
record. At each exercise, also check the contact list is current. Past exercises are logged in that runbook.

## Approval and review

This plan and the [backup runbook](./database-backup-restore.md) are approved and reviewed together.

| Version | Approved by (name, role) | Date              | Next review       |
| ------- | ------------------------ | ----------------- | ----------------- |
| 1.0     | _to be completed_        | _to be completed_ | _to be completed_ |

Review both at least once a year, after any major change to the database, backups, deploys or hosting, and after
every real severity 1 incident or information incident. The accountable owner keeps them current: the SDG developers
make the changes in a pull request, and the owner approves the result, adding a row here with the new version, the
date and the next review (within a year).
