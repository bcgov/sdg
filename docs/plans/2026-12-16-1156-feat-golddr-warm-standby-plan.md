---
title: GoldDR Warm Standby - Plan
type: feat
date: 2026-12-16
deepened: 2026-12-16
topic: golddr-warm-standby
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# GoldDR Warm Standby - Plan

## Goal Capsule

- **Objective:** If Gold's data centre goes down, SDG PROD comes back on GoldDR within minutes of an approved workflow run, losing at most the seconds of writes not yet replicated, and returns to Gold the same way once Gold is healthy. This plan covers SDG-801 (parent SDG-781, ISRA PR.IP-9/10; epic SDG-757, Technical Go-Live Criteria).
- **Means:** a Crunchy PGO standby on GoldDR that streams from Gold over a Platform Services cross-cluster TCP route, kept current by every release, with an active-site marker outside both clusters that deploys, the fence and the promote and failback workflows all read (KTD1, KTD2, KTD3).
- **Authority:** Product Contract requirements, then Key Technical Decisions, then units. AGENTS.md conventions bind every unit. Session-settled decisions are not reopened.
- **Stop conditions:**
  - Stop and ask before any step changes a GitHub, OpenShift, Vault or Keycloak setting, or runs a workflow against TEST or PROD. Setup scripts run only without `--apply`.
  - Stop and ask before anything outside the promote and failback workflows deletes or rewrites a TEST or PROD PostgresCluster, PVC or repo2 path.
  - Stop and report if Platform Services or OCIO answer Q1 by saying a service promotion depends on is hosted only in Kamloops: GoldDR could then not recover a Gold-wide loss, and the user decides what follows.
- **Execution profile:** Deep. U1 lands in the open PR #162 before it merges. U2–U13 ship as one pull request; everything in it is off until a person configures the GoldDR environments, so merging changes nothing for TEST or PROD. U14 is the TEST rehearsal, run by a person after merge.
- **Ownership:** An agent builds U1–U13 and their tests. A person answers the open questions with Platform Services and OCIO, creates the CA and Secrets from Vault, creates the GitHub environments and variables (setup scripts with `--apply`), registers the Keycloak redirect URIs, runs the U14 rehearsal, and enables PROD.

---

## Product Contract

### Summary

SDG runs a second, read-only copy of PROD on GoldDR that follows Gold's database within seconds. Every release updates it. When Gold is lost, a person approves one workflow run that promotes GoldDR and moves residents to its URLs; a matching run moves PROD back when Gold is healthy. Gold cannot come back as a second primary, because a marker outside both data centres records which site is active. TEST gets the same pair, and the whole cycle is rehearsed there before PROD is turned on.

### Problem Frame

Every SDG environment runs on Gold, in one Kamloops data centre. Inside Gold, PROD survives the loss of a pod or node (Patroni standby) and of its data or namespace (restore from the off-cluster backups in repo2). A Gold-wide outage takes SDG down with nothing to recover onto; ADR 0002 on PR #162 records that no recovery time is promised for that case.

GoldDR is Gold's fallback cluster in Calgary. As of 2026-12-16 the `d62e77` namespaces exist there, empty, with the same quota as Gold. SDG-781 needs a recovery procedure, ownership, invocation criteria and exercise evidence for ISRA PR.IP-9/10, and a whole-Gold outage is the gap in that evidence.

### Requirements

**Recovery**

- R1. When Gold is unavailable, a person brings PROD up on GoldDR with one approved workflow run, and residents can use it within minutes of approval at the GoldDR URLs.
- R2. Data lost at failover is bounded by replication lag: seconds while streaming, at most `archive_timeout` (300 s) when streaming had already fallen back to repo2.
- R3. Failover never leaves two writable primaries: after a promotion, Gold stays fenced even if it comes back unattended.
- R4. A person moves PROD back to Gold with one approved workflow run, losing nothing in the switchover. Anything Gold committed that never reached GoldDR stays recoverable and is reported before Gold is rebuilt.
- R5. Promote and failback runs refuse to start when a precondition fails, saying which, and each run can be resumed or aborted at every step.

**Steady state**

- R6. Every release keeps the standby site on the same images as the active site, with no manual step; a failed standby deploy alerts and doesn't fail the active site's deploy.
- R7. While Gold is active, GoldDR serves no resident traffic: its portal and gateway answer with the maintenance placeholder and its APIs don't run.
- R8. Releases and merges keep deploying correctly whichever site is active, including while the other site is down.

**Detection**

- R9. The team is alerted when Gold has been down long enough to consider promotion. A planned maintenance placeholder or one failed probe doesn't alert.
- R10. The team is alerted when the standby falls behind or stops streaming.
- R11. While GoldDR is active, a check posts "ready to fail back" once Gold has been healthy for 24 hours.

**Rehearsal and record**

- R12. TEST has its own GoldDR pair. Promotion and failback are rehearsed on it end to end, with RPO and RTO measured and logged, before PROD is enabled.
- R13. ADR 0002, the runbooks and the reference docs describe the warm standby, the marker, and what holds until PROD is enabled.

### Key Decisions

- **A warm standby that streams from Gold.** (session-settled: user-directed — chosen over a pilot light restored from repo2 and over a standby replaying repo2: both lose up to 5 minutes of writes.) Governs R1, R2.
- **Promotion is a person's decision, made with one approved run.** (session-settled: user-approved — chosen over automatic failover, which needs a third-site witness, cross-cluster controllers and Gold-side self-fencing.) An outage probe alerts; it never promotes. Governs R1, R9.
- **Failback is a scheduled readiness check plus one approved run.** (session-settled: user-approved — chosen over fully automatic failback: Gold can look healthy while Platform Services is still recovering it.) Governs R4, R11.
- **An active-site marker outside both clusters fences Gold.** (session-settled: user-directed — chosen over fencing by procedure only, which leaves a window where Gold returning unattended takes writes on its own URLs.) Governs R3.
- **No vanity host or GSLB in this work.** (session-settled: user-approved — chosen over including the vanity host, GSLB request and two-cluster certificates; failover moves residents to the `apps.golddr` URLs.) Governs R1.
- **ADR 0002 is rewritten in place.** (session-settled: user-directed — chosen over a new ADR superseding it: 0002 is still Proposed and unmerged, and the repo's ADR README treats Proposed as not binding.) Governs R13.
- **TEST gets its own GoldDR pair, and this work ends when the TEST rehearsal passes; a PROD drill is scheduled separately.** (session-settled: user-approved — confirmed in the scoping summary.) Governs R12.
- **While a site is the standby, its APIs don't run.** (session-settled: user-approved — confirmed in the scoping summary; the standby is read-only and the BFFs write sessions.) Governs R7.

### Success Criteria

- The U14 rehearsal on TEST logs a failover RPO measured in seconds, an RTO in minutes from approval, and a failback with no lost writes.
- PROD's GoldDR standby reports `streaming` in the lag check for a full day after it is enabled.

### Scope Boundaries

- Only the portal, console and gateway hosts on SDG's own release move at failover. Partner sites that load the shared header and footer, and gateway callers, keep pointing at Gold until they switch; the docs publish the GoldDR hosts so partners can allow them ahead of time.
- GoldDR runs one database instance (no in-cluster standby) while it is active; the backup runbook states the reduced protection for that period.
- **Considered and not built:**
  - Synchronous replication to GoldDR: Patroni standby clusters replicate asynchronously only, and forcing it would stop Gold's writes whenever the link drops. Revisit only if R2's seconds become unacceptable.
  - A replication slot on Gold: it would hold WAL on Gold's 320Mi data volume during a link outage and could fill it. The standby falls back to repo2 instead.
  - Separate S3 credentials per cluster: OCIO's support for per-user bucket access is unverified, and a new repo2 generation at each promotion (KTD6) closes the same gap. Revisit if OCIO confirms per-user access.
  - Sysdig alerts for GoldDR: the existing templates match only the namespace, which is the same on both clusters, so they would overwrite Gold's alerts and fire on scaled-down pods. The scheduled checks in U10 cover GoldDR.
  - A log-rotation CronJob for pgBackRest's archive-get log on the standby (PGO #4142): the standby logs at `warn` first, and the lag check reports its volume use. Revisit if that use grows.

#### Deferred to Follow-Up Work

- A vanity host behind GSLB, with certificates kept on both clusters, so failover needs no URL change.
- A PROD failover and failback drill after launch, under the yearly exercise rule in `docs/runbooks/incident-response.md`.
- Automatic failover, which needs a third-site witness: revisit with the GSLB work.

### Open Questions

These gate enabling PROD (U14 and after), not the build.

- Q1. Do Vault, Artifactory (`artifacts.developer.gov.bc.ca`), Keycloak's loginproxy and BCSC, and OCIO Object Storage keep serving GoldDR while Kamloops is down? Ask Platform Services and OCIO. If any doesn't, promotion can't complete (stop condition).
- Q2. Do Platform Services approve a `CrossCluster` TransportServerClaim carrying Postgres replication? Is `100.64.0.0/16` the range F5 traffic arrives from with `externalTrafficPolicy: Cluster` (KTD5)? Can the claim's virtual server admit only the peer cluster's egress addresses? That is required before PROD is enabled; if Platform Services can't, the requester accepts connection-slot exhaustion from SPAN-BC as a residual in ADR 0002.
- Q3. Is Vault's `auth/k8s-golddr` mount bound to the `d62e77-prod` and `d62e77-nonprod` roles and the `d62e77-vault` service account?
- Q4. Which PGO version runs on Gold and on GoldDR? The project account can't read it; the images suggest 5.7.9 or 5.7.10. Both must match, and PGO #4567 (`standby.signal` surviving a restart) must not affect it.
- Q5. Is GoldDR's router address inside the edge's `trusted_proxies` private ranges, so `CONSOLE_ALLOWED_RANGES` sees the real client address there?
- Q6. Who are the required reviewers for `prod-failover`, and who may create or move `v*` tags? The accountable owner and alternate from PR #162; their names live in Jira, never in the repository.
- Q7. R3 can't be fully met without a third-site witness, which was ruled out. A Gold that residents can still reach, but that neither GitHub nor GoldDR can reach, isn't fenced by the marker or detected by the preflight. Its writes diverge until failback reports and preserves them (KTD13). Recommended: accept this residual and state it in ADR 0002. The requester decides.

### Sources

- PGO disaster recovery and standby clusters: <https://access.crunchydata.com/documentation/postgres-operator/latest/architecture/disaster-recovery> and the DR tutorial <https://access.crunchydata.com/documentation/postgres-operator/latest/tutorials/backups-disaster-recovery/disaster-recovery>.
- PGO custom TLS and its rotation (5.7): <https://access.crunchydata.com/documentation/postgres-operator/5.7/tutorials/day-two/customize-cluster#customize-tls>.
- PGO source v5.7.9, `internal/patroni/config.go` (replication uses `sslmode=verify-ca`, no slots) and `internal/pgbackrest/postgres.go` (archive-push to every repo): <https://github.com/CrunchyData/postgres-operator/tree/v5.7.9>.
- Patroni multi-data-centre HA and standby clusters: <https://patroni.readthedocs.io/en/latest/ha_multi_dc.html>, <https://patroni.readthedocs.io/en/latest/standby_cluster.html>.
- BC Gov TCP connectivity and TransportServerClaim: <https://github.com/bcgov/platform-developer-docs/blob/main/src/docs/platform-architecture-reference/set-up-tcp-connectivity-on-private-cloud-openshift-platform.md>.
- Prior art: `bcgov/moh-pidp` (streaming both ways through one Gold-side claim) <https://github.com/bcgov/moh-pidp/tree/main/infra/patroni-gold-golddr>; `bcgov/DriveBC.ca` (PGO repo standby and its failover workflow) <https://github.com/bcgov/DriveBC.ca/blob/main/.github/workflows/crunchy-dr-failover.yaml>.
- Repo: `docs/runbooks/database-backup-restore.md` (procedure C's password reset; the Secret from Vault pattern), `scripts/restore-check.sh` (fingerprint and `oc exec` helpers), `.github/workflows/reusable-deploy.yml` (the pgBackRest Secret guard before Helm).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The marker is one signed JSON file per target on a protected `dr-state` branch of `bcgov/sdg`, and only the approved promote and failback runs write it.**
  - **Contents:** the target (`test` or `prod`), the active site, the repo2 generation, a sequence number that rises on every write, and the step of any promote or failback run in progress, signed with a key held only in `<target>-failover`. It reuses the shared-ui manifest signing scheme; the public key ships in chart values.
  - **Writing:** the runs push with a deploy key held only in that environment; a `dr-state` ruleset blocks every other update, force-push and deletion (U9). A one-time `init` action of the promote workflow writes each target's first marker (Gold active, generation 1) and refuses when one exists. A ruleset's deploy-key bypass covers every deploy key on the repository, so the per-target signature, not the ruleset, keeps TEST's key from writing PROD's marker. Free text such as an override reason never enters the file; the run summary records it.
  - **Reading:** pods read it from `raw.githubusercontent.com` without credentials, accepting its cache of about 5 minutes. Workflows read the branch head through the GitHub API.
  - **Invalid markers:** a marker that fails its signature, names another target, doesn't parse, or carries a lower sequence than one already accepted counts as unreadable. The agent keeps the highest sequence it has accepted, and workflows reject a branch head whose sequence isn't greater than its parent's, so an old signed marker can't be replayed.
  - **Why here:** it lives outside both data centres and needs no new secret in a pod.
  - **Rejected locations:** an object in the OCIO bucket (API pods would need S3 credentials, and its data centre is unknown); ConfigMaps on each cluster (an unreachable Gold can't be written); GitHub variables (the workflow token can't write them); an unsigned file writable by the release workflows (any repo writer could fence PROD or un-fence Gold).

  Instantiates the marker Key Decision; governs R3, R5, R8. (session-settled: user-directed — the marker chosen over procedure-only fencing; its location and protection are this plan's choice.)

- KTD2. **A site's role and repo2 generation come from the marker, never from a static overlay, and ordinary deploys can't change either.**
  - `scripts/deploy-values.sh` gains `SITE` (`gold` or `golddr`) and `ROLE` (`primary` or `standby`). `ENVIRONMENT` stays `test` or `prod`, so its prod-only branches keep working.
  - `ROLE` drives the PostgresCluster's `standby` block, the replica counts of the APIs, portal-web and console-web, and the edge's maintenance mode.
  - Before Helm, a guard compares the live PostgresCluster with `ROLE` and the marker's generation. An absent `standby` field counts as primary, and a missing PostgresCluster passes. It stops on a role or `repo2-path` mismatch, or when it can't read the live state.
  - Only promote and failback change a role. They patch the PostgresCluster first, then deploy without `--rollback-on-failure`, so a Helm rollback can't demote a promoted database.
  - The existing pending-release recovery also stops instead of rolling back across a role change.

  Governs R5, R8.

- KTD3. **Replication runs through one Gold-side TransportServerClaim, usable in both directions.**
  - Each site renders a team-owned NodePort Service, `<release>-postgres-xc`, with `externalTrafficPolicy: Cluster`. It selects the PostgresCluster's leader (`role=master`, which a standby leader carries too) and outlives a PostgresCluster rebuild.
  - Only Gold renders the claim (`overrideServicePort: true`, TCP monitor). Porter then gives GoldDR a `<release>-postgres-xc-gold` Service and Gold a `<release>-postgres-xc-golddr` Service, so failback can stream as well.
  - A standby sets `standby.host` to the peer Service, port 5432, with `repoName: repo2` as its fallback. There is no replication slot (Scope Boundaries).
  - NetworkPolicy admits port 5432 from the platform's `policy-group: ingress` namespaces on both sites. It allows egress to the peer's F5 address and port, which are deploy variables set once the claim exists.

  Governs R2.

- KTD4. **Postgres TLS moves to certificates from a CA per target, on Gold first.**
  - **Certificates:** a person creates TEST's and PROD's CAs separately, then each target's server certificate (SANs for the cluster's primary and replica Service names) and replication certificate (CN `_crunchyrepl`), both with a bounded lifetime.
  - **Custody:** a CA's private key is never in a Vault path a namespace role can read, and never in a Secret. Its custody is recorded in the asset register.
  - **Secrets:** they hold only `ca.crt`, `tls.crt` and `tls.key`, created from Vault in each namespace as the pgBackRest Secret is.
  - **No F5 SANs:** PGO checks replication certificates with `verify-ca`, so the F5 address isn't in any SAN.
  - **The switch on Gold:** `ca.crt` carries both the new CA and PGO's current root, so in-cluster replication and the APIs keep verifying through the rolling restart. A restarted replica's new replication certificate is accepted only after the switchover, so the switch runs in a quiet window and ends with both members streaming. A content-only update then drops the old root without a restart. The APIs' `database.caSecretName` follows the custom Secret in the same change.
  - **Enabling it:** per environment, with `POSTGRES_CUSTOM_TLS=true`, before DR is enabled. The deploy stops when that's set and either Secret is missing.

  Governs R2.

- KTD5. **Postgres refuses every login arriving through the F5 except replication with a certificate.** The claim exposes Postgres to the whole SPAN-BC network.
  - Setting `pg_hba` replaces PGO's default rules. The list is PGO's mandatory rules (the `_crunchyrepl` certificate rule first), then a reject for other connections from `100.64.0.0/16` (Q2), the range `externalTrafficPolicy: Cluster` translates F5 traffic into, then PGO's default `hostssl all all all md5`.
  - `authentication_timeout` drops to 10 s, which shortens how long an unauthenticated connection holds a slot. Only a source restriction on the F5 (Q2) stops SPAN-BC hosts exhausting slots.
  - Both render only when DR is enabled for the target.
  - U14 proves the rejection from a SPAN-BC host outside both clusters, because other node-originated traffic could share that range.

  Governs R3.

- KTD6. **Each promotion starts a new repo2 generation before the database becomes writable.** Today's path `/<release>-postgres` is generation 1. A run moves the site it promotes to `/<release>-postgres-g<N+1>` in this order:
  1. The standby replays everything in generation N.
  2. While the cluster is still a standby, its `repo2-path` is patched to N+1 and the change is confirmed in the database container's pgBackRest config.
  3. The cluster is promoted.
  4. Stanza-create and a full backup run on N+1.

  No write from the new timeline ever lands in generation N. An unfenced old primary can't touch the new primary's history, and anything it alone committed stays recoverable from N (R4). Frozen generations are kept until a person expires them after a successful failback and the retention period. `scripts/restore-check.sh` and the runbooks read the generation from the marker. Governs R3, R4.

- KTD7. **The fence has two layers, both reading the marker, and a run suspends a site's fence before promoting it.**
  - **Gate:** a `dr-gate` initContainer on core-api, portal-api and console-api waits until the marker names its own site. It fails closed and retries with capped backoff and jitter, so a pod never starts against the wrong database; it renders only when DR is enabled for the target. It first reads the last verified marker the agent wrote into its status ConfigMap, mounted as an optional volume, and accepts it after re-verifying when it names its own site and is under 10 minutes old; otherwise it fetches from GitHub. gateway-api has no database and is covered through core-api.
  - **Agent:** a `dr-agent` CronJob on each site runs every minute with `concurrencyPolicy: Forbid`.
    - When the marker positively names the other site and the local PostgresCluster isn't a standby, it sets `spec.shutdown: true`, scales the APIs to zero and switches the edge to maintenance. It does nothing when the marker is unreadable.
    - It also writes a status ConfigMap: the last marker it verified and when, the local Patroni state and WAL positions, and on GoldDR whether Gold's public portal URL answers with the app from inside GoldDR's network.
  - **RBAC:** the agent's ServiceAccount and Role come from `scripts/setup-openshift.sh`, since charts never create RBAC. The Role names its PostgresCluster, Deployments and ConfigMap.
  - **Suspension:** before a run patches a site to primary, it suspends that site's agent and waits for any running Job. It un-suspends the agent once the marker URL, read from inside that cluster, has shown the new site for longer than the cache lifetime. The chart never renders `suspend`.

  Governs R3.

- KTD8. **Deploys go to the active site first, then the standby.**
  - `release.yml` and `merge.yml` read the marker. The active site's deploy is required, as today.
  - The standby site's deploy runs after it, pinned to the digests the active site's run deployed, and doesn't fail the workflow; a failure notifies.
  - A site whose GitHub environment isn't configured is skipped, the way `cert-keeper.yml` skips without `ROUTE_HOST`, which keeps this PR safe to merge. An unreachable standby site is skipped with a warning.
  - Deploys never write the marker. While DR isn't enabled for a target, an absent marker resolves to Gold active at generation 1.
  - Each successful deploy uploads a `deployed-images-<target>` artifact (`-golddr` suffix on GoldDR). The standby leg and promote take their digests from it: merge runs for TEST, release runs for PROD.
  - For PROD, `release.yml` runs an approval job in the `prod` environment before either site's leg, whichever site is active.
  - The shared-ui record artifact keeps its name on Gold and gets a `-golddr` suffix on GoldDR. `scripts/shared-ui-manifest.sh record` learns the site.

  Governs R6, R8.

- KTD9. **GoldDR gets its own GitHub environments, every new environment has an explicit deployment policy, and setup scripts become cluster-aware.**
  - `test-dr` and `prod-dr` hold GoldDR's deploy credentials: environment-level `OC_SERVER`, `OC_NAMESPACE`, `OC_TOKEN` and the peer F5 variables. They also hold their counterparts' deploy variables and secrets (Keycloak, Vault paths, console ranges, pgBackRest S3, maintenance mode, `DR_ENABLED`, `POSTGRES_CUSTOM_TLS`, the shared-ui signing key and key ID). They have no reviewers, because every path that uses them waits on the release's approval job (KTD8), and they take their counterparts' ref policies. Gold's `test` and `prod` environments get the peer variables too (GoldDR's F5 address), for failback.
  - That reasoning holds only with a `v*` tag ruleset limiting who can create or move release tags. `scripts/setup-github.sh` adds it, and a person applies it.
  - `test-failover` and `prod-failover` hold both clusters' deploy tokens, the marker deploy key and the marker signing key for promote and failback. Both are main only, and `prod-failover` requires a reviewer (Q6).
  - `test-dr-monitor` and `prod-dr-monitor` hold narrow `dr-monitor` tokens for both clusters: `get` on the agent's status ConfigMap and the PostgresCluster, nothing else. `prod-dr-resign` holds GoldDR's narrow re-sign token. All three are main only.
  - `scripts/setup-environments.sh` gains `--cluster gold|golddr` and never writes the repository-level `OC_SERVER` when run against GoldDR.

  Governs R1, R8.

- KTD10. **Detection runs as scheduled GitHub workflows, not a metrics stack.** PROD has no observability stack and the PGO exporter isn't enabled.
  - **Lag check,** every 15 minutes: reads both sites' agent status ConfigMaps, compares the primary's WAL position with the standby's replay position, and checks that the standby is streaming. It alerts when two consecutive runs find the standby more than 32MB behind, or not streaming for 30 minutes. It stays quiet while a Merge-group or failover run is active.
  - **Outage probe,** every 10 minutes from GitHub's runners, with no token: Gold's portal edge, the portal API's health endpoint and Gold's OpenShift API, each reported separately. The maintenance placeholder counts as up. It alerts when every probe over at least 15 minutes failed.
  - **Ready-to-fail-back check,** hourly, silent unless the marker names GoldDR. It posts once the last 24 hourly runs all found Gold healthy, read from the workflow's own run history.
  - All three notify through `bcgov/actions/workflow-notifier`, as `shared-ui-resign.yml` does.

  Governs R9, R10, R11.

- KTD11. **Promotion is one idempotent workflow whose state lives in the marker.**
  - **Preflight**, which reports every failed precondition:
    - The marker names Gold active and no run is in progress.
    - Gold's public URLs don't serve the app, neither from GitHub's runners nor from inside GoldDR (the agent's status). Override only with a stated reason, recorded in the run summary.
    - Vault, the image registries, the Keycloak redirect URIs (an `authorize` request) and OCIO answer from GoldDR.
    - The active site's last `deployed-images` artifact gives its digests.
    - It reports the database's latest applied migration against that release, for the approver.
  - **Catching up with Gold:**
    - **Gold reachable:** maintenance on and APIs at zero on Gold, `pg_switch_wal()`, then wait until GoldDR has replayed past that position before shutting Gold down. RPO 0. Gold counts as reachable only when `pg_switch_wal()` returns within 1 minute and GoldDR replays past it within 5; otherwise the run keeps the fence it applied and continues on the unreachable branch.
    - **Gold unreachable:** wait until GoldDR has replayed the newest WAL in generation N and held there for two archive-get polls, then record the estimated loss window from Gold's last successful probe. It refuses only when generation N can't be read.
  - **Then** it flips the marker, suspends GoldDR's agent and promotes (sequence in High-Level Technical Design).
  - **Abort and resume:** before the database patch, `abort` restores GoldDR's `repo2-path` if the run changed it, suspends Gold's agent, restores the marker, and un-fences Gold if this run fenced it; Gold's agent is un-suspended under KTD7's rule. After the patch, the run only moves forward with `resume`.
  - **Concurrency:** promote and failback use their own `dr-<target>` group. A run records its step in the marker first, then waits, up to the deploy timeout, for any running Merge-group run; the release and merge init steps stop while the marker records a run in progress.

  Governs R1, R2, R3, R5.

- KTD12. **After either promotion, the APIs log in through PGO's own password reconcile.** On its first writable reconcile PGO sets each role's password from the local `-pguser-*` Secrets. The workflow waits for that reconcile, tests a login with each app's Secret, and blanks `password` and `verifier` only for a Secret that fails, as procedure C does. Then it restarts the APIs. Governs R1, R4.
- KTD13. **Failback archives Gold's tail, rebuilds Gold as a standby of GoldDR, and switches over with every writer stopped.**
  - **Gold's tail first:** with Gold's agent suspended, its APIs at zero and its edge in maintenance, the run starts Gold's database, runs `pg_switch_wal()` and waits until generation N holds that segment.
  - **The approval summary** reports Gold's end position against the fork point from GoldDR's timeline history, in bytes, so the approver knows what only Gold held and can recover it from generation N (procedure A). If Gold can't start or archive, failback stops unless an override reason is recorded.
  - **Override path:** if Gold can't start or archive and an override reason is recorded, the run detaches Gold's former leader data PVC (owner reference and PGO labels removed, labelled with the run and generation) so the rebuild keeps it, and the summary names it.
  - **Rebuild:** Gold's PostgresCluster is deleted (generation N stays) and redeployed as a standby following `<release>-postgres-xc-golddr`, with GoldDR's generation as fallback.
  - **Switchover:** GoldDR's three APIs go to zero, the run captures GoldDR's position after `pg_switch_wal()`, shuts GoldDR down, and checks that Gold received past it before flipping the marker and promoting Gold.
  - **Gold's generation:** Gold's promotion starts a new generation, one past GoldDR's, in KTD6's order.
  - **Abort and resume:** the point of no return is Gold's promotion. Until then `abort` restores GoldDR as primary, suspending GoldDR's agent first and un-suspending it under KTD7's rule; after it, the run only moves forward.

  Governs R4, R5.

- KTD14. **A standby is sized for the quota and its own quirks.**
  - `replicas: 1`, the same storage as Gold, and no backup schedules (PGO suspends them on a standby anyway).
  - `archive-get-queue-max` 32MiB, since the default 128MiB is a large share of 320Mi, and `log-level-file: warn`.
  - Both clusters' namespaces have 5Gi of `requests.storage` (checked with `oc` on 2026-12-16). The values files' "1Gi quota" comments are stale and get corrected.
  - shared-ui keeps running on a standby, so the edge still serves `/shared-ui/*` and the re-signer's live check passes.

  Governs R7.

### High-Level Technical Design

Components across the two sites and GitHub:

```mermaid
flowchart TB
  subgraph GH[GitHub, outside both data centres]
    M[dr-state branch: active-site marker]
    W[Workflows: release, merge, checks]
    PF[Promote and failback runs]
  end
  subgraph G[Gold, Kamloops]
    GE[edge, shared-ui]
    GA[core, portal, console APIs + dr-gate]
    GP[(PostgresCluster)]
    GX[postgres-xc NodePort]
    TSC[TransportServerClaim]
    GF[dr-agent CronJob: fence, status]
  end
  subgraph D[GoldDR, Calgary]
    DE[edge in maintenance, shared-ui]
    DA[APIs at 0 + dr-gate]
    DP[(PostgresCluster standby)]
    DX[postgres-xc NodePort]
    DF[dr-agent CronJob: fence, status]
  end
  R2[(OCIO Object Storage: repo2 generations)]
  TSC --> GX
  GX --> GP
  DP -- streams via postgres-xc-gold --> GX
  DP -. fallback archive-get .-> R2
  GP -- archive-push --> R2
  PF -- signed writes --> M
  W -. reads .-> M
  PF -- patch, exec --> G
  PF -- patch, exec --> D
  GA -. reads at start .-> M
  DA -. reads at start .-> M
  GF -. reads .-> M
  DF -. reads .-> M
  W -- deploy --> G
  W -- deploy --> D
```

Marker states per target:

```mermaid
stateDiagram-v2
  [*] --> GoldActive
  GoldActive --> Promoting: promote approved
  Promoting --> GoldActive: abort before database patch
  Promoting --> GoldDRActive: GoldDR promoted, deployed, smoke passed
  GoldDRActive --> FailingBack: failback approved
  FailingBack --> GoldDRActive: abort before Gold promoted
  FailingBack --> GoldActive: Gold promoted, GoldDR rebuilt as standby
```

Promote run, directional:

```mermaid
flowchart TB
  P0[Preflight: every failed check listed] -->|any fail| X[Stop, nothing changed]
  P0 -->|all pass| PR{Gold reachable?}
  PR -->|yes| P1a[Gold: maintenance on, APIs 0, pg_switch_wal; GoldDR replays past it; Gold spec.shutdown]
  PR -->|no| P1b[GoldDR replays newest WAL in generation N; record loss window]
  P1a --> P2[Marker: GoldDR active, step recorded; suspend GoldDR's agent]
  P1b --> P2
  P2 --> P3[GoldDR still standby: repo2-path to generation N+1, confirmed]
  P3 --> P4[Patch GoldDR standby.enabled false; wait for a writable leader]
  P4 --> P5[Stanza-create and full backup on N+1]
  P5 --> P6[Deploy GoldDR as primary at the active site's last digests, no rollback]
  P6 --> P7[PGO password reconcile; test each app login; reset only failures]
  P7 --> P8[Smoke the GoldDR hosts; print URLs]
  P8 --> P9[Un-suspend GoldDR's agent once its in-cluster marker read shows GoldDR]
  P2 -. abort .-> A0[Suspend Gold's agent; marker back to Gold; un-fence Gold if this run fenced it]
  P3 -. abort .-> A0b[Restore repo2-path to N, then as A0]
```

Failback run, directional:

```mermaid
flowchart TB
  F0[Preflight: GoldDR active, Gold healthy, ready posted or reason given] --> F1[Suspend Gold's agent; Gold APIs 0, maintenance; start Gold's database]
  F1 --> F2[Gold: pg_switch_wal, wait until generation N holds it; record end vs fork in bytes]
  F2 -->|cannot archive, no override| X[Stop]
  F2 -->|cannot archive, override| K[Detach Gold's leader PVC; name it in the summary]
  K --> F3
  F2 --> F3[Approval summary shows the gap]
  F3 --> F4[Delete Gold PostgresCluster, keep generation N; wait for PVCs gone]
  F4 --> F5[Deploy Gold as standby of postgres-xc-golddr; wait until streaming and caught up]
  F5 --> F6[GoldDR: maintenance on, APIs 0, pg_switch_wal; capture position]
  F6 --> F7[Shut down GoldDR; check Gold received past the captured position]
  F7 --> F8[Marker: Gold active; Gold still standby: repo2-path to GoldDR's generation + 1]
  F8 --> F9[Patch Gold standby.enabled false: point of no return]
  F9 --> F10[Stanza-create and full backup on the new generation; deploy Gold as primary; logins; smoke; maintenance off]
  F10 --> F11[Un-suspend Gold's agent; rebuild GoldDR as standby of Gold]
  F5 -. abort .-> A1[Delete Gold standby; GoldDR stays primary]
  F7 -. abort .-> A2[Start GoldDR again; APIs and maintenance back; marker unchanged]
  F8 -. abort .-> A3[Suspend GoldDR's agent; marker back to GoldDR; start GoldDR again]
```

Release deploy order:

```mermaid
flowchart TB
  S[Release or merge] --> R[Read marker for the target]
  R --> A[Deploy active site: required]
  A -->|failed| Z[Workflow fails, as today]
  A -->|ok| B{Standby site's environment configured?}
  B -->|no| Done[Done]
  B -->|yes| C{Standby cluster reachable?}
  C -->|no| Wn[Warn and notify]
  C -->|yes| D[Deploy standby by digest, role standby]
  D -->|failed| N[Notify; workflow still succeeds]
  D -->|ok| Done
```

### Assumptions

- The PGO standby, TLS and promotion behaviour described in Sources holds for the 5.7.x operator on both clusters (Q4).
- GitHub's raw file service answers from both data centres' egress on TCP 443, which the APIs' external egress rule already allows. Its cache of about 5 minutes and its per-address limits for unauthenticated requests apply to the gate and agent; U14 measures both.

### System-Wide Impact

- **Residents:** while GoldDR is active, the portal moves to `sdg-prod.apps.golddr.devops.gov.bc.ca` and sign-in works there only once its Keycloak redirect URIs are registered.
- **Partner sites and gateway callers:** they keep loading the header, footer and gateway from Gold's hosts until they switch. The docs publish the GoldDR hosts so they can allow them in CSP ahead of time (U13).
- **Pod start:** API pods on TEST and PROD gain a start-time dependency on the marker once DR is enabled for the target, beside their existing GHCR dependency.
- **Releases and merges:** they gain a standby leg and a PROD approval job, and they pause while a promote or failback run is in progress.
- **Settings a person applies:** GitHub rulesets on `dr-state` and on `v*` tags, new environments and keys, Keycloak URIs, Vault paths and the OpenShift Roles. AGENTS.md's settings rule applies throughout.

### Risks & Dependencies

| Risk                                                                      | Decision                                                                                                             |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A repo writer edits the marker and fences PROD, or un-fences Gold         | Only the approved runs can write; the marker is signed and the branch protected (KTD1, U9)                           |
| A writer pushes a `v*` tag to reach GoldDR PROD's deploy token            | Explicit deployment policies and a `v*` tag ruleset (KTD9)                                                           |
| A run's own fence shuts down the database it just promoted                | The run suspends the agent and flips the marker before the patch (KTD7, KTD11, KTD13)                                |
| The new timeline's WAL lands in the old generation                        | The path changes while still a standby (KTD6)                                                                        |
| Gold's unarchived tail is lost at failback                                | Failback archives it first and reports the gap (KTD13)                                                               |
| A deploy demotes a primary or points it at the wrong generation           | The pre-Helm guard (KTD2), tested in U6                                                                              |
| GoldDR starts code older than the schema Gold migrated to                 | The preflight shows the migration head and release; the approver decides (KTD11)                                     |
| GitHub's raw service is down or rate-limited when API pods start          | The gate uses the agent's recent verified copy, so starts block only when that copy is stale (KTD7). U14 measures it |
| An old signed marker is replayed with a deploy key                        | A rising sequence number; lower ones are unreadable (KTD1)                                                           |
| PROD deploys skip approval while GoldDR is active                         | The release's approval job runs before either site (KTD8)                                                            |
| A Gold partition fenced from GitHub and GoldDR but reachable by residents | Residual, Q7                                                                                                         |
| A Kamloops-only service blocks promotion                                  | Q1 gates PROD; the preflight checks each one                                                                         |
| Gold's TLS switch stalls or breaks replication in PROD                    | Dual-CA bundle, rehearsed on TEST first (KTD4, U14)                                                                  |
| The F5 health monitor marks the pool down while no leader exists          | Accepted: no leader means nothing to stream from; the lag check reports it                                           |
| A replication certificate from one target authenticates to another        | A CA per target, with its key outside namespace-readable Vault paths (KTD4)                                          |

---

## Implementation Units

| U-ID | Title                              | Key files                                                                                | Depends on          |
| ---- | ---------------------------------- | ---------------------------------------------------------------------------------------- | ------------------- |
| U1   | Rewrite ADR 0002 in PR #162        | `docs/adr/0002-single-data-centre-recovery.md`                                           | none                |
| U2   | Site- and role-aware deploy inputs | `scripts/deploy-values.sh`, `scripts/charts-test.sh`                                     | none                |
| U3   | Custom Postgres TLS                | `charts/postgres`, `charts/*-api/values.yaml`                                            | U2                  |
| U4   | Cross-cluster replication path     | `charts/postgres/templates/`                                                             | U2, U3              |
| U5   | Standby role in the charts         | `charts/postgres`, `charts/sdg`                                                          | U2                  |
| U6   | Active-site marker, gate and agent | `scripts/dr-state.sh`, `charts/common`, `charts/dr-agent`                                | U2                  |
| U7   | Site-aware deploy pipeline         | `.github/workflows/reusable-deploy.yml`, `release.yml`, `merge.yml`                      | U2, U5, U6          |
| U8   | shared-ui re-signing on both sites | `.github/workflows/shared-ui-resign.yml`                                                 | U7                  |
| U9   | Setup scripts for GoldDR           | `scripts/setup-environments.sh`, `scripts/setup-openshift.sh`, `scripts/setup-github.sh` | U6                  |
| U10  | Scheduled DR checks                | `.github/workflows/dr-checks.yml`                                                        | U6, U9              |
| U11  | Promote workflow                   | `.github/workflows/dr-promote.yml`, `scripts/dr-promote.sh`                              | U6, U7, U9          |
| U12  | Failback workflow                  | `.github/workflows/dr-failback.yml`, `scripts/dr-failback.sh`                            | U11                 |
| U13  | Runbooks and reference docs        | `docs/runbooks/`, `DEVELOPER.md`, `AGENTS.md`                                            | U2–U12              |
| U14  | TEST rehearsal                     | `docs/runbooks/database-backup-restore.md`                                               | U13, Open Questions |

### U1. Rewrite ADR 0002 in PR #162

- **Goal:** ADR 0002 records the warm standby on GoldDR as the decision, while stating that SDG runs in one data centre until PROD's standby is enabled.
- **Requirements:** R13.
- **Dependencies:** none. Lands on `docs/sdg-781-recovery-plans` before #162 merges.
- **Files:** `docs/adr/0002-single-data-centre-recovery.md` (retitled), `docs/adr/README.md` (index row).
- **Approach:**
  1. Decision: a streaming warm standby on GoldDR, a person-approved promotion and failback, an active-site marker outside both clusters, no GSLB yet.
  2. Options: today's Option 2 becomes the choice, with its cons answered by this plan; single data centre and waiting for DBaaS stay as rejected options.
  3. Consequences: until U14 passes and PROD is enabled, a Gold-wide outage still means SDG is down; failover changes URLs; partner sites don't follow; GoldDR runs one database instance while active; a Gold that residents can reach but GitHub and GoldDR can't isn't fenced (Q7).
  4. Keep Status `Proposed`; the team moves it to `Accepted`.
- **Patterns to follow:** `docs/adr/template.md`; the repo's ADR README rules.
- **Test expectation:** none -- documentation only.
- **Verification:** the ADR names the decision, the two rejected options (single data centre, waiting for DBaaS), and what holds until PROD is enabled. The runbooks in #162 still describe today's single-site state accurately.

### U2. Site- and role-aware deploy inputs

- **Goal:** one script derives every value a GoldDR deploy needs, from `SITE`, `ROLE` and GoldDR's `OC_SERVER`, without disturbing Gold's existing values.
- **Requirements:** R6, R7, R8; KTD2, KTD9.
- **Dependencies:** none.
- **Files:** `scripts/deploy-values.sh`, `scripts/deploy-values.test.sh`, `scripts/charts-test.sh`.
- **Approach:**
  1. Add `SITE` (`gold|golddr`, default `gold`), `ROLE` (`primary|standby`, default `primary`), `POSTGRES_CUSTOM_TLS`, `DR_ENABLED` and the peer F5 variables (`DR_PEER_ADDRESS`, `DR_PEER_PORT`), each validated with `check`.
  2. Emit one `postgres:` block that merges the S3 fragment with the standby and TLS fragments; two top-level `postgres:` keys must never be emitted.
  3. Role `standby` sets `replicaCount: 0` for core-api, portal-api, console-api, gateway-api, portal-web and console-web, sets the edge's `maintenanceMode: true`, and enables the standby block. The `MAINTENANCE_MODE` variable stays an override for a primary only.
  4. Add an `outputs` line naming the site, so workflows can name artifacts per site.
  5. Add a `golddr` loop entry to `scripts/charts-test.sh`'s rendered-environment checks; its host greps take the cluster from `OC_SERVER` instead of the hard-coded `apps.gold`.
- **Patterns to follow:** the `backup_s3` and `console_ranges` fragments and fail-closed checks in `scripts/deploy-values.sh`; the Silver `OC_SERVER` case in `scripts/deploy-values.test.sh`.
- **Test scenarios:**
  - `OC_SERVER=https://api.golddr.devops.gov.bc.ca:6443` with prod yields hosts `sdg-prod.apps.golddr.devops.gov.bc.ca` (and `-console`, `-gateway`) and Vault `authPath: "auth/k8s-golddr"`.
  - `SITE=golddr ROLE=standby` yields `replicaCount: 0` for each listed app, `maintenanceMode: true`, and a `postgres.standby` block with `host: sdg-prod-postgres-xc-gold`, port 5432 and `repoName: repo2`.
  - `ROLE=standby` with `MAINTENANCE_MODE=false` still yields `maintenanceMode: true`.
  - `SITE=gold ROLE=primary` with no DR variables renders exactly what it does today.
  - Rejects `SITE=silver`, `ROLE=leader`, a non-numeric `DR_PEER_PORT` and a malformed `DR_PEER_ADDRESS`, each naming the variable.
  - `DR_ENABLED=true` on a standby without `DR_PEER_ADDRESS` fails, naming it.
  - With S3 and standby set, the output has a single `postgres:` key carrying both.
- **Verification:** `scripts/deploy-values.test.sh` passes inside `pnpm test:charts`, and the golddr render passes kubeconform.

### U3. Custom Postgres TLS

- **Goal:** each environment can switch its PostgresCluster to Secrets from its target's CA without breaking the APIs' certificate check.
- **Requirements:** R2; KTD4.
- **Dependencies:** U2.
- **Files:** `charts/postgres/values.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/tests/postgres_test.yaml`, `charts/core-api/values.yaml`, `charts/portal-api/values.yaml`, `charts/console-api/values.yaml`, `charts/core-api/tests/deployment_test.yaml`, `charts/sdg/values.yaml`, `.github/workflows/reusable-deploy.yml`.
- **Approach:**
  1. New values `tls.customSecret` and `tls.customReplicationSecret`, empty by default. Empty renders nothing; one without the other fails the render.
  2. When set, the umbrella points every API's `database.caSecretName` at the custom server Secret, which carries `ca.crt`.
  3. `scripts/deploy-values.sh` sets both names from `POSTGRES_CUSTOM_TLS=true`, using `<release>-postgres-tls` and `<release>-postgres-replication-tls`.
  4. A pre-Helm guard in `reusable-deploy.yml`, beside the pgBackRest one, stops when either Secret is missing.
- **Execution note:** the in-place switch on a live cluster is the risk; U14 rehearses it on TEST with the dual-CA bundle before PROD.
- **Patterns to follow:** the `with`-guarded optional blocks and `fail` validations in `postgrescluster.yaml`; the pgBackRest Secret guard in `reusable-deploy.yml`.
- **Test scenarios:**
  - Both values set renders `customTLSSecret.name` and `customReplicationTLSSecret.name` on the PostgresCluster.
  - Only one set fails with an error naming the missing value.
  - Neither set renders no TLS fields, and the APIs keep `<release>-postgres-cluster-cert`.
  - With TLS set, core-api's CA volume mounts `<release>-postgres-tls` instead.
- **Verification:** `pnpm test:charts` passes. Rendered TEST values with `POSTGRES_CUSTOM_TLS=true` reference both Secrets.

### U4. Cross-cluster replication path

- **Goal:** a standby on either site can reach the other site's leader on 5432 through the claim, and nothing else can log in that way.
- **Requirements:** R2, R3, R4; KTD3, KTD5.
- **Dependencies:** U2, U3.
- **Files:** `charts/postgres/templates/xc-service.yaml`, `charts/postgres/templates/transportserverclaim.yaml`, `charts/postgres/templates/networkpolicy.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/values.yaml`, `charts/postgres/tests/postgres_test.yaml`, `charts/postgres/tests/egress_test.yaml`, `scripts/charts-test.sh`.
- **Approach:**
  1. `<release>-postgres-xc` NodePort Service with `externalTrafficPolicy: Cluster`, selecting the cluster and leader labels, rendered when `dr.enabled` is set.
  2. The TransportServerClaim, rendered only on `site: gold`.
  3. NetworkPolicy ingress on 5432 from `network.openshift.io/policy-group: ingress` namespaces when `dr.enabled` is set. Egress to `dr.peerAddress`/32 on `dr.peerPort` through `common.ipBlockEgressRules`, since `common.externalEgressRule` is 443-only.
  4. When `dr.enabled`, `patroni.dynamicConfiguration.postgresql` sets the `pg_hba` list and `authentication_timeout` from KTD5.
  5. kubeconform in `scripts/charts-test.sh` skips `TransportServerClaim`, which isn't in the CRD catalog.
- **Patterns to follow:** `common.ipBlockEgressRules` in `charts/common/templates/_egress.tpl`; the egress suite's whole-list assertions in `charts/postgres/tests/egress_test.yaml`.
- **Test scenarios:**
  - `dr.enabled` with `site: gold` renders the NodePort Service with `externalTrafficPolicy: Cluster` and the claim (`overrideServicePort: true`, `servicePort: 5432`, TCP monitor).
  - `site: golddr` renders the Service but no claim.
  - DR off renders neither, and the NetworkPolicy equals today's.
  - The egress list gains exactly one rule, the peer /32 on the peer port; the HTTPS-out rule count is unchanged.
  - The ingress rule selects the `policy-group: ingress` namespaces on 5432 only.
  - With `dr.enabled`, `pg_hba` is the reject for `100.64.0.0/16` followed by `hostssl all all all md5`, and `authentication_timeout` is 10 s.
  - With DR off, the Patroni dynamic configuration is unchanged.
- **Verification:** `pnpm test:charts` passes, including kubeconform with the skip.

### U5. Standby role in the charts

- **Goal:** a standby deploy renders a read-only PostgresCluster that follows the peer, sized for GoldDR, alongside a running edge and shared-ui.
- **Requirements:** R2, R7; KTD2, KTD14.
- **Dependencies:** U2.
- **Files:** `charts/postgres/values.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/tests/postgres_test.yaml`, `charts/sdg/values-prod.yaml`, `charts/sdg/values-test.yaml`, `charts/sdg/tests/standby_values_test.yaml`, `charts/README.md`.
- **Approach:**
  1. `standby.enabled`, `standby.host`, `standby.port` and `standby.repoName` render `spec.standby` only when enabled; enabled with neither `host` nor `repoName` fails the render.
  2. A standby sets the backup schedules to null, `archive-get-queue-max: 32MiB` and `log-level-file: warn`, and keeps the PROD storage size with `replicas: 1`.
  3. `backups.s3.path` takes the generation suffix from a value U7 passes from the marker; generation 1 keeps today's path.
  4. Correct the stale "1Gi quota" comments.
- **Patterns to follow:** the empty-renders-nothing convention and the umbrella overlay suites in `charts/sdg/tests/pr_values_test.yaml`.
- **Test scenarios:**
  - Standby enabled renders `spec.standby` with host, port and `repoName: repo2`, and no backup schedules.
  - Standby enabled with no host and no repo fails, naming both.
  - A standby renders `archive-get-queue-max` and `log-level-file` in the pgBackRest global options; a primary renders neither.
  - Generation 3 renders `repo2-path: /sdg-prod-postgres-g3`; generation 1 renders `/sdg-prod-postgres`.
  - The umbrella with the standby role renders zero replicas for every API, portal-web and console-web, and one each for the edge and shared-ui.
- **Verification:** `pnpm test:charts` passes, and the golddr render from U2 carries a standby PostgresCluster.

### U6. Active-site marker, gate and agent

- **Goal:** the signed marker exists with a tested read, verify and write helper, and Gold can't serve writes while the marker names GoldDR.
- **Requirements:** R3, R5; KTD1, KTD6, KTD7.
- **Dependencies:** U2.
- **Files:** `scripts/dr-state.sh`, `scripts/dr-state.test.sh`, `charts/common/templates/_helpers.tpl`, `charts/core-api/templates/deployment.yaml`, `charts/portal-api/templates/deployment.yaml`, `charts/console-api/templates/deployment.yaml`, `charts/core-api/tests/deployment_test.yaml`, `charts/postgres/templates/networkpolicy.yaml`, `charts/dr-agent/` (new chart: CronJob, status ConfigMap, NetworkPolicy, `tests/dr_agent_test.yaml`), `charts/sdg/Chart.yaml`, `charts/sdg/values.yaml`, `scripts/charts-test.sh`, `scripts/images-smoke.sh`, `.github/workflows/reusable-deploy.yml`, `.github/workflows/analysis.yml`.
- **Approach:**
  1. `scripts/dr-state.sh`:
     - Reads, verifies (signature, target, schema) and resolves the marker: which site is active, which is standby, and the generation.
     - Writes and signs it with a compare-and-swap on the branch head, so two runs can't both change it.
     - Holds the pre-Helm guard from KTD2 as a function the deploy calls.
  2. A `common.drGate` helper renders the initContainer for the three APIs when `dr.enabled`. It fetches the marker, verifies it with the public key from values, and exits 0 only when the active site equals its own.
  3. The `dr-agent` chart renders a one-minute CronJob, using the `dr-agent` ServiceAccount from U9, when `dr.enabled`.
     - It parses the marker strictly and fences (KTD7) only when the marker is valid and names the other site.
     - It writes the status ConfigMap from Patroni's REST `GET /patroni` on the local leader, plus GoldDR's in-cluster check of Gold's public URL.
  4. Its NetworkPolicy allows DNS, the Kubernetes API, the local Patroni port and HTTPS out, and the postgres chart's NetworkPolicy admits `dr-agent` pods on Patroni's port 8008 when `dr.enabled`.
  5. The gate and agent share one image carrying `curl`, `jq`, `openssl` and `kubectl`, pinned by digest (GHCR-built, or Red Hat's `ose-cli` from Artifactory) and added to `scripts/images-smoke.sh`.
  6. Add `dr-agent` to the umbrella's dependencies, the chart lists in `scripts/charts-test.sh` and the `helm dependency build` loop in `reusable-deploy.yml`.
  7. Run `scripts/dr-state.test.sh` in `analysis.yml` beside `label-pr-types.test.sh`.
- **Patterns to follow:** `common.postgresCaVolume` and the `migrate` initContainer for helper shape; `charts/common/templates/_egress.tpl` rules; the shared-ui manifest signing in `packages/shared-ui/scripts/sign-manifest.ts` and `scripts/shared-ui-manifest.sh verify`; the plain-bash `PASS:`/`FAIL:` style of `scripts/deploy-values.test.sh`.
- **Test scenarios:**
  - Verify rejects a marker that is unsigned, signed by another key, signed for the other target, missing the active site, naming an unknown site, or carrying a non-integer generation.
  - A write whose expected head is stale fails without changing the file.
  - A marker whose sequence is lower than the highest accepted is unreadable, and a head whose sequence isn't above its parent's is rejected.
  - The gate accepts the agent's cached copy when it is verified, names its own site and is under 10 minutes old, and fetches otherwise.
  - The guard stops when the live cluster is a primary and the role is standby.
  - The guard stops when the live cluster is a standby and the role is primary outside a promote or failback run.
  - The guard stops when the live `repo2-path` differs from the marker's generation.
  - The guard stops when the `oc` read fails.
  - The guard proceeds when no PostgresCluster exists, and treats an absent `standby` field as primary.
  - With `dr.enabled`, core-api's pod has the `dr-gate` initContainer before `migrate`, carrying its site, target, marker URL and public key; without it there's no gate.
  - The gate exits non-zero while the marker names the other site or fails verification, and keeps retrying when the URL fails.
  - Given a valid marker naming the other site and a local primary, the agent would issue the shutdown, scale and maintenance patches.
  - Given its own site, an invalid marker or an unreadable URL, it issues none.
  - The `dr-agent` NetworkPolicy has both `Ingress` and `Egress` types, and egress only for DNS, the Kubernetes API, Patroni and 443.
- **Verification:** `pnpm test:charts` and `scripts/dr-state.test.sh` pass; DR off renders no gate and no agent.

### U7. Site-aware deploy pipeline

- **Goal:** releases and merges deploy the active site, then the standby, from the marker, and no ordinary deploy can change a site's role or generation.
- **Requirements:** R6, R7, R8; KTD2, KTD8.
- **Dependencies:** U2, U5, U6.
- **Files:** `scripts/deploy.sh`, `.github/workflows/reusable-deploy.yml`, `.github/workflows/release.yml`, `.github/workflows/merge.yml`, `.github/workflows/reusable-tests.yml`, `charts/common/templates/_helpers.tpl`, `charts/core-api/tests/deployment_test.yaml`, `scripts/shared-ui-manifest.sh`, `scripts/shared-ui-manifest.test.sh`.
- **Approach:**
  1. The deploy commands (pending-release recovery, Secret guards, the DR guard, Helm, the manifest patch) move into `scripts/deploy.sh`, which `reusable-deploy.yml` and the promote and failback jobs run through `bcgov/action-oc-runner`.
  2. `reusable-deploy.yml` gains `site`, `role`, `generation` and `github_environment` inputs (the last sets the job's environment, so `ENVIRONMENT` stays `test` or `prod`), and its artifact names gain the site suffix on GoldDR.
  3. `common.image` renders `<registry>/<name>@<digest>` when a digest is set, and each successful deploy uploads its `deployed-images` artifact.
  4. Before Helm it runs `dr-state.sh`'s guard. It skips `--rollback-on-failure` when called by promote or failback, and its pending-release recovery stops instead of rolling back when the previous revision's role differs.
  5. `release.yml` and `merge.yml` get an init step that reads the marker's branch head through the GitHub API and resolves the active and standby sites, their environments and the generation.
  6. They deploy the active site as today, then the standby by digest as a non-blocking job; for PROD both legs wait on the approval job in `prod`. It's skipped when its environment isn't configured, warns when its cluster is unreachable, and notifies on failure.
  7. The post-deploy smoke in `reusable-tests.yml` runs against the active site only. The standby leg checks instead that the edge answers the placeholder and the database reports standby.
  8. `scripts/shared-ui-manifest.sh record` accepts a site and finds the `-golddr` record.
- **Patterns to follow:** the pgBackRest guard and the `oc` checks before Helm in `reusable-deploy.yml`; `cert-keeper.yml`'s skip when unconfigured; `release.yml`'s digest lookup in `init`.
- **Test scenarios:**
  - `shared-ui-manifest.sh record prod golddr` resolves the `shared-ui-manifest-prod-golddr` artifact from the release workflow; `record prod` still resolves Gold's.
  - `record` rejects an unknown site.
  - With the marker naming GoldDR, the resolver the init step calls (a `scripts/dr-state.test.sh` case) puts GoldDR first and Gold second.
  - With GoldDR's environment unconfigured, the resolver marks the standby leg skipped.
  - With DR off and no marker, the resolver gives Gold active at generation 1.
  - With the marker recording a promote in progress, the resolver stops the deploy.
  - With a digest set, core-api's image renders as `@sha256:…`; without one, as today's tag.
- **Verification:** `pnpm lint:workflows` and the shell tests pass. A merge with no GoldDR environment configured deploys TEST exactly as before, which U14 observes first.

### U8. shared-ui re-signing on both sites

- **Goal:** GoldDR's shared-ui manifest stays fresh, so the header and footer work the moment GoldDR becomes active.
- **Requirements:** R1, R6; KTD8, KTD14.
- **Dependencies:** U7.
- **Files:** `.github/workflows/shared-ui-resign.yml`, `scripts/setup-environments-shared-ui.sh`.
- **Approach:**
  1. Add matrix entries for `test` on `test-dr` and `prod` on `prod-dr-resign`, using the GoldDR URLs from `deploy-values.sh outputs` with the site set, and `fail-fast: false`.
  2. An entry is skipped when its environment isn't configured, or when its cluster is unreachable.
  3. The live-manifest wait checks GoldDR's edge, which keeps shared-ui running (KTD14).
- **Patterns to follow:** the PROD entry's narrow token and throwaway kubeconfig in `shared-ui-resign.yml`.
- **Test expectation:** none -- workflow matrix change; `pnpm lint:workflows` and U14's observation of a scheduled run cover it.
- **Verification:** actionlint passes, and a scheduled run with GoldDR configured patches GoldDR's ConfigMap.

### U9. Setup scripts for GoldDR

- **Goal:** a person can create every GoldDR environment, token, key, Role and ruleset with the setup scripts without disturbing Gold's settings.
- **Requirements:** R1, R3, R8; KTD1, KTD7, KTD9.
- **Dependencies:** U6.
- **Files:** `scripts/setup-environments.sh`, `scripts/setup-openshift.sh`, `scripts/setup-environments-shared-ui.sh`, `scripts/setup-github.sh`.
- **Approach:**
  1. `setup-environments.sh --cluster golddr` manages the environments in KTD9, writing their variables at environment level.
     - It sets each environment's deployment policy explicitly and refuses to touch the repository `OC_SERVER` unless the current login is Gold.
     - `prod-failover` gets required reviewers (Q6).
     - The marker deploy key and signing key go only into the `-failover` environments. Their public halves go into chart values and the deploy key list.
  2. `setup-openshift.sh` gains `--cluster` and creates, per namespace:
     - the `dr-agent` ServiceAccount and Role, limited by name to the one PostgresCluster (`patch`), the API, portal-web, console-web and edge Deployments (`patch` and `deployments/scale`) and the status ConfigMap, plus `list` on pods to find the leader;
     - the `dr-monitor` ServiceAccount and Role (`get` on that ConfigMap and the PostgresCluster).

     Each is checked with `oc auth can-i` before any change, and replaced when its rules differ, as the re-sign Role is.

  3. `setup-github.sh` adds a `dr-state` ruleset (no deletion, force-push or update, bypass for admins and the marker deploy key only) and a `v*` tag ruleset limiting who can create or move release tags.
  4. Both setup scripts' previews list the TLS Secrets, the pgBackRest Secret on GoldDR, the Keycloak URIs, the keys and the peer F5 variables as missing until they exist.
- **Patterns to follow:** the `prod-resign` environment and the narrow re-sign Role in both scripts; the `main` ruleset in `scripts/setup-github.sh`.
- **Execution note:** prove with the scripts run without `--apply` against both clusters; never pass `--apply`.
- **Test scenarios:**
  - Run against GoldDR without `--apply`, the preview lists the GoldDR environments with their deployment policies, and never reports a change to the repository `OC_SERVER`.
  - Run against Gold with `--cluster golddr`, it stops and says which login it needs.
  - `setup-github.sh`'s preview shows both rulesets and their bypass lists.
- **Verification:** the previews on both clusters and GitHub list exactly the expected missing items.

### U10. Scheduled DR checks

- **Goal:** the team hears about a Gold outage, a lagging standby and a Gold ready for failback, without false alarms from maintenance or one blip.
- **Requirements:** R9, R10, R11; KTD10.
- **Dependencies:** U6, U9.
- **Files:** `.github/workflows/dr-checks.yml`, `scripts/dr-check.sh`, `scripts/dr-check.test.sh`.
- **Approach:**
  1. One workflow with three scheduled jobs (outage probe, lag, ready-to-fail-back) and `workflow_dispatch`. The lag job uses the target's `dr-monitor` environment, and the probe and ready jobs need no cluster token. Each notifies through `bcgov/actions/workflow-notifier`.
  2. `scripts/dr-check.sh` holds the decisions so they can be tested without a cluster: classify a probe result, compute lag state from two status ConfigMaps, and decide readiness from run history.
- **Patterns to follow:** `shared-ui-resign.yml`'s environment-scoped schedule and notifier.
- **Test scenarios:**
  - A probe set where the edge returns the maintenance placeholder (503 with its marker) classifies as up.
  - Three failed probes spanning 16 minutes alert; three spanning 9 minutes don't.
  - A standby 40MB behind in two consecutive runs alerts; once at 40MB, then 1MB, doesn't.
  - A standby reporting not streaming for 30 minutes alerts.
  - A stale status ConfigMap, older than three agent runs, alerts as unknown rather than passing.
  - A lag state found while a Merge-group run is active doesn't alert.
  - With the marker naming Gold, the ready job posts nothing.
  - With GoldDR active and 24 healthy hourly runs, it posts ready; with 23, or one failure among 24, it doesn't.
- **Verification:** `scripts/dr-check.test.sh` and actionlint pass; a dispatched run against TEST's pair reports streaming.

### U11. Promote workflow

- **Goal:** one approved run turns GoldDR into the target's primary, losing no more than KTD11 allows, and tells the team where residents go.
- **Requirements:** R1, R2, R3, R5; KTD6, KTD7, KTD11, KTD12.
- **Dependencies:** U6, U7, U9.
- **Files:** `.github/workflows/dr-promote.yml`, `scripts/dr-promote.sh`, `scripts/dr-promote.test.sh`.
- **Approach:**
  1. `workflow_dispatch` with `target` (`test` or `prod`), `action` (`init`, `start`, `resume` or `abort`), `override_reason`, and a TEST-only `assume_gold_lost` that skips every Gold-side action and takes the unreachable branch. Inputs reach commands and JSON only through quoted variables and `jq --arg`.
  2. It runs as one job in `<target>-failover`, under KTD11's concurrency rule.
  3. Every action is pinned by SHA, and `actions/checkout` uses `persist-credentials: false`.
  4. `scripts/dr-promote.sh` runs the steps in the High-Level Technical Design. It records each step in the marker before acting and checks state first, so `resume` repeats nothing.
  5. The deploy step runs `scripts/deploy.sh` as primary at the active site's last digests, without rollback.
  6. It prints the GoldDR URLs, the RPO it recorded and the message for residents in the job summary.
- **Patterns to follow:** `observability.yml`'s inline `check()` validation and choice inputs; `scripts/restore-check.sh`'s helpers and preview-then-apply structure.
- **Test scenarios:**
  - The preflight with Gold's portal URL serving the app, from the runners or from GoldDR's status, and no override stops, listing that check.
  - With an override reason, the preflight proceeds and the reason appears only in the summary.
  - With no `deployed-images` artifact for the active site, the preflight stops; for `test` it reads merge runs.
  - `init` writes Gold active at generation 1 when no marker exists, and refuses when one does.
  - Gold's API answers but `pg_switch_wal()` doesn't return within its bound: the run keeps the fence and takes the unreachable branch.
  - `assume_gold_lost` on `prod` is refused.
  - With a run already in progress, the preflight stops unless the action is `resume`.
  - Gold reachable: the run switches WAL on Gold and waits for GoldDR's replay past it before shutting Gold down, and records RPO 0.
  - Gold unreachable: the run waits for the newest generation N segment to replay, and records the loss window.
  - Gold unreachable and generation N unreadable: the run stops.
  - The run suspends GoldDR's agent before the database patch.
  - The run patches `repo2-path` to N+1 before `standby.enabled`.
  - `resume` after the path patch doesn't patch it again.
  - `abort` before the database patch suspends Gold's agent, restores GoldDR's `repo2-path` and the marker, and un-fences Gold if this run fenced it.
  - `abort` after the database patch refuses and says to resume.
  - A login test failing for portal only resets portal's Secret.
- **Verification:** `scripts/dr-promote.test.sh` and actionlint pass; U14 runs it on TEST.

### U12. Failback workflow

- **Goal:** one approved run moves the target back to Gold with no lost writes, reports what only Gold held, and leaves GoldDR as its standby again.
- **Requirements:** R4, R5; KTD6, KTD7, KTD12, KTD13.
- **Dependencies:** U11.
- **Files:** `.github/workflows/dr-failback.yml`, `scripts/dr-failback.sh`, `scripts/dr-failback.test.sh`.
- **Approach:**
  1. Same inputs, job shape and pinning as U11.
  2. `scripts/dr-failback.sh` runs the failback steps in the High-Level Technical Design. It shares the step-recording, agent-suspension and login-check helpers with `scripts/dr-promote.sh` rather than copying them.
  3. It computes the end-against-fork gap while archiving Gold's tail; the ready check never needs database access.
  4. It waits for Gold's old PVCs to be gone before recreating, so the quota isn't exceeded.
- **Patterns to follow:** U11.
- **Test scenarios:**
  - The preflight with the marker naming Gold stops.
  - With no ready report and no override reason, the preflight stops.
  - Gold's tail: with Gold's end position ahead of the fork point, the summary reports the gap in bytes.
  - When Gold's archiving fails and no override reason is given, the run stops before deleting anything.
  - The switchover captures GoldDR's position only after its APIs are at zero.
  - Gold is promoted only when its receive position is past the captured one; otherwise the run takes the A2 path.
  - `abort` after Gold's standby is built but before GoldDR shuts down deletes Gold's standby and leaves GoldDR primary with maintenance off.
  - `abort` after GoldDR shuts down but before the marker flip starts GoldDR again.
  - `abort` after the marker flip but before Gold's promotion restores the marker and starts GoldDR again.
  - `abort` after Gold's promotion refuses and says to resume.
  - `resume` after Gold's promotion continues to GoldDR's rebuild without touching Gold.
  - Gold's path patch uses GoldDR's generation plus one.
  - On the override path, Gold's former leader PVC survives the rebuild and appears in the summary.
  - `abort` paths that restart GoldDR suspend its agent first.
- **Verification:** `scripts/dr-failback.test.sh` and actionlint pass; U14 runs it on TEST.

### U13. Runbooks and reference docs

- **Goal:** the people running SDG can set up, check, promote, fail back and rotate secrets for the GoldDR pair from the docs alone.
- **Requirements:** R13.
- **Dependencies:** U2–U12.
- **Files:** `docs/runbooks/database-backup-restore.md`, `docs/runbooks/incident-response.md`, `docs/runbooks/secrets-rotation.md`, `docs/runbooks/first-prod-deploy.md`, `docs/runbooks/releases.md`, `docs/architecture.md`, `docs/asset-register.md`, `docs/data-at-rest.md`, `DEVELOPER.md`, `AGENTS.md`, `charts/README.md`, `packages/shared-ui/README.md`, `scripts/restore-check.sh`.
- **Approach:**
  1. **Backup runbook:**
     - First-time GoldDR setup: CA and Secrets from Vault, the pgBackRest Secret with Gold's repo2 cipher pass, environments, the claim and the peer variables.
     - Procedure D (promote) and E (failback), and reduced HA while GoldDR is active.
     - Repo2 generations, including expiring a frozen one after a successful failback and the retention period.
     - Procedure A pins the target timeline when it restores from a frozen generation.
     - Running promote's `init` before `DR_ENABLED` is set, and mounting or deleting a PVC kept by a failback override.
     - Repeating the F5 login-rejection check after each OpenShift or PGO upgrade.
  2. **Incident response:** the "Gold cluster unavailable" row points at procedure D, its invocation criteria (who approves, what the probe alert means) and the partner-notification step.
  3. **Secrets rotation:** each target's CA and where its private key is kept, the server and replication certificates and their lifetimes, the dual-CA rotation, the marker signing and deploy keys, and the new token kinds.
  4. **Reference docs:** the asset register, architecture and data-at-rest inventories list the GoldDR hosts, the claim, the marker branch and its rulesets, the CA key custody, and the new Secrets and certificates.
  5. **DEVELOPER.md:** new variables and environments in its tables, plus the Keycloak redirect URIs for the GoldDR hosts.
  6. **AGENTS.md:** a GoldDR bullet beside the backups bullet. **charts/README.md:** the standby role. **shared-ui README:** the GoldDR hosts for partners' CSP.
  7. **restore-check.sh** reads the repo2 generation from the marker.
- **Patterns to follow:** the existing runbook procedure format and run-through log; AGENTS.md's one-dense-bullet-per-rule style.
- **Test expectation:** none -- documentation, apart from `scripts/restore-check.sh`, whose path change U14 exercises with procedure A.
- **Verification:** each new variable, environment, Secret and workflow appears in DEVELOPER.md or the runbooks; `pnpm format:check` passes.

### U14. TEST rehearsal

- **Goal:** the whole cycle works on TEST, with RPO and RTO measured, before PROD is enabled.
- **Requirements:** R12; covers R1–R5, R9–R11.
- **Dependencies:** U13 merged; Q2–Q5 answered for TEST; Q1 answered before PROD.
- **Files:** `docs/runbooks/database-backup-restore.md` (run-through log rows).
- **Approach:** a person, with a second person watching, runs:
  1. TEST's TLS switch on Gold with the dual-CA bundle, with TEST temporarily at `replicas: 2` so in-cluster replication is exercised.
  2. The claim and both-way connectivity. From a SPAN-BC host outside both clusters, through the F5, a password login as each app role and as `postgres` fails with a pg_hba rejection, and `_crunchyrepl` without a certificate fails.
  3. GoldDR's standby bootstrap, confirming `streaming`.
  4. A link cut longer than `wal_keep_size`, confirming the repo2 fallback and the return to streaming.
  5. A write marker just before the `postgres-xc` link is cut, then promote with `assume_gold_lost` while Gold keeps running: measure RPO from the marker and RTO from approval, including the marker cache's share. Confirm generation N holds no `00000002.history`.
  6. A deploy while GoldDR is active, proving the role holds.
  7. With the marker naming GoldDR, Gold's agent and gate fence the still-running Gold.
  8. Failback, with zero lost writes, and the end-against-fork gap reported.
  9. A deploy after failback.
  10. Record the raw marker endpoint's observed cache lifetime, and any rate limiting seen from each cluster's egress.

  Each passing step is logged in the run-through log. PROD is enabled only after this passes and Q1 is answered.

- **Test expectation:** none -- this unit is the acceptance run for the others.
- **Verification:** the run-through log has a passing TEST row with measured RPO and RTO, and SDG-801's acceptance criteria are met.

---

## Verification Contract

| Gate                     | Command or check                                                                                                                                          | Covers          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Charts and deploy values | `pnpm test:charts` (helm lint, `helm unittest --strict`, `scripts/deploy-values.test.sh`, kubeconform, rendered environments including golddr)            | U2–U6           |
| Shell tests              | `scripts/dr-state.test.sh`, `scripts/dr-check.test.sh`, `scripts/dr-promote.test.sh`, `scripts/dr-failback.test.sh`, `scripts/shared-ui-manifest.test.sh` | U6, U7, U10–U12 |
| Workflows                | `pnpm lint:workflows` (actionlint with shellcheck)                                                                                                        | U7, U8, U10–U12 |
| Lint and format          | `pnpm lint`, `pnpm format:check`                                                                                                                          | all             |
| Setup previews           | `scripts/setup-environments.sh`, `scripts/setup-openshift.sh` and `scripts/setup-github.sh` without `--apply`, against Gold, GoldDR and GitHub            | U9              |
| Behaviour on TEST        | U14's rehearsal, logged                                                                                                                                   | R1–R5, R9–R12   |

---

## Definition of Done

- U1 is merged in #162 with the rewritten ADR 0002.
- U2–U13 are merged in one PR, with every gate above passing, and a merge with no GoldDR environment configured deploys TEST as before.
- Every new NetworkPolicy has `Ingress` and `Egress` types, and every new outbound call has its egress rule in the same change.
- Abandoned approaches and experimental code are removed from the diff.
- U14's rehearsal row is logged with measured RPO and RTO, and Q1–Q7 are answered before PROD is enabled.

---

## Deferred / Open Questions

These entries are review items left for the author; they don't block implementation.

### From 2026-12-16 review

- **R5 promises abort at every step, which the workflows can't honour after a promotion** — Product Contract, Requirements (P2, coherence, confidence 100)

  An implementer reading R5 literally would treat the workflows' refusal to abort after the database promotion as a contract violation. Nothing can safely abort past that point.

  Change: reword R5 so each run can be resumed at every step, and aborted at every step before its point of no return (the database promotion), after which it only moves forward.

- **A success criterion can only be met after this work ends** — Product Contract, Success Criteria (P3, coherence, confidence 75)

  "PROD's standby streams for a full day" needs PROD enabled, but this work ends at the TEST rehearsal, so nobody owns checking it.

  Change: reword it as a check made once PROD is enabled after this work, with Q1 answered.

- **Promotion makes OCIO Object Storage a hard dependency the streaming standby doesn't need** — Planning Contract, promotion catch-up and generation steps (P2, adversarial, confidence 75)

  If OCIO turns out to be hosted only in Kamloops, the plan as written can't recover a Gold-wide loss, even though the standby already holds Gold's data to within seconds. The unreachable branch refuses when generation N can't be read, and the new generation's backup must finish before residents get the deploy. Decide whether promotion may run with repo2 unavailable, using GoldDR's own PVC backups until OCIO returns. If yes, Q1 and the stop condition would treat OCIO separately from Vault, Keycloak and Artifactory.

- **Scheduled re-signing on GoldDR may be redundant** — U8 (P2, scope-guardian, confidence 75)

  Every release's standby deploy signs GoldDR's shared-ui manifest, and promotion signs a fresh one when GoldDR becomes active. Manifests last 90 days, so U8 only covers GoldDR staying active that long without a release, and costs another environment holding a copy of PROD's signing key. Decide whether to drop U8 and `prod-dr-resign`, recording "scheduled re-signing on GoldDR" as considered and not built.
