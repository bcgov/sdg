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
  - Stop and report if Platform Services answer Q1 by saying Vault, Artifactory, or Keycloak's loginproxy or BCSC is hosted only in Kamloops: GoldDR could then not recover a Gold-wide loss, and the user decides what follows. OCIO Object Storage is not part of this stop condition, because promotion can run without repo2 (KTD6, degraded path).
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
- R2. Data lost at failover is bounded by replication lag: seconds while streaming, at most `archive_timeout` (300 s) when streaming had already fallen back to repo2. The exception is a promotion run with OCIO unreachable and an override recorded: the loss is then whatever had not streamed, and the run reports it.
- R3. Failover never leaves two writable primaries: after a promotion, Gold stays fenced even if it comes back unattended.
- R4. A person moves PROD back to Gold with one approved workflow run, losing nothing in the switchover. Anything Gold committed that never reached GoldDR stays recoverable and is reported before Gold is rebuilt.
- R5. Promote and failback runs refuse to start when a precondition fails, saying which. Each run can be resumed at every step. It can be aborted at every step before its point of no return, which is the database promotion; after that it only moves forward.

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
- Checked after this work, once Q1 is answered and PROD is enabled: PROD's GoldDR standby reports `streaming` in the lag check for a full day. Whoever enables PROD logs this result in the run-through log.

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

- Q1. ~~Do Vault, Artifactory (`artifacts.developer.gov.bc.ca`), Keycloak's loginproxy and BCSC, and OCIO Object Storage keep serving GoldDR while Kamloops is down?~~ **Answered 2026-12-16: each has a Calgary instance.** What remains open is listed per service.
  - **Vault:** a DR instance runs in the Calgary data centre (Platform Services' Vault product page, <https://digital.gov.bc.ca/technology/cloud/private/products-tools/vault/>, updated 2024-04-16). The page doesn't say whether failover is automatic or how current the copy is. A pod on GoldDR already logs in today through the GSLB name `vault.developer.gov.bc.ca` (Q3).
  - **Artifactory:** an "Artifactory Gold DR" instance exists. Project repositories are federated, so their contents sync between Gold and Gold DR, and project settings sync from Gold to Gold DR only (`bcgov/platform-developer-docs`, `setup-artifactory-project-repository.md`). SDG's app images come from GHCR; Artifactory serves the Crunchy images.
  - **Keycloak (loginproxy):** fails over automatically to a DR cluster in Calgary, typically within 15 minutes (<https://bcgov.github.io/sso-docs/uptime>). The DR cluster runs from a backup snapshot, so integration changes made after the last snapshot aren't there, and changes made during DR are lost on return. U13's runbook therefore registers the GoldDR redirect URIs well before PROD is enabled, and never changes the integration while SSO is in DR mode. Promotion's preflight `authorize` request checks the URIs against whichever cluster is serving.
  - **BCSC and IDIR:** the SSO page lists them as upstream providers run by other teams and says nothing about their behaviour during a Kamloops outage. Residents can't sign in while BCSC is down, whatever SDG does. Recorded as a residual in ADR 0002, not a blocker.
  - **OCIO Object Storage:** the requester reports that OCIO's Confluence page (pageId 1025474564, behind a login) says data is mirrored from Kamloops to Calgary. A Calgary endpoint, `cal-s3ext.objectstore.gov.bc.ca`, exists. The GSLB name `nrs.objectstore.gov.bc.ca` resolves to `kam-s3ext` today. Still to confirm with OCIO: whether `sdgtst` and `sdgprd` are mirrored, the mirror's lag, whether `nrs` moves to Calgary in an outage, and whether the Calgary copy can be written. KTD6's degraded path covers every answer, so this doesn't block PROD.
- Q2. Three parts, checked 2026-12-16 against the platform's TCP connectivity doc (Sources), Gold's live TransportServerClaim schema and `bcgov/moh-pidp`:
  - ~~Do Platform Services approve a `CrossCluster` TransportServerClaim carrying Postgres replication?~~ **No approval needed.** Claims are self-service, created only in Gold. `mode` defaults to `CrossCluster`, and the doc names database replication as a use. A firewall request is needed only if the connectivity test from each cluster fails.
  - ~~Is `100.64.0.0/16` the range F5 traffic arrives from with `externalTrafficPolicy: Cluster`?~~ **Backed by prior art, not by Platform Services.** `bcgov/moh-pidp`'s DR readme (`docs/distaster_recovery/Readme.md`) records Postgres seeing `100.64.0.x`, OVN-Kubernetes' join subnet, for F5 → NodePort traffic on both Gold and GoldDR, and allows replication from `100.64.0.0/16` in its `pg_hba`. U14 step 2 confirms it for SDG.
  - ~~Can the claim's virtual server admit only the peer cluster's egress addresses?~~ **Very likely not, and no longer needed.** The doc says a claim works like a Route: you can't limit who connects with a NetworkPolicy, every SPAN-BC user in the data centre can reach it, and you secure it with strong authentication or mutual TLS. Decided 2026-12-16: the F5 reaches an mTLS tunnel, not Postgres (KTD3, KTD5). A flood can only delay replication, which is accepted in ADR 0002. With Postgres off the F5 path, nothing depends on the `100.64.0.0/16` range any more; U14 records it for the runbook.
- Q3. ~~Is Vault's `auth/k8s-golddr` mount bound to the `d62e77-prod` and `d62e77-nonprod` roles and the `d62e77-vault` service account?~~ **Answered yes for both roles.** Nonprod, 2026-12-16: a pod in GoldDR's `d62e77-test`, running as `d62e77-vault` with role `d62e77-nonprod` on `auth/k8s-golddr`, logged in and rendered `d62e77-nonprod/portal-api`. **Answered for prod, 2026-12-16:** the same one-pod check in GoldDR's `d62e77-prod`, with role `d62e77-prod`, logged in and rendered both `d62e77-prod/portal-api` and `d62e77-prod/console-api`.
- Q4. ~~Which PGO version runs on Gold and on GoldDR?~~ **Answered 2026-12-16:** 5.8.x, confirmed by Platform Services in #OpenShift-howto-crunchydb. The plan's design was first checked against 5.7.9 and has been re-checked against 5.8.10, the latest 5.8 release (Sources):
  - Replication still uses `sslmode=verify-ca` with `use_slots: false` (`internal/patroni/config.go`).
  - `archive_command` still pushes to every configured repo (`internal/pgbackrest/postgres.go`), which is why KTD6's degraded path leaves repo2 out of the spec.
  - The custom TLS docs for 5.8 still describe `ca.crt`/`tls.crt`/`tls.key` Secrets and the `_crunchyrepl` replication certificate.
  - PGO #4567 is still open. It was reported on 5.8.9 and the code is unchanged in 5.8.10: `standby.signal` survives a restart when the startup script recreates the data directory. That happens only when the directory's owner differs from the pod's UID, which a fresh bootstrap on either cluster doesn't produce. U14 restarts each newly promoted leader to prove it.
  - PGO #4142 (the standby's archive-get log grows without bound) is also still open; Scope Boundaries already covers it.
  - Still open: whether Gold and GoldDR are always upgraded together. U14's standby bootstrap compares the images each cluster's operator picks for the same values, and a mismatch stops the rehearsal.
- Q5. ~~Is GoldDR's router address inside the edge's `trusted_proxies` private ranges, so `CONSOLE_ALLOWED_RANGES` sees the real client address there?~~ **Answered yes, 2026-12-16:** GoldDR's router reaches pods from `10.95.6.2`, its node's OVN address, as Gold's does from `10.97.18.2`. Both are inside `private_ranges`, and both clusters run OpenShift 4.18.53.
- Q6. ~~Who are the required reviewers for `prod-failover`, and who may create or move `v*` tags?~~ **Decided 2026-12-16:** `prod-failover` has the same required reviewers as the `prod` environment, and the `v*` tag ruleset's bypass list is those same people. Jira records who they are; the repository names neither. **Refined 2026-12-16 (U9):** a ruleset can't name users, so the prod reviewers become one GitHub team, which is `prod`'s (and so `prod-failover`'s) required reviewer and the `release-tags` ruleset's bypass actor.
- Q7. R3 can't be fully met without a third-site witness, which was ruled out. A Gold that residents can still reach, but that neither GitHub nor GoldDR can reach, isn't fenced by the marker or detected by the preflight. Its writes diverge until failback reports and preserves them (KTD13). Recommended: accept this residual and state it in ADR 0002. The requester decides.
  - **Decided 2026-12-16:** accepted as a residual and stated in ADR 0002 (U1). Gold's dr-agent still fences it once it can read the marker, and the preflight's two vantage points still apply. Sysdig as a third-site witness was considered and rejected by the requester. Revisit with the GSLB and automatic-failover follow-up.

### Sources

- PGO disaster recovery and standby clusters: <https://access.crunchydata.com/documentation/postgres-operator/latest/architecture/disaster-recovery> and the DR tutorial <https://access.crunchydata.com/documentation/postgres-operator/latest/tutorials/backups-disaster-recovery/disaster-recovery>.
- PGO custom TLS and its rotation (5.8): <https://access.crunchydata.com/documentation/postgres-operator/5.8/tutorials/day-two/customize-cluster#customize-tls>.
- PGO source v5.8.10 (first checked against v5.7.9), `internal/patroni/config.go` (replication uses `sslmode=verify-ca`, no slots) and `internal/pgbackrest/postgres.go` (archive-push to every repo): <https://github.com/CrunchyData/postgres-operator/tree/v5.8.10>. Open issues: #4567 (`standby.signal` after a data-directory recreate) and #4142 (archive-get log growth).
- Patroni multi-data-centre HA and standby clusters: <https://patroni.readthedocs.io/en/latest/ha_multi_dc.html>, <https://patroni.readthedocs.io/en/latest/standby_cluster.html>.
- BC Gov TCP connectivity and TransportServerClaim: <https://github.com/bcgov/platform-developer-docs/blob/main/src/docs/platform-architecture-reference/set-up-tcp-connectivity-on-private-cloud-openshift-platform.md>.
- Prior art: `bcgov/moh-pidp` (streaming both ways through one Gold-side claim) <https://github.com/bcgov/moh-pidp/tree/main/infra/patroni-gold-golddr>; `bcgov/DriveBC.ca` (PGO repo standby and its failover workflow) <https://github.com/bcgov/DriveBC.ca/blob/main/.github/workflows/crunchy-dr-failover.yaml>.
- Repo: `docs/runbooks/database-backup-restore.md` (procedure C's password reset; the Secret from Vault pattern), `scripts/restore-check.sh` (fingerprint and `oc exec` helpers), `.github/workflows/reusable-deploy.yml` (the pgBackRest Secret guard before Helm).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The marker is one signed JSON file per target on a protected `dr-state` branch of `bcgov/sdg`, and only the approved promote and failback runs write it.**
  - **Contents:** the target (`test` or `prod`), the active site, the repo2 generation and whether repo2 is attached or detached (KTD6), a sequence number that rises on every write, and the step of any promote or failback run in progress, signed with a key held only in `<target>-failover`. It reuses the shared-ui manifest signing scheme; the public key ships in chart values.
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

- KTD3. **Replication runs through an mTLS tunnel behind one Gold-side TransportServerClaim, usable in both directions; the F5 never reaches Postgres.**
  - **Why a tunnel:** a claim's virtual server admits every SPAN-BC host, and a NetworkPolicy can't narrow it (Q2). Postgres gives a connection a slot before it authenticates, so exposing Postgres there would let anyone on SPAN-BC fill its connection slots and take PROD's database away from the APIs. The tunnel requires a client certificate before it opens anything to Postgres.
  - **The tunnel:** a `<release>-pg-tunnel` Deployment (HAProxy in TCP mode, two replicas spread across nodes with a `common.pdb` budget of `minAvailable: 1`, so a drain never takes both and a reconnect goes straight to the other pod) runs on each site whenever DR is enabled for the target, with two frontends:
    - **Server frontend**, behind a team-owned NodePort Service, `<release>-pg-tunnel-xc`, with `externalTrafficPolicy: Cluster`. It terminates TLS and requires a client certificate from the target's CA with the tunnel client CN (`tcp-request session reject` on any other). Its connections are cheap, unlike Postgres's, so it takes up to 500 per pod (`maxconn`) and closes any that don't finish TLS within 5 s (`timeout client-hs`). Only a verified connection is forwarded, at most 5 per pod (the backend server's `maxconn`). It forwards raw TCP to a ClusterIP Service, `<release>-postgres-xc`, that selects the PostgresCluster's leader (`role=master`, which a standby leader carries too) and outlives a PostgresCluster rebuild.
    - **Client frontend**, behind a ClusterIP Service, `<release>-pg-tunnel`, on 5432. It forwards to the peer through Porter's Service on `DR_PEER_PORT`, presenting the tunnel client certificate and verifying the peer's tunnel server certificate (`verify required`, `verifyhost` on the tunnel server name).
    - Postgres's own TLS runs unchanged inside the tunnel: the standby still connects with `sslmode=verify-ca` and the `_crunchyrepl` certificate (KTD4), so PGO's `pg_hba` and Patroni configuration stay as PGO renders them.
  - Only Gold renders the claim, for `<release>-pg-tunnel-xc` (`mode: CrossCluster`, TCP monitor); GoldDR has no TransportServerClaim type. The platform doc describes `overrideServicePort`, but Gold's live schema has no such field (checked 2026-12-16), so Porter picks the F5 port and the peer Services listen on that port, not 5432. Porter then gives GoldDR a `<release>-pg-tunnel-xc-gold` Service and Gold a `<release>-pg-tunnel-xc-golddr` Service, so failback can stream as well.
  - A standby sets `standby.host` to its own site's `<release>-pg-tunnel`, port 5432, with `repoName: repo2` as its fallback. There is no replication slot (Scope Boundaries).
  - **NetworkPolicy:** only the tunnel's server port admits the platform's `policy-group: ingress` namespaces. Postgres admits the tunnel pod on 5432, beside its existing callers, and nothing from the F5. The tunnel's client port admits only the PostgresCluster's pods. The tunnel pod's egress allows the peer's F5 address and port, which are deploy variables set once the claim exists, and the local `<release>-postgres-xc` on 5432.
  - **What a flood can still do:** an established replication stream isn't cut by a flood. To block a reconnect, a SPAN-BC host must keep both pods' 500 connections full, about 100 new connections a second per pod sustained, since each stalled one closes after 5 s. If it does, the standby falls back to repo2 (RPO up to `archive_timeout`) and the lag check alerts. Postgres never sees more than 5 connections per tunnel pod, so the APIs are unaffected. Accepted as a residual in ADR 0002.

  Governs R2.

- KTD4. **Postgres TLS moves to certificates from a CA per target, on Gold first.**
  - **Certificates:** a person creates TEST's and PROD's CAs separately, then each target's server certificate (SANs for the cluster's primary and replica Service names) and replication certificate (CN `_crunchyrepl`), and the tunnel's server certificate (SAN `<release>-pg-tunnel`, which `verifyhost` checks) and client certificate (CN `<release>-pg-tunnel-client`), all with a bounded lifetime.
  - **Custody:** a CA's private key is never in a Vault path a namespace role can read, and never in a Secret. Its custody is recorded in the asset register.
  - **Secrets:** they hold only `ca.crt`, `tls.crt` and `tls.key`, created from Vault in each namespace as the pgBackRest Secret is.
  - **No F5 SANs:** PGO checks replication certificates with `verify-ca`, and the tunnel checks a fixed server name, so the F5 address isn't in any SAN.
  - **The switch on Gold:** `ca.crt` carries both the new CA and PGO's current root, so in-cluster replication and the APIs keep verifying through the rolling restart. A restarted replica's new replication certificate is accepted only after the switchover, so the switch runs in a quiet window and ends with both members streaming. A content-only update then drops the old root without a restart. The APIs' `database.caSecretName` follows the custom Secret in the same change.
  - **Enabling it:** per environment, with `POSTGRES_CUSTOM_TLS=true`, before DR is enabled. The deploy stops when that's set and either Secret is missing.

  Governs R2.

- KTD5. **Nothing reaching the F5 gets a Postgres connection without the tunnel's client certificate.** The claim exposes the tunnel's server frontend, not Postgres, to the whole SPAN-BC network (KTD3).
  - A TLS handshake without a client certificate from the target's CA, or with any CN but the tunnel client's, ends at HAProxy and never opens an upstream connection.
  - PGO's default `pg_hba` and `authentication_timeout` are unchanged: Postgres sees replication arrive from the tunnel pod's address, and the `_crunchyrepl` certificate rule accepts it as it accepts in-cluster replicas.
  - U14 proves this from a SPAN-BC host outside both clusters: no certificate, a certificate from the other target's CA, and a held flood of idle connections, while the APIs keep their database connections.
  - **Considered and not built:** exposing Postgres directly with a custom `pg_hba` rejecting `100.64.0.0/16` (OVN-Kubernetes' join subnet, the source F5 traffic arrives from) and a 10 s `authentication_timeout`. That stops logins but not slot exhaustion, and replacing PGO's `pg_hba` list is fragile across operator upgrades. ghostunnel was considered for the tunnel; HAProxy's `timeout client-hs` bounds a stalled handshake, which ghostunnel's options don't.

  Governs R3.

- KTD6. **Each promotion starts a new repo2 generation before the database becomes writable.** Today's path `/<release>-postgres` is generation 1. A run moves the site it promotes to `/<release>-postgres-g<N+1>` in this order:
  1. The standby replays everything in generation N.
  2. While the cluster is still a standby, its `repo2-path` is patched to N+1 and the change is confirmed in the database container's pgBackRest config.
  3. The cluster is promoted.
  4. Stanza-create and a full backup run on N+1.

  No write from the new timeline ever lands in generation N. An unfenced old primary can't touch the new primary's history, and anything it alone committed stays recoverable from N (R4). Frozen generations are kept until a person expires them after a successful failback and the retention period. `scripts/restore-check.sh` and the runbooks read the generation from the marker.

  **Degraded path, when OCIO can't be read from GoldDR:** promotion continues only with a recorded override reason.
  - The run deploys the promoted site with repo2 left out of the PostgresCluster, not pointed at an unreachable bucket. pgBackRest's archive-push fails while any configured repo fails, and Postgres would then keep its WAL until the 320Mi data volume fills.
  - The site keeps only repo1, its namespace PVC, and takes a full backup there before the deploy. The marker records `repo2: detached` with N+1 as the pending generation. The pre-Helm guard (KTD2) expects no repo2 while the marker says detached.
  - Once OCIO answers again, a person runs promote's `attach-repo2` action. It re-adds repo2 at N+1, then runs stanza-create and a full backup, and sets the marker's `repo2` back to attached. N+1 starts empty, and nothing from the new timeline goes to generation N, so the invariant still holds.
  - While repo2 is detached, the lag check alerts once a day. Failback refuses to start, because it needs generation N for Gold's tail and as the rebuild's fallback.

  Governs R3, R4.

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
  - `test-failover` and `prod-failover` hold both clusters' deploy tokens, the marker deploy key and the marker signing key for promote and failback. Both are main only, and `prod-failover` has the `prod` environment's required reviewers (Q6).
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
    - Vault, the image registries and the Keycloak redirect URIs (an `authorize` request) answer from GoldDR. OCIO is checked separately: when it doesn't answer, the preflight stops unless an override reason is given, and the run then takes KTD6's degraded path.
    - The active site's last `deployed-images` artifact gives its digests.
    - It reports the database's latest applied migration against that release, for the approver.
  - **Catching up with Gold:**
    - **Gold reachable:** maintenance on and APIs at zero on Gold, `pg_switch_wal()`, then wait until GoldDR has replayed past that position before shutting Gold down. RPO 0. Gold counts as reachable only when `pg_switch_wal()` returns within 1 minute and GoldDR replays past it within 5; otherwise the run keeps the fence it applied and continues on the unreachable branch.
    - **Gold unreachable:** wait until GoldDR has replayed the newest WAL in generation N and held there for two archive-get polls, then record the estimated loss window from Gold's last successful probe. If generation N can't be read because OCIO is down, and the override reason is recorded, it promotes from the last WAL position GoldDR received by streaming. It records that position and Gold's last successful probe as the loss window. That window has no `archive_timeout` bound if streaming had already fallen back to repo2. It refuses when generation N can't be read and there is no override.
  - **Then** it flips the marker, suspends GoldDR's agent and promotes (sequence in High-Level Technical Design).
  - **Abort and resume:** before the database patch, `abort` restores GoldDR's `repo2-path` if the run changed it, suspends Gold's agent, restores the marker, and un-fences Gold if this run fenced it; Gold's agent is un-suspended under KTD7's rule. After the patch, the run only moves forward with `resume`.
  - **Concurrency:** promote and failback use their own `dr-<target>` group. A run records its step in the marker first, then waits, up to the deploy timeout, for any running Merge-group run; the release and merge init steps stop while the marker records a run in progress.

  Governs R1, R2, R3, R5.

- KTD12. **After either promotion, the APIs log in through PGO's own password reconcile.** On its first writable reconcile PGO sets each role's password from the local `-pguser-*` Secrets. The workflow waits for that reconcile, tests a login with each app's Secret, and blanks `password` and `verifier` only for a Secret that fails, as procedure C does. Then it restarts the APIs. Governs R1, R4.
- KTD13. **Failback archives Gold's tail, rebuilds Gold as a standby of GoldDR, and switches over with every writer stopped.**
  - **Precondition:** repo2 is attached (KTD6); failback refuses while the marker records it detached.
  - **Gold's tail first:** with Gold's agent suspended, its APIs at zero and its edge in maintenance, the run starts Gold's database, runs `pg_switch_wal()` and waits until generation N holds that segment.
  - **The approval summary** reports Gold's end position against the fork point from GoldDR's timeline history, in bytes, so the approver knows what only Gold held and can recover it from generation N (procedure A). If Gold can't start or archive, failback stops unless an override reason is recorded.
  - **Override path:** if Gold can't start or archive and an override reason is recorded, the run detaches Gold's former leader data PVC (owner reference and PGO labels removed, labelled with the run and generation) so the rebuild keeps it, and the summary names it.
  - **Rebuild:** Gold's PostgresCluster is deleted (generation N stays) and redeployed as a standby following GoldDR through Gold's own `<release>-pg-tunnel` (to `<release>-pg-tunnel-xc-golddr`), with GoldDR's generation as fallback.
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
    GT[pg-tunnel: mTLS server and client]
    TSC[TransportServerClaim]
    GF[dr-agent CronJob: fence, status]
  end
  subgraph D[GoldDR, Calgary]
    DE[edge in maintenance, shared-ui]
    DA[APIs at 0 + dr-gate]
    DP[(PostgresCluster standby)]
    DT[pg-tunnel: mTLS server and client]
    DF[dr-agent CronJob: fence, status]
  end
  R2[(OCIO Object Storage: repo2 generations)]
  TSC -- F5 VIP, any SPAN-BC host --> GT
  GT -- client certificate checked, then TCP --> GP
  DP -- streams via its local tunnel --> DT
  DT -- mTLS through the F5 --> GT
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
  PR -->|no| OC{Generation N readable?}
  OC -->|yes| P1b[GoldDR replays newest WAL in generation N; record loss window]
  OC -->|no, override recorded| P1c[Promote from the last streamed position; record loss window; repo2 detached]
  P1a --> P2[Marker: GoldDR active, step recorded; suspend GoldDR's agent]
  P1b --> P2
  P1c --> P2
  P2 --> P3[GoldDR still standby: repo2-path to generation N+1, confirmed]
  P3 --> P4[Patch GoldDR standby.enabled false; wait for a writable leader]
  P4 --> P5[Stanza-create and full backup on N+1, or on repo1 only when repo2 is detached]
  P5 --> P6[Deploy GoldDR as primary at the active site's last digests, no rollback]
  P6 --> P7[PGO password reconcile; test each app login; reset only failures]
  P7 --> P8[Smoke the GoldDR hosts; print URLs]
  P8 --> P9[Un-suspend GoldDR's agent once its in-cluster marker read shows GoldDR]
  P2 -. abort .-> A0[Suspend Gold's agent; marker back to Gold; un-fence Gold if this run fenced it]
  P3 -. abort .-> A0b[Restore repo2-path to N, then as A0]
```

With repo2 detached, `attach-repo2` runs later, once OCIO answers: it re-adds repo2 at N+1, runs stanza-create and a full backup, and marks repo2 attached (KTD6).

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
  F4 --> F5[Deploy Gold as standby of GoldDR through the tunnel; wait until streaming and caught up]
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

- The PGO standby, TLS and promotion behaviour described in Sources holds for PGO 5.8.x on both clusters (Q4).
- GitHub's raw file service answers from both data centres' egress on TCP 443, which the APIs' external egress rule already allows. Its cache of about 5 minutes and its per-address limits for unauthenticated requests apply to the gate and agent; U14 measures both.

### System-Wide Impact

- **Residents:** while GoldDR is active, the portal moves to `sdg-prod.apps.golddr.devops.gov.bc.ca` and sign-in works there only once its Keycloak redirect URIs are registered.
- **Partner sites and gateway callers:** they keep loading the header, footer and gateway from Gold's hosts until they switch. The docs publish the GoldDR hosts so they can allow them in CSP ahead of time (U13).
- **Pod start:** API pods on TEST and PROD gain a start-time dependency on the marker once DR is enabled for the target, beside their existing GHCR dependency.
- **Releases and merges:** they gain a standby leg and a PROD approval job, and they pause while a promote or failback run is in progress.
- **Settings a person applies:** GitHub rulesets on `dr-state` and on `v*` tags, new environments and keys, Keycloak URIs, Vault paths and the OpenShift Roles. AGENTS.md's settings rule applies throughout.

### Risks & Dependencies

| Risk                                                                      | Decision                                                                                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A repo writer edits the marker and fences PROD, or un-fences Gold         | Only the approved runs can write; the marker is signed and the branch protected (KTD1, U9)                                 |
| A writer pushes a `v*` tag to reach GoldDR PROD's deploy token            | Explicit deployment policies and a `v*` tag ruleset (KTD9)                                                                 |
| A run's own fence shuts down the database it just promoted                | The run suspends the agent and flips the marker before the patch (KTD7, KTD11, KTD13)                                      |
| The new timeline's WAL lands in the old generation                        | The path changes while still a standby (KTD6)                                                                              |
| Gold's unarchived tail is lost at failback                                | Failback archives it first and reports the gap (KTD13)                                                                     |
| A deploy demotes a primary or points it at the wrong generation           | The pre-Helm guard (KTD2), tested in U6                                                                                    |
| GoldDR starts code older than the schema Gold migrated to                 | The preflight shows the migration head and release; the approver decides (KTD11)                                           |
| GitHub's raw service is down or rate-limited when API pods start          | The gate uses the agent's recent verified copy, so starts block only when that copy is stale (KTD7). U14 measures it       |
| An old signed marker is replayed with a deploy key                        | A rising sequence number; lower ones are unreadable (KTD1)                                                                 |
| PROD deploys skip approval while GoldDR is active                         | The release's approval job runs before either site (KTD8)                                                                  |
| A Gold partition fenced from GitHub and GoldDR but reachable by residents | Accepted residual, stated in ADR 0002 (Q7)                                                                                 |
| A Kamloops-only service blocks promotion                                  | Q1 gates PROD; the preflight checks each one                                                                               |
| OCIO is down along with Kamloops                                          | Promotion with an override and repo2 detached, repo1 only until `attach-repo2` (KTD6)                                      |
| Gold's TLS switch stalls or breaks replication in PROD                    | Dual-CA bundle, rehearsed on TEST first (KTD4, U14)                                                                        |
| The F5 health monitor marks the pool down while no leader exists          | Accepted: no leader means nothing to stream from; the lag check reports it                                                 |
| A SPAN-BC host fills Postgres's connection slots through the F5           | The F5 reaches only the mTLS tunnel; a flood can only delay replication, which falls back to repo2 and alerts (KTD3, KTD5) |
| A replication certificate from one target authenticates to another        | A CA per target, with its key outside namespace-readable Vault paths (KTD4)                                                |

---

## Implementation Units

| U-ID | Title                              | Key files                                                                                | Depends on          |
| ---- | ---------------------------------- | ---------------------------------------------------------------------------------------- | ------------------- |
| U1   | Rewrite ADR 0002 in PR #162        | `docs/adr/0002-golddr-warm-standby.md`                                                   | none                |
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
- **Files:** `docs/adr/0002-golddr-warm-standby.md` (retitled and renamed from `0002-single-data-centre-recovery.md`), `docs/adr/README.md` (index row), and the three runbook links to it. Done in #162 on 2026-12-16 (`708ce6a`).
- **Approach:**
  1. Decision: a streaming warm standby on GoldDR, a person-approved promotion and failback, an active-site marker outside both clusters, no GSLB yet.
  2. Options: today's Option 2 becomes the choice, with its cons answered by this plan; single data centre and waiting for DBaaS stay as rejected options.
  3. Consequences: until U14 passes and PROD is enabled, a Gold-wide outage still means SDG is down; failover changes URLs; partner sites don't follow; GoldDR runs one database instance while active; residents can't sign in while BCSC is down, and BCSC's behaviour in a Kamloops outage is undocumented (Q1); a Gold that residents can reach but GitHub and GoldDR can't isn't fenced (Q7); a SPAN-BC host flooding the tunnel can delay replication to repo2's pace, but can't reach Postgres (Q2, KTD3).
  4. Keep Status `Proposed`; the team moves it to `Accepted`.
- **Patterns to follow:** `docs/adr/template.md`; the repo's ADR README rules.
- **Test expectation:** none -- documentation only.
- **Verification:** the ADR names the decision, the two rejected options (single data centre, waiting for DBaaS), and what holds until PROD is enabled. The runbooks in #162 still describe today's single-site state accurately.

### U2. Site- and role-aware deploy inputs

- **Goal:** one script derives every value a GoldDR deploy needs, from `SITE`, `ROLE` and GoldDR's `OC_SERVER`, without disturbing Gold's existing values.
- **Requirements:** R6, R7, R8; KTD2, KTD9.
- **Dependencies:** none.
- **Files:** `scripts/deploy-values.sh`, `scripts/deploy-values.test.sh`, `scripts/deploy-values-dr.test.sh` (the GoldDR cases, so neither test file passes 300 lines), `scripts/deploy-values.test-lib.sh` (their shared helpers), `scripts/charts-test.sh`.
- **Approach:**
  1. Add `SITE` (`gold|golddr`, default `gold`), `ROLE` (`primary|standby`, default `primary`), `POSTGRES_CUSTOM_TLS`, `DR_ENABLED` and the peer F5 variables (`DR_PEER_ADDRESS`, `DR_PEER_PORT`), each validated with `check`.
  2. Emit one `postgres:` block that merges the S3 fragment with the standby and TLS fragments; two top-level `postgres:` keys must never be emitted.
  3. Role `standby` sets `replicaCount: 0` for core-api, portal-api, console-api, gateway-api, portal-web and console-web, sets the edge's `maintenanceMode: true`, and enables the standby block. The `MAINTENANCE_MODE` variable stays an override for a primary only.
  4. Add an `outputs` line naming the site, so workflows can name artifacts per site.
  5. Add a `golddr` loop entry to `scripts/charts-test.sh`'s rendered-environment checks; its host greps take the cluster from `OC_SERVER` instead of the hard-coded `apps.gold`.
- **Patterns to follow:** the `backup_s3` and `console_ranges` fragments and fail-closed checks in `scripts/deploy-values.sh`; the Silver `OC_SERVER` case in `scripts/deploy-values.test.sh`.
- **Test scenarios:**
  - `OC_SERVER=https://api.golddr.devops.gov.bc.ca:6443` with prod yields hosts `sdg-prod.apps.golddr.devops.gov.bc.ca` (and `-console`, `-gateway`) and Vault `authPath: "auth/k8s-golddr"`.
  - `SITE=golddr ROLE=standby` yields `replicaCount: 0` for each listed app, `maintenanceMode: true`, and a `postgres.standby` block with `host: sdg-prod-pg-tunnel`, port 5432 and `repoName: repo2`, and the tunnel's peer set from `DR_PEER_ADDRESS` and `DR_PEER_PORT`.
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
- **Files:** `charts/postgres/values.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/tests/tls_test.yaml`, `charts/core-api/values.yaml`, `charts/portal-api/values.yaml`, `charts/console-api/values.yaml`, `charts/core-api/tests/deployment_test.yaml`, `charts/sdg/values.yaml`, `scripts/deploy-preflight.sh`, `scripts/deploy-preflight.test.sh`, `.github/workflows/reusable-deploy.yml`.
- **Approach:**
  1. New values `tls.customSecret` and `tls.customReplicationSecret`, empty by default. Empty renders nothing; one without the other fails the render.
  2. When set, every API's `database.caSecretName` follows it: the APIs' default reads `global.postgresCaSecretName` and falls back to `<release>-postgres-cluster-cert`, and `scripts/deploy-values.sh` sets that global to the custom server Secret, which carries `ca.crt`.
  3. `scripts/deploy-values.sh` sets both names from `POSTGRES_CUSTOM_TLS=true`, using `<release>-postgres-tls` and `<release>-postgres-replication-tls`.
  4. A pre-Helm guard, `scripts/deploy-preflight.sh` (which also takes over the pgBackRest check, keeping `reusable-deploy.yml` under 300 lines and the checks testable with a stub `oc`), stops when either Secret is missing, and, with `DR_ENABLED=true`, when the tunnel's `<release>-pg-tunnel-tls` Secret (`ca.crt`, server and client certificates and keys) is missing.
- **Execution note:** the in-place switch on a live cluster is the risk; U14 rehearses it on TEST with the dual-CA bundle before PROD.
- **Patterns to follow:** the `with`-guarded optional blocks and `fail` validations in `postgrescluster.yaml`; the pgBackRest Secret guard in `reusable-deploy.yml`.
- **Test scenarios:**
  - Both values set renders `customTLSSecret.name` and `customReplicationTLSSecret.name` on the PostgresCluster.
  - Only one set fails with an error naming the missing value.
  - Neither set renders no TLS fields, and the APIs keep `<release>-postgres-cluster-cert`.
  - With TLS set, core-api's CA volume mounts `<release>-postgres-tls` instead.
- **Verification:** `pnpm test:charts` passes. Rendered TEST values with `POSTGRES_CUSTOM_TLS=true` reference both Secrets.

### U4. Cross-cluster replication path

- **Goal:** a standby on either site can reach the other site's leader through the tunnel and the claim, and nothing without the tunnel's client certificate gets a Postgres connection that way.
- **Requirements:** R2, R3, R4; KTD3, KTD5.
- **Dependencies:** U2, U3.
- **Files:** `packages/database/pg-tunnel/Dockerfile`, `packages/database/pg-tunnel/haproxy.cfg`, `packages/database/pg-tunnel/tunnel.test.sh`, `packages/database/pg-tunnel/probe.ts`, `.github/workflows/pr-open.yml`, `.github/workflows/pr-close.yml`, `.github/workflows/release.yml`, `.github/workflows/merge.yml` (its commented promote list), `.github/workflows/analysis.yml`, `scripts/images-smoke.sh`, `charts/postgres/templates/_tunnel.tpl`, `charts/postgres/templates/pg-tunnel.yaml` (the Deployment, PDB, both tunnel Services, `<release>-postgres-xc` and the claim), `charts/postgres/templates/networkpolicy.yaml`, `charts/postgres/values.yaml`, `charts/postgres/tests/tunnel_test.yaml`, `charts/postgres/tests/tunnel_networkpolicy_test.yaml`, `scripts/charts-test.sh`.
- **As built (2026-12-16):** HAProxy 3.4 LTS, whose binary already has no file capability (the build asserts it rather than running `setcap -r`). Certificates load through a `crt-store`, so the Secret's keys stay as named. The client frontend renders only with `PG_TUNNEL_PEER`. The PDB is the tunnel's own (`common.pdb` selects the chart's postgres labels), and the tunnel reaches the leader through a pod-selector rule on the cluster label (`common.peerEgressRule` selects app names). The image is deployed by tag like the others until U7's digest pinning. `pg-tunnel` is added to the release, scan, promote and PR-close image lists. `charts-test.sh` renders a fifth environment, `prod-dr` (PROD on Gold as DR primary), so the claim is rendered and kubeconform's skip is exercised.
- **Approach:**
  1. **Image:** `packages/database/pg-tunnel/Dockerfile`, built from the repo root like the other images: the official HAProxy Alpine image pinned by digest, with a build check that the binary carries no file capability, so it starts with every capability dropped, plus `haproxy.cfg`. The config reads the peer, ports and certificate paths from the environment. Added to `pr-open.yml`'s build matrix, deployed by digest, and checked by `scripts/images-smoke.sh`.
  2. **Workload:** the `<release>-pg-tunnel` Deployment (two replicas, a topology spread across nodes, `common.pdb` with `minAvailable: 1`, and requests sized from the container test's memory reading at 500 connections), its ClusterIP `<release>-pg-tunnel` (client frontend, 5432) and NodePort `<release>-pg-tunnel-xc` (server frontend, `externalTrafficPolicy: Cluster`), and the ClusterIP `<release>-postgres-xc` selecting the cluster and leader labels, all rendered when `dr.enabled` is set. It mounts `<release>-pg-tunnel-tls`.
  3. The TransportServerClaim for `<release>-pg-tunnel-xc`, rendered only on `site: gold`.
  4. **NetworkPolicy (KTD3):** the tunnel's server port admits `network.openshift.io/policy-group: ingress` namespaces; its client port admits the PostgresCluster's pods; Postgres admits the tunnel pod on 5432. The tunnel's egress allows `dr.peerAddress`/32 on `dr.peerPort` through `common.ipBlockEgressRules` (since `common.externalEgressRule` is 443-only) and `<release>-postgres-xc` through `common.peerEgressRule`. Postgres gains no F5 ingress.
  5. kubeconform in `scripts/charts-test.sh` skips `TransportServerClaim`, which isn't in the CRD catalog.
- **Patterns to follow:** `common.ipBlockEgressRules` in `charts/common/templates/_egress.tpl`; the egress suite's whole-list assertions in `charts/postgres/tests/egress_test.yaml`.
- **Test scenarios:**
  - `dr.enabled` with `site: gold` renders the tunnel Deployment, its two Services (`<release>-pg-tunnel-xc` a NodePort with `externalTrafficPolicy: Cluster`), `<release>-postgres-xc`, and the claim (`mode: CrossCluster`, service `<release>-pg-tunnel-xc`, TCP monitor, no `overrideServicePort`).
  - `site: golddr` renders the tunnel and Services but no claim.
  - DR off renders none of them, and the NetworkPolicies equal today's.
  - The `policy-group: ingress` rule selects only the tunnel pod, on its server port; no rule admits it to Postgres.
  - The tunnel's egress is exactly the peer /32 on the peer port and `<release>-postgres-xc` on 5432; Postgres's HTTPS-out rule count is unchanged.
  - The rendered tunnel config requires a client certificate, rejects any CN but `<release>-pg-tunnel-client`, sets the frontend's `maxconn` to 500, the backend server's `maxconn` to 5 and `timeout client-hs` to 5 s, and verifies the peer with `verifyhost <release>-pg-tunnel`.
  - A container test (`packages/database/pg-tunnel/tunnel.test.sh`, run in CI) starts the image against a throwaway Postgres. A client with no certificate, or a certificate from another CA, is refused without a backend appearing in `pg_stat_activity`. One with the client certificate reaches Postgres. 520 stalled connections leave the 501st refused, are closed after 5 s, and leave Postgres's connection count unchanged. Eight verified clients at once get no more than 5 backends. The test records the pod's memory at 500 connections.
  - The tunnel renders two replicas with a topology spread across nodes and a PodDisruptionBudget of `minAvailable: 1`.
  - With DR on or off, the Patroni dynamic configuration and `pg_hba` are PGO's defaults.
- **Verification:** `pnpm test:charts` passes, including kubeconform with the skip; `tunnel.test.sh` passes in CI; `scripts/images-smoke.sh` passes with the tunnel image.

### U5. Standby role in the charts

- **Goal:** a standby deploy renders a read-only PostgresCluster that follows the peer, sized for GoldDR, alongside a running edge and shared-ui.
- **Requirements:** R2, R7; KTD2, KTD14.
- **Dependencies:** U2.
- **Files:** `charts/postgres/values.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/tests/standby_test.yaml`, `charts/sdg/values-prod.yaml`, `charts/sdg/values-test.yaml`, `charts/sdg/tests/standby_values_test.yaml`, `charts/README.md`, `scripts/deploy-values.sh`, `scripts/deploy-values-dr.test.sh`, `scripts/charts-test.sh`.
- **As built (2026-12-16):** the chart drops both repos' schedules on a standby. `scripts/deploy-values.sh` sets `postgres.instances.replicas: 1` with ROLE=standby, so the storage stays PROD's. The generation is `postgres.backups.s3.generation` (default 1; 0 fails), which U7 sets from the marker. The tests are in a new `standby_test.yaml`, because `postgres_test.yaml` is already over 300 lines. `charts-test.sh` checks the golddr render for a standby following the tunnel, one instance and no schedules, and scopes PROD's two-instance and schedule checks to the primaries.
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
- **Files:** `scripts/dr-state.sh`, `scripts/dr-state.test.sh`, `scripts/deploy-values.sh`, `scripts/deploy-values-dr.sh`, `scripts/deploy-values-dr.test.sh`, `packages/database/dr-agent/` (Dockerfile, `dr-gate.sh`, `dr-agent.sh`, `dr-agent.test.sh`), `charts/common/templates/_dr.tpl`, `charts/core-api/templates/deployment.yaml`, `charts/portal-api/templates/deployment.yaml`, `charts/console-api/templates/deployment.yaml`, `charts/core-api/tests/deployment_test.yaml`, `charts/postgres/templates/networkpolicy.yaml`, `charts/dr-agent/` (new chart: CronJob, status ConfigMap, NetworkPolicy, `tests/dr_agent_test.yaml`), `charts/sdg/Chart.yaml`, `charts/sdg/values.yaml`, `scripts/charts-test.sh`, `scripts/images-smoke.sh`, `.github/workflows/reusable-deploy.yml`, `.github/workflows/analysis.yml`.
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
- **As built (2026-12-16):**
  - The marker is bash and openssl, with no Node, so the gate and agent image is Alpine with `bash`, `curl`, `jq`, `openssl` and `kubectl` (`packages/database/dr-agent/`, built on GHCR). The envelope is shared-ui's shape with a DER signature over the domain `sdg-dr-state-v1`. `keyId` is the first 16 hex digits of the public key's SHA-256, so `DR_STATE_PUBLIC_KEYS` can hold several PEM keys for a rotation.
  - The public keys reach `scripts/deploy-values.sh` as `DR_STATE_PUBLIC_KEYS`, which it requires with `DR_ENABLED` and renders into `global.dr.publicKeys`. In U7 they became the repository variables `DR_STATE_PUBLIC_KEYS_TEST` and `DR_STATE_PUBLIC_KEYS_PROD`; U9's setup check should report them. The marker URL is `raw.githubusercontent.com/<repository>/dr-state/<target>.json`. GoldDR's agent probes `https://<release>.apps.gold.<domain>/`.
  - The agent keeps the highest sequence it accepted in `<release>-dr-status`, an empty ConfigMap the chart creates and the agent patches. The gate refuses any marker below that sequence. The fence scales the three APIs and sets `MAINTENANCE_MODE=on` on the edge Deployment. Patroni's state is read with `curl -k`, because it's informational and never a fencing input.
  - The DR fragments moved from `scripts/deploy-values.sh` to the sourced `scripts/deploy-values-dr.sh` to keep both under 300 lines.
  - Tests: `scripts/dr-state.test.sh` covers the marker, the compare-and-swap write against a local bare repository, the head check and the guard. `packages/database/dr-agent/dr-agent.test.sh` covers the gate and agent with stub `curl` and `kubectl`. Both run in Analysis's Workflows job with `deploy-preflight.test.sh`.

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
- **As built (2026-12-16):**
  - The marker's public keys are repository variables, one per target (`DR_STATE_PUBLIC_KEYS_TEST`, `DR_STATE_PUBLIC_KEYS_PROD`), as `SHARED_UI_FLOOR_*` are. The init jobs verify the marker before entering any environment, and the `prod` environment's variables can't be read before its approval. Per target, so TEST's key still can't sign a PROD marker that verifies.
  - `scripts/dr-state.sh plan <clone> <target>` is the resolver. It lists the repository's environments through the API (`actions: read`) and prints the order as step outputs. GoldDR's environments are `test-dr` and `prod-dr` (KTD9).
  - **Approval deviation:** release's approval job runs only while GoldDR is active. While Gold is active, Gold's own leg runs in `prod` and is the approval, as today, so a normal release still asks once. While GoldDR is active, the approval job gates the GoldDR leg, and Gold's standby leg in `prod` asks again. Either way no PROD leg runs before a `prod` approval. Sysdig monitoring runs only while Gold is active.
  - TEST and PROD now deploy by digest. The deploy looks up each tag's digest, or takes the caller's, renders `global.image.digests` (`IMAGE_DIGESTS`) and uploads `deployed-images-<target>[-golddr]`. PRs still deploy their tag. `scripts/deploy-values.sh` also takes `DR_GENERATION` (`backups.s3.generation`) and `DR_REPO2`; `detached` leaves repo2 out of the PostgresCluster, for primaries only.
  - The standby leg's job has `continue-on-error` and a `result` output (`deployed`, `skipped` or `failed`). The caller's notify job runs `bcgov/actions/workflow-notifier` on anything but deployed or skipped. An API that doesn't answer skips the leg with a warning.
  - The standby check runs in `scripts/deploy.sh`, not `reusable-tests.yml`, which needed no change: its smoke already takes the active leg's URLs. The edge must answer a 503 with `X-Robots-Tag: noindex`, and the dr-agent must report `standby_leader` after the deploy started, within 3 minutes. Until U9 grants the agent its Role, a standby leg fails this check and notifies.
  - While GoldDR is active and before failback rebuilds Gold, Gold's standby leg stops at the guard (Gold's cluster is a fenced primary) and notifies on every merge or release.
  - `scripts/deploy.test.sh` covers pending recovery, the rollback flag, the guard, the manifest patch and the standby check. It runs in Analysis with `shared-ui-manifest.test.sh`, which hadn't run in CI before.
  - For U13: a rollback dispatched on a tag cut before U7 runs that tag's own workflows, which don't know the marker. Once DR is on, roll back only to releases that include U7.

### U8. shared-ui re-signing on both sites

- **Goal:** GoldDR's shared-ui manifest stays fresh, so the header and footer work the moment GoldDR becomes active.
- **Why it stays:** releases and promotion already sign GoldDR's manifest, so this covers only GoldDR staying active for more than 90 days without a release. The review on 2026-12-16 kept it anyway, accepting that `prod-dr-resign` holds another copy of PROD's signing key, so the header and footer can't expire during a long stay on GoldDR.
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
- **As built (2026-12-16):**
  - The `check` job builds the matrix: Gold's two entries always, and GoldDR's (`test` in `test-dr`, `prod` in `prod-dr-resign`) only once their environments exist. A job naming a missing environment would create it, and a job's `if:` can't read `matrix`.
  - A GoldDR entry whose API doesn't answer skips its steps with a warning. A failure notifies, as Gold's do. Records are `shared-ui-manifest-<target>-golddr`.
  - A GoldDR entry fails until its site's first deploy has uploaded a record.
  - `scripts/setup-environments-shared-ui.sh` is unchanged. Setting up `prod-dr-resign` needs GoldDR's narrow token and an environment-level `OC_SERVER`, so it moved to U9 with `--cluster golddr`.

### U9. Setup scripts for GoldDR

- **Goal:** a person can create every GoldDR environment, token, key, Role and ruleset with the setup scripts without disturbing Gold's settings.
- **Requirements:** R1, R3, R8; KTD1, KTD7, KTD9.
- **Dependencies:** U6.
- **Files:** `scripts/setup-environments.sh`, `scripts/setup-openshift.sh`, `scripts/setup-environments-shared-ui.sh`, `scripts/setup-github.sh`.
- **Approach:**
  1. `setup-environments.sh --cluster golddr` manages the environments in KTD9, writing their variables at environment level.
     - It sets each environment's deployment policy explicitly and refuses to touch the repository `OC_SERVER` unless the current login is Gold.
     - `prod-failover` gets the `prod` environment's required reviewers, and the `v*` tag ruleset's bypass list is the same people (Q6).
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
- **As built (2026-12-16):**
  - The GoldDR parts live in sourced files: `scripts/setup-environments-dr.sh`, `scripts/setup-openshift-dr.sh` and `scripts/setup-github-dr.sh`. Each setup script is opt-in: `--cluster golddr` on the first two, and `--dr` on Gold and on `setup-github.sh`. Without them, each prints exactly what it did before (diffed against the committed script on Gold).
  - Both cluster-aware scripts stop when the login isn't on the named cluster, either way round. A GoldDR run branches off before any Gold scope, so it can't write the repository `OC_SERVER`.
  - Names the later units use:
    - `-failover` and `-dr-monitor`: `OC_NAMESPACE`, `OC_SERVER_GOLD`, `OC_SERVER_GOLDDR`, `OC_TOKEN_GOLD` and `OC_TOKEN_GOLDDR`; the monitor tokens come from `dr-monitor-token`.
    - The `-failover` environments also hold `DR_STATE_SIGNING_KEY` and `DR_STATE_DEPLOY_KEY`.
    - The deploy keys are titled `dr-state <target>`.
  - `test-dr` and `prod-dr` copy their counterpart's deploy variables (values not printed). `prod-dr` takes `prod`'s refs (`main`, `v*`).
  - The dr-agent Role covers only what `dr-agent.sh` does: the three API Deployments and their scale, and the edge Deployment. The plan also listed portal-web and console-web, which the agent never touches.
  - Roles are applied from JSON and replaced when their normalized rules differ. Both passed a server-side dry run on GoldDR's TEST namespace.
  - **Q6 needs a team:** rulesets can't name users as bypass actors, and `prod`'s reviewers are users today. Decided: the prod reviewers become one GitHub team (Q6). `release_tags_ruleset` uses `prod`'s reviewing teams; until the team reviews `prod`, it reports the users and creates nothing. A person creates the team, runs `scripts/setup-environments.sh --reviewers <org>/<team> --apply`, then `scripts/setup-github.sh --dr --apply`.
  - Previews run 2026-12-16 without `--apply`: GoldDR (48 changes, 18 to fix by hand), Gold `--dr` (20 changes, 18 to fix), OpenShift GoldDR (24 creations), OpenShift Gold `--dr` (14), GitHub `--dr` (create `dr-state`, plus 2 to fix for `release-tags`).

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
  - With the marker recording `repo2: detached`, the lag job alerts once a day and names `attach-repo2`.
  - A stale status ConfigMap, older than three agent runs, alerts as unknown rather than passing.
  - A lag state found while a Merge-group run is active doesn't alert.
  - With the marker naming Gold, the ready job posts nothing.
  - With GoldDR active and 24 healthy hourly runs, it posts ready; with 23, or one failure among 24, it doesn't.
- **Verification:** `scripts/dr-check.test.sh` and actionlint pass; a dispatched run against TEST's pair reports streaming.
- **As built (2026-12-16):**
  - **History:** each check keeps a rolling history (26 hours) in a 2-day artifact, `dr-check-<check>-<target>`. Each run downloads the newest one from `dr-checks.yml`'s own scheduled or dispatched runs on main, appends its result and uploads it again. A missing history starts a new count, which only delays an alert.
  - **Alerts:** each reason alerts once a streak, or once a day for a detached repo2, so the notifier's issue gets one comment per incident rather than one per run. Busy runs are left out of streaks and never alert. A run that fails alerts as "GoldDR checks failed".
  - **Probes:** the edge answers `/` (a 503 with `X-Robots-Tag: noindex` is the placeholder), and `GET /api/auth/me` stands for the portal API, since the edge doesn't serve `/healthz`. A 401 there means portal-api answered, and a 503 with `Retry-After` is maintenance. The OpenShift API counts as up on any HTTP answer.
  - **Lag:** compares the primary's `xlog.location` with the standby's `xlog.replayed_location` and `replication_state` from the agents' `patroni.json`. A report over 180 s old is unknown.
  - **Targets:** a target is checked only once its marker exists and verifies (`DR_STATE_PUBLIC_KEYS_<TARGET>`); the lag job also needs its `-dr-monitor` environment. Busy means an unfinished `merge.yml`, `release.yml`, `dr-promote.yml` or `dr-failback.yml` run.
  - **Notifier:** `notify_codeowners` at the pinned v0.17.1 takes `always`, `fallback` or `never`, so the `'true'` that `shared-ui-resign.yml` had on main (and U7's standby notify jobs copied) failed the step. They now use `always`, and `.github/codeowners` names the owners in place of the template's comments. The notifier reads it through the contents API, so the jobs need `contents: read` but no checkout.
  - `scripts/dr-check.test.sh` (29 cases) runs in Analysis. A probe of Gold's TEST hosts on 2026-12-16 classified all three as up.

### U11. Promote workflow

- **Goal:** one approved run turns GoldDR into the target's primary, losing no more than KTD11 allows, and tells the team where residents go.
- **Requirements:** R1, R2, R3, R5; KTD6, KTD7, KTD11, KTD12.
- **Dependencies:** U6, U7, U9.
- **Files:** `.github/workflows/dr-promote.yml`, `scripts/dr-promote.sh`, `scripts/dr-promote.test.sh`.
- **Approach:**
  1. `workflow_dispatch` with `target` (`test` or `prod`), `action` (`init`, `start`, `resume`, `abort` or `attach-repo2`), `override_reason`, a TEST-only `assume_gold_lost` that skips every Gold-side action and takes the unreachable branch, and a TEST-only `assume_repo2_lost` that treats OCIO as unreadable. Inputs reach commands and JSON only through quoted variables and `jq --arg`.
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
  - Gold unreachable and generation N unreadable, with no override reason: the run stops, naming OCIO.
  - Gold unreachable and generation N unreadable, with an override reason: the run promotes from the last streamed position, deploys without repo2, takes a full backup on repo1, and records `repo2: detached` and the loss window.
  - With repo2 detached, the pre-Helm guard passes a deploy without repo2 and stops one that would render it.
  - `attach-repo2` while OCIO is still unreadable refuses; once it answers, it re-adds repo2 at N+1, runs stanza-create and a full backup, and marks repo2 attached; a second run does nothing.
  - `assume_repo2_lost` on `prod` is refused.
  - The run suspends GoldDR's agent before the database patch.
  - The run patches `repo2-path` to N+1 before `standby.enabled`.
  - `resume` after the path patch doesn't patch it again.
  - `abort` before the database patch suspends Gold's agent, restores GoldDR's `repo2-path` and the marker, and un-fences Gold if this run fenced it.
  - `abort` after the database patch refuses and says to resume.
  - A login test failing for portal only resets portal's Secret.
- **Verification:** `scripts/dr-promote.test.sh` and actionlint pass; U14 runs it on TEST.
- **As built (2026-12-16):**
  - **Files:** the run is `scripts/dr-promote.sh`, with its preflight in `scripts/dr-promote-preflight.sh`. The primitives it shares with failback (U12) are in `scripts/dr-run-lib.sh`: per-site kubeconfigs, marker reads and compare-and-swap writes, the fence, probe pods and agent suspension. The database, backup, login, deploy and smoke steps are in `scripts/dr-run-steps.sh`. The tests' stub clusters and real marker branch are in `scripts/dr-run.test-lib.sh`, for U12 to reuse.
  - **Recorded steps:** `fence-gold` → `shutdown-gold` (reachable), or `catch-up-archive` → `catch-up-streamed` (unreachable, then degraded); then `repo2-path` (written with the flip: GoldDR active at N+1), `promote-db`, `backup`, `logins`, `deploy`, `smoke` and `resume-agent`. Abort works up to `promote-db` while GoldDR's spec is still a standby.
  - **Deviations:**
    - **Logins come before the deploy,** not after: Helm's `--wait` needs the APIs to log in. PGO has already reconciled the passwords once the database is writable, so the deploy starts the APIs fresh and no restart is needed.
    - **The deploy runs inside the approved job.** A separate job in `<target>-dr` would need a second PROD approval in the middle of the failover. `scripts/setup-environments.sh` copies the deploy variables into `<target>-failover`, along with each site's peer address as `DR_PEER_ADDRESS_<SITE>` and `DR_PEER_PORT_<SITE>`. The deploy keeps GoldDR's live shared-ui manifest, which U8's re-signer keeps fresh, so the job needs no shared-ui signing key.
    - **Cluster access:** the job logs in with the environment's long-lived tokens through one kubeconfig per site, and kubectl runs under the name `oc`. `action-oc-runner` mints 25-minute tokens, and a promote can run for longer.
    - **Read-only preflight before approval:** a `preflight` job in `<target>-dr-monitor` runs the read-only half before the approval, so PROD's approver sees it first. The approved job repeats it in full.
    - **Loss window:** it is GoldDR's last replayed commit time (`pg_last_xact_replay_timestamp()`), a lower bound taken from the data itself, rather than Gold's last successful probe.
    - **Reading the marker from inside a cluster (KTD7):** a probe pod built from the dr-agent's CronJob template (its image, service account and labels, so its egress rules apply) reads the marker; the Vault, registry and Keycloak preflight checks use the same probe pod. Before waiting out the cache, the run raises the agent's `highest-sequence` to the new marker's, so a stale cached marker is refused as a replay.
    - **Abort:** when Gold answers, abort restores Gold's database, APIs and edge to the release's Helm values, which keeps a pre-launch maintenance mode. When Gold doesn't answer, it says what a person must do.
    - **attach-repo2** redeploys the digests GoldDR's release runs now, from its Helm values.
    - **Resume:** resuming at `backup` takes another full backup. That is harmless, but it is the one step that may repeat.
  - **Checks:** `scripts/dr-promote.test.sh` has 62 cases covering every scenario above except the guard's, which is in `scripts/dr-state.test.sh`. Eight mutations were each caught. The setup preview against GoldDR shows the copied variables.
  - **Assumptions U14 must confirm on TEST:**
    - pgBackRest's `repo-ls` with repo2's options given in full works from the repo host while the cluster has no repo2.
    - `pg_switch_wal()` and the replay checks run through `oc exec` as the local superuser.
    - The probe pod is admitted under the restricted SCC.
    - The Vault health URL (`VAULT_HEALTH_URL`, default `https://vault.developer.gov.bc.ca/v1/sys/health`) is correct.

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
  - The preflight with the marker recording `repo2: detached` stops and names `attach-repo2`.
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
- **As built (2026-12-17):**
  - **Files:** the run is `scripts/dr-failback.sh`, with its preflight in `scripts/dr-failback-preflight.sh`. It uses U11's `scripts/dr-run-lib.sh` and `scripts/dr-run-steps.sh`. The preflight's reporting, `merge_idle` and the live-digest read (`live_digests`) moved there from promote, so both runs share them. The tests use `scripts/dr-run.test-lib.sh`, whose stubs now also model PVCs, deletes and redeploys.
  - **Recorded steps:** `tail`, then after the approval gate `keep-gold-pvc` (override only), `delete-gold`, `standby-gold` and `switchover`. Then `repo2-path`, written with the flip (Gold active at GoldDR's generation + 1), `promote-gold` (the point of no return), `backup`, `logins`, `deploy`, `smoke`, `resume-agent` and `rebuild-golddr`.
  - **Deviations:**
    - **Two approvals.** The gap needs Gold's database started, which needs the deploy tokens, so the preflight can't report it before the first approval. The `tail` job (`<target>-failover`) archives Gold's tail, reports the gap and stops (`APPROVAL_GATE`). The `rebuild` job, in the same environment, needs its own approval before anything is deleted. On `resume`, the read-only preflight job reads the phase, so a run past the tail asks for one approval, not two.
    - **Inputs:** `target`, `action` (`start`, `resume`, `abort`) and `override_reason`. `assume_gold_lost` and `assume_repo2_lost` don't apply, since failback needs Gold and generation N.
    - **Ready report:** the preflight reads the ready check's own history artifact (`dr-check-ready-<target>`). It needs a posted entry in Gold's current healthy streak, and the newest entry under 2 hours old.
    - **Gold's tail:** it waits for Gold's switched segment (`pg_walfile_name(pg_switch_wal())`) in generation N's `pgbackrest info`, then shuts Gold down again before the approval. Before starting Gold it checks that Gold's repo2-path is generation N's, so Gold's old timeline never reaches another generation.
    - **The gap:** `pg_wal_lsn_diff` between Gold's switch position and the fork for Gold's timeline in GoldDR's `.history` file, read with `pg_read_file`.
    - **Override path:** every Gold data PVC (`postgres-operator.crunchydata.com/data=postgres`) is kept, not only the former leader's, because a database that can't start names no leader. Each one loses its owner reference and PGO's labels and is labelled `sdg.gov.bc.ca/dr-kept-generation=<N>`.
    - **Switchover:** it is one recorded step. A resumed switchover starts GoldDR again behind its fence and captures the position again, because the marker can't hold the captured position (its `run` is only `kind` and `step`).
    - **Abort by live state:** A0 applies during the tail (Gold shut down behind its fence again). It refuses once a data PVC is kept. A1 applies at `standby-gold`, or at `switchover` while GoldDR is still running (Gold's standby is deleted). A2 applies at `switchover` after GoldDR is shut down. A3 applies after the flip (Gold's repo2-path goes back to GoldDR's generation and the marker back to GoldDR). A1–A3 suspend GoldDR's agent first and resume it under KTD7's rule. Gold's agent is un-suspended directly, since Gold is then a standby or empty. A2 and A3 keep Gold's standby.
    - **Gold already a standby or empty** (after an earlier abort): the tail is skipped and the run starts at `standby-gold`.
    - **Digests:** Gold's deploys use GoldDR's live Helm digests, and GoldDR's rebuild uses Gold's.
  - **Checks:** `scripts/dr-failback.test.sh` has 61 cases covering every scenario above. Six mutations were each caught: no received check, the wrong generation, no agent suspension on abort, a skipped tail, a capture before the fence, and no override required. `scripts/dr-promote.test.sh` still passes after the refactor.
  - **Assumptions U14 must confirm on TEST:**
    - PGO's instance data PVCs carry `postgres-operator.crunchydata.com/data=postgres`, and losing the owner reference and labels keeps them through the cluster's delete.
    - `pg_read_file('pg_wal/<tli>.history')` works through `oc exec` as the local superuser.
    - Gold's standby bootstraps from GoldDR's generation in OCIO, which promote's full backup filled.

### U13. Runbooks and reference docs

- **Goal:** the people running SDG can set up, check, promote, fail back and rotate secrets for the GoldDR pair from the docs alone.
- **Requirements:** R13.
- **Dependencies:** U2–U12.
- **Files:** `docs/runbooks/database-backup-restore.md`, `docs/runbooks/incident-response.md`, `docs/runbooks/secrets-rotation.md`, `docs/runbooks/first-prod-deploy.md`, `docs/runbooks/releases.md`, `docs/architecture.md`, `docs/asset-register.md`, `docs/data-at-rest.md`, `DEVELOPER.md`, `AGENTS.md`, `charts/README.md`, `packages/shared-ui/README.md`, `scripts/restore-check.sh`.
- **Approach:**
  1. **Backup runbook:**
     - First-time GoldDR setup: CA and Secrets from Vault, the pgBackRest Secret with Gold's repo2 cipher pass, environments, the claim and the peer variables.
     - Procedure D (promote) and E (failback), and reduced HA while GoldDR is active.
     - Promotion with OCIO down: the override, what the loss window means, repo1-only protection, and `attach-repo2` once OCIO is back.
     - Repo2 generations, including expiring a frozen one after a successful failback and the retention period.
     - Procedure A pins the target timeline when it restores from a frozen generation.
     - Running promote's `init` before `DR_ENABLED` is set, and mounting or deleting a PVC kept by a failback override.
     - Repeating the F5 login-rejection check after each OpenShift or PGO upgrade.
  2. **Incident response:** the "Gold cluster unavailable" row points at procedure D, its invocation criteria (who approves, what the probe alert means) and the partner-notification step.
  3. **Secrets rotation:** each target's CA and where its private key is kept, the server, replication and tunnel certificates and their lifetimes, the dual-CA rotation, the marker signing and deploy keys, and the new token kinds.
  4. **Reference docs:** the asset register, architecture and data-at-rest inventories list the GoldDR hosts, the claim, the marker branch and its rulesets, the CA key custody, and the new Secrets and certificates.
  5. **DEVELOPER.md:** new variables and environments in its tables, plus the Keycloak redirect URIs for the GoldDR hosts. Register those URIs well before PROD is enabled, because SSO's DR cluster runs from a snapshot, and never change the integration while SSO is in DR mode (Q1).
  6. **AGENTS.md:** a GoldDR bullet beside the backups bullet. **charts/README.md:** the standby role. **shared-ui README:** the GoldDR hosts for partners' CSP.
  7. **restore-check.sh** reads the repo2 generation from the marker.
- **Patterns to follow:** the existing runbook procedure format and run-through log; AGENTS.md's one-dense-bullet-per-rule style.
- **Test expectation:** none -- documentation, apart from `scripts/restore-check.sh`, whose path change U14 exercises with procedure A.
- **Verification:** each new variable, environment, Secret and workflow appears in DEVELOPER.md or the runbooks; `pnpm format:check` passes.
- **As built (2026-12-17):**
  - **Backup runbook:** a new section, GoldDR warm standby, covers how it works, reduced protection, first-time setup (10 steps, TEST first), TLS certificates, checking the standby (the F5 refusal check included) and repo2 generations (expiry with an S3 client, never the current generation or the one before a failback). Procedures D (when to promote, running it, with OCIO down, while GoldDR is active) and E (the tail, the gap, the two approvals, aborts, kept PVCs) sit after C. Procedure A gains restoring from a frozen generation with `--target-timeline=current`. The file is now about 650 lines; the scripts' messages point at procedures D and E there, so it stays one runbook.
  - **Choices the plan left open:**
    - The certificates are ECDSA P-256 signed with SHA-384, matching PGO's own. The CA lasts 5 years and each leaf 1 year, renewed with the yearly secrets.
    - Leaf keys are in Vault at `<role>/[test/]postgres-tls` and `pg-tunnel-tls`. The CA key is kept offline, under the same custody as the shared-ui backup keys.
    - The peer addresses are read from `oc describe transportserverclaim` on Gold.
  - **Incident response:** a "Gold cluster unavailable" row (procedure D, its criteria, the approver), a lagging-standby row, a partner-notification paragraph, and promote and failback in the yearly exercise.
  - **Secrets rotation:** a GoldDR table covering the CA, the leaves, the marker's signing and deploy keys, and the four kinds of DR token.
  - **Reference docs:** the asset register lists the GoldDR standby, the tunnel, the claim, the fence, the `dr-state` branch and its rulesets, and the CA's custody. data-at-rest adds the CA, the tunnel certificates and the marker keys, plus an open item on GoldDR's storage encryption. architecture adds a GoldDR deployment view, two data-in-transit rows and the custom Postgres certificates.
  - **DEVELOPER.md:** rows for the new variables, environments and Secrets; a GoldDR section with the Keycloak redirect URIs and the SSO DR-mode rule (Q1); the GoldDR workflows; and the merge's standby leg. Its pre-existing link to the deployment-branches table is fixed.
  - **releases and first-prod-deploy:** the release order while either site is active, the rollback limit (only releases with U7), and enabling PROD's standby only after TEST's rehearsal.
  - **AGENTS.md, charts/README.md and the shared-ui README:** a GoldDR bullet, the standby role, and GoldDR's portal and gateway hosts for partners' CSP.
  - **`scripts/restore-check.sh`:** it verifies the marker and reads the active site and generation from it. It stops when repo2 is detached or the login is on the other cluster. Without a marker it behaves as before. U14 exercises it with procedure A.

### U14. TEST rehearsal

- **Goal:** the whole cycle works on TEST, with RPO and RTO measured, before PROD is enabled.
- **Requirements:** R12; covers R1–R5, R9–R11.
- **Dependencies:** U13 merged; Q2–Q5 answered for TEST; Q1 answered before PROD.
- **Files:** `docs/runbooks/database-backup-restore.md` (run-through log rows).
- **Approach:** a person, with a second person watching, runs:
  1. TEST's TLS switch on Gold with the dual-CA bundle, with TEST temporarily at `replicas: 2` so in-cluster replication is exercised.
  2. The claim and both-way connectivity through the tunnel. From a SPAN-BC host outside both clusters, through the F5: a TLS connection without a client certificate, and one with a certificate from the other target's CA, are both refused by the tunnel with no new backend in `pg_stat_activity`. While that host holds 1,200 stalled connections against the VIP, more than both pods' 500 each, the APIs keep working, Postgres's connection count stays put, and an established replication stream keeps streaming. Delete one tunnel pod while streaming: the standby reconnects through the other within a minute, and the drain respects the budget. Record the source address the tunnel logs for F5 traffic (expected `100.64.0.x`, Q2).
  3. GoldDR's standby bootstrap, confirming `streaming`, and that GoldDR's operator picked the same Postgres and pgBackRest images as Gold's for the same values (Q4).
  4. A link cut longer than `wal_keep_size`, confirming the repo2 fallback and the return to streaming.
  5. A write marker just before the tunnel link is cut, then promote with `assume_gold_lost` while Gold keeps running: measure RPO from the marker and RTO from approval, including the marker cache's share. Confirm generation N holds no `00000002.history`.
  6. A deploy while GoldDR is active, proving the role holds. Delete GoldDR's leader pod once and confirm it returns as a writable leader, not a standby (PGO #4567).
  7. With the marker naming GoldDR, Gold's agent and gate fence the still-running Gold.
  8. Failback, with zero lost writes, and the end-against-fork gap reported.
  9. A deploy after failback, then the same leader-pod restart check on Gold.
  10. A second promotion with `assume_gold_lost` and `assume_repo2_lost` and an override reason, confirming the repo1 backup, `repo2: detached` and a deploy that keeps repo2 out. Then `attach-repo2`, confirming N+1's stanza and full backup, and a failback.
  11. Record the raw marker endpoint's observed cache lifetime, and any rate limiting seen from each cluster's egress.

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

None open.

### Resolved in the 2026-12-16 review

- R5 now limits abort to steps before the database promotion; after it, a run only resumes.
- The full-day streaming criterion is checked once PROD is enabled, after this work.
- Promotion may run without OCIO, with an override: repo2 is detached, repo1 alone protects the site, and `attach-repo2` restores it (KTD6, KTD11). Q1's stop condition no longer covers OCIO.
- U8 is kept (see U8, Why it stays).
