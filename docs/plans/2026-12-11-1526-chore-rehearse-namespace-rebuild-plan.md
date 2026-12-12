---
title: Rehearse Procedure C (Rebuild After Losing the Namespace) - Plan
type: chore
date: 2026-12-11
topic: rehearse-namespace-rebuild
artifact_contract: ce-unified-plan/v1
execution: operations
---

# Rehearse Procedure C (Rebuild After Losing the Namespace) - Plan

## Goal Capsule

- **Objective:** Run `docs/runbooks/database-backup-restore.md` procedure C end to end once, on a PR environment with
  backups on, and log it. That closes SDG-784's "complete recovery exercise" (ISRA RS/RC families; parent SDG-757).
  Procedure A, done 2026-12-11 on TEST and PROD, already proved repo2 restores from S3 alone. This rehearsal covers what
  A doesn't: the pgBackRest Secret rebuilt from Vault, a cluster created by the pipeline, the expected repo2 stanza
  clash, the in-place restore from repo2 (procedure B with `repoName: repo2`), the apps working on the restored data,
  and the new full backups afterwards.
- **Means:** a throwaway draft PR, never merged, whose `charts/sdg/values-pr.yaml` turns backups on for that PR alone
  (encrypted, no schedules, repo2 at a scratch prefix in TEST's bucket). Closing the PR stands in for losing the
  namespace: `pr-close.yml` uninstalls the release, PGO deletes its PVCs, and a person deletes the Secret. Reopening the
  PR is the pipeline deploy of step 2.
- **Stop Conditions:** Stop and ask before opening, closing or reopening the PR (each one deploys or uninstalls), and
  before any Vault, OpenShift or GitHub change. Agents never run the `oc`/Vault steps.
- **Ownership:** A person with dev namespace and nonprod Vault access does steps 0, 2–6 and 8. An agent may prepare the
  branch (step 1) and the log row, runbook edit and Jira lessons-learned record (step 7).

## Why a PR environment

PRs deploy the whole stack to `<plate>-dev` and are throwaway. TEST and PROD can't be torn down. A PR with backups off
(the default) proves only that a fresh release deploys, not the restore.

## Steps

`<release>` is `<repo>-<pr>`. Commands are the runbook's, with `<env>` = `dev` and `<vault path>` = `pr/pgbackrest-rehearsal`
in the `<plate>-nonprod` mount.

0. **Vault (person).** Store fresh passphrases and the S3 keys TEST uses at `pr/pgbackrest-rehearsal` (runbook
   First-time setup, step 2). Don't reuse TEST's passphrases.
1. **Branch (agent, with approval).** `chore/sdg-784-rehearse-proc-c` from `main`; in `charts/sdg/values-pr.yaml` set
   `postgres.backups`: `enabled: true`, `encryption: true`, `storage: 256Mi`, `schedules: {}` and `s3.schedules: {}`
   (no cron Jobs), `s3.endpoint`/`s3.bucket` = TEST's `PGBACKREST_S3_*` values (not secret), `s3.path:
   /sdg-784-rehearsal`. Open it as a **draft PR** titled `DO NOT MERGE: SDG-784 procedure C rehearsal`.
2. **Secret (person), as soon as the PR number is known.** Runbook First-time setup, step 3, into
   `<release>-postgres-pgbackrest` in `<plate>-dev`. PGO's pods wait for it; re-run the deploy job if Helm timed out.
3. **Seed and back up (person).** Sign in to the PR's console and register a service client (so `core` has rows), then
   take full backups of repo1 and repo2 (First-time setup, step 7) and record each `core` table's row count and md5
   (the queries `scripts/restore-check.sh` uses).
4. **Lose it.** Close the PR (uninstalls the release and its PVCs), then
   `oc delete secret <release>-postgres-pgbackrest -n <plate>-dev`. Check nothing of the release is left. **Start the
   timer.**
5. **Procedure C, as written (person).** Step 1: recreate the Secret from Vault (namespace setup already exists in dev;
   note that as not rehearsed). Step 2: reopen the PR, which deploys; confirm repo2's first backup fails on the old
   stanza and the old backups are untouched (`pgbackrest info --repo=2`). Step 3: procedure B with
   `"repoName":"repo2"`, no `--type=time`. Step 4: compare the fingerprints with step 3's, sign in to the console and
   see the service client, switch the restore off, take full backups of both repos. **Stop the timer.**
6. **Clean up (person).** Delete the S3 prefix's stanza (`pgbackrest stanza-delete --stanza=db --repo=2 --force`
   from the repo host, after `pgbackrest stop`), close the PR, delete the Secret and the Vault path, and delete the
   branch.
7. **Record (agent).** A row in the run-through log (Procedure "C (PR environment, repo2)"), the measured RTO, and
   changes to procedure C's text: "Not rehearsed yet" becomes the date and what was and wasn't covered, plus any step
   the run showed to be wrong. A lessons-learned comment on SDG-784 in the incident runbook's outline.
8. **Close SDG-784** once the contact list names are filled in.

## Risks

- **Dev namespace quota:** a PR with backups adds a repo-host pod and a 256Mi repo1 PVC. Close other PRs first if the
  deploy is short of quota.
- **The draft PR merging:** its title and draft state guard it; delete the branch in step 6.
- **Shared bucket:** the scratch prefix keeps it apart from TEST's `/sdg-test-postgres`; step 6 removes it.
- **Egress:** the PR's Postgres NetworkPolicy gets HTTPS out with repo2, as TEST's does (`charts/README.md`).
