---
title: Encrypted Off-Cluster Database Backups - Plan
type: feat
date: 2026-12-10
topic: encrypted-backups
artifact_contract: ce-unified-plan/v1
execution: code
---

# Encrypted Off-Cluster Database Backups - Plan

## Goal Capsule

- **Objective:** TEST's and PROD's Postgres has scheduled, encrypted pgBackRest backups in two places: the namespace PVC (repo1, fast restores) and OCIO Object Storage (repo2, S3, off-cluster), with point-in-time recovery, a documented RPO and RTO, and a restore runbook. This plan covers SDG-758 (ISRA PR.IP-4; parent SDG-757, Technical Go-Live Criteria), which blocks SDG-778 (ASRA C31–C32 / PR.DS-1, data at rest; a separate docs PR).
- **Means:** charts/postgres gains backup schedules, a per-repo cipher and an optional S3 repo whose credentials and cipher passphrase come from a Secret SDG doesn't render; the S3 endpoint, bucket and region are GitHub variables per environment, passed by `scripts/deploy-values.sh`. A new runbook covers setup, checks, restores, rotation and the run-through log.
- **Stop Conditions:** Stop and ask if a step would change a GitHub, OpenShift or Vault setting (setting variables, creating the Secret, running a restore), or would remove or rewrite TEST's existing pgBackRest repo.
- **Execution Profile:** One pull request, four units (U1–U4).
- **Ownership:** A person stores the S3 keys and cipher passphrase in Vault, creates the Secret in `<plate>-test` and `<plate>-prod`, sets the S3 GitHub variables, resets TEST's repo1 (it holds one unencrypted test backup), and does the restore run-through on TEST, recording its time in the runbook.

---

## Product Contract

### Requirements

- R1. Off-cluster: when S3 is configured, a second repo (`repo2`) on OCIO Object Storage receives every backup and the WAL archive. Required for PROD: its deploy fails without the S3 variables (fail closed, as `CONSOLE_ALLOWED_RANGES`).
- R2. Encrypted: every repo of a TEST or PROD release is encrypted by pgBackRest (`aes-256-cbc`, the only cipher pgBackRest offers) with a passphrase kept apart from the backups (Vault, escrow; the namespace Secret, use). The S3 bucket only ever holds ciphertext.
- R3. Scheduled: a weekly full and a daily differential backup to each repo, without anyone running them.
- R4. Point-in-time recovery to any moment in the retention window: continuous WAL archiving with `archive_timeout` 300 s.
- R5. RPO 5 minutes; RTO 1 hour during business hours for a restore from backup. Losing one database pod or node is covered in PROD by a Patroni standby (`replicas: 2`), with failover in under a minute and no restore.
- R6. PR environments are unchanged (`backups.enabled: false`); a chart user who sets none of the new values gets today's single unencrypted PVC repo with no S3 (backward compatible), and TEST/PROD turn encryption on in their values files.
- R7. A runbook (`docs/runbooks/database-backup-restore.md`) covers setup, health checks, point-in-time restore in place, rebuilding from S3, a scratch-cluster verification restore, rotation of the S3 keys and the passphrase, and a run-through log with measured RTO.

### Scope Boundaries

- No backup-failure alerting in this PR: the runbook's health check is manual; an alert on pgBackRest's last-successful-backup age is a follow-up for the observability stack.
- No Gold → GoldDR failover design; repo2 is what a rebuilt cluster restores from.
- No change to what the database holds or to application-level encryption (SDG-778 documents both).

---

## Planning Contract

### Key Technical Decisions

- **KTD1. Two repos.** repo1 stays the namespace PVC (fast, local restores; short retention, 2 fulls); repo2 is S3 with time-based retention (35 days), so the PITR window off-cluster is about a month. PGO pushes WAL to every repo.
- **KTD2. Encryption by pgBackRest, not the bucket.** `repoN-cipher-type: aes-256-cbc` in `spec.backups.pgbackrest.global`; the passphrases come from the Secret's `s3.conf` (PGO `configuration[].secret`). Client-side, so neither the PVC nor ECS ever sees plaintext, whatever the platform's storage encryption. A repo's cipher can't change once it holds backups: rotation means a new repo (runbook).
- **KTD3. One Secret SDG doesn't render.** `backups.configurationSecret` (default `<fullname>-pgbackrest`) holds `s3.conf` with `repo1-cipher-pass`, `repo2-cipher-pass`, `repo2-s3-key`, `repo2-s3-key-secret`. Vault (the team's Vault namespace, mount `<plate>-nonprod` path `test/pgbackrest` for TEST, mount `<plate>-prod` path `pgbackrest` for PROD) is the record and the escrow copy; a person copies it into the Secret once (runbook). Charts never hold secrets, and the Vault Agent injector can't feed PGO.
- **KTD4. Non-secret S3 settings are GitHub variables.** `PGBACKREST_S3_ENDPOINT`, `PGBACKREST_S3_BUCKET`, `PGBACKREST_S3_REGION` (default `us-east-1`; ECS ignores it), `PGBACKREST_S3_PATH` (default `/<release>`, so environments sharing a bucket don't collide), path-style URIs always (ECS). `scripts/deploy-values.sh` validates them and emits `postgres.backups.s3`; `scripts/setup-environments.sh` reports them missing for `prod` (check only).
- **KTD5. Schedules in UTC, off-peak Pacific.** repo1: full Sunday 09:00 UTC, differential Monday–Saturday 09:00 UTC (01:00/02:00 Pacific), from `backups.schedules`; repo2 an hour later (`backups.s3.schedules`), because pgBackRest backs up one repo of a stanza at a time.
- **KTD6. Egress only when S3 is on.** The Postgres NetworkPolicy adds `common.externalEgressRule` (TCP 443 outside private ranges, overridable per chart) only when `backups.s3` is set. Risk: if the ECS endpoint resolves into a private range, the default rule won't match; verify its address before TEST relies on it and set `postgres.networkPolicy.externalEgress` if so.
- **KTD7. PROD gets a standby.** `values-prod.yaml`: `postgres.instances.replicas: 2`. Costs one more Postgres pod and data PVC in `<plate>-prod`; check the namespace's PVC quota before the first PROD deploy.

---

## Implementation Units

### U1. charts/postgres

- `values.yaml`: `backups.encryption` (false by default; TEST and PROD true), `backups.configurationSecret`, `backups.schedules`, `backups.s3` (`endpoint`, `bucket`, `region`, `path`, `retentionDays`), `parameters.archive_timeout`.
- `templates/postgrescluster.yaml`: cipher types, `configuration` secret, `schedules` on each repo, repo2 when S3 is set; fail rendering when encryption or S3 is on without the pieces it needs.
- `templates/networkpolicy.yaml`: external egress when S3 is set (KTD6).
- `tests/postgres_test.yaml`, `tests/egress_test.yaml`, snapshots.

### U2. charts/sdg and deploy inputs

- `values-test.yaml`, `values-prod.yaml`: encryption on; PROD replicas 2 (KTD7).
- `scripts/deploy-values.sh` (+ `deploy-values.test.sh`), `scripts/charts-test.sh`, `.github/workflows/reusable-deploy.yml`, `scripts/setup-environments.sh` (KTD4).

### U3. Runbook

- `docs/runbooks/database-backup-restore.md` (R7), linked from `DEVELOPER.md` and `charts/README.md`.

### U4. Docs

- `AGENTS.md`, `charts/README.md`, `DEVELOPER.md` (variables table, Vault paths), `docs/architecture.md` (the deployment diagram's backup label).

---

## Verification Contract

- `pnpm test:charts`, `scripts/deploy-values.test.sh`
- `pnpm lint`, `pnpm format:check`
- `helm template` of TEST and PROD with S3 set: the PostgresCluster's `backups` block is what the runbook describes.
- After merge-ready, by a person: Secret and variables in place, TEST's repo1 reset, the first scheduled or manual backup in both repos (`pgbackrest info`), and the scratch-cluster restore run-through, logged with its measured RTO.

## Definition of Done

All of the above pass (or are reported as not runnable), a PROD deploy without the S3 variables fails (tested), and the runbook names every step a person takes, with the RPO and RTO it commits to.
