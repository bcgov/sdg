# ADR 0002: Warm standby on GoldDR, with person-approved failover and failback

- **Status:** Proposed
- **Date:** 2026-12-16
- **Deciders:** SDG portal team
- **Product team:** SDG portal
- **Related:** SDG-781, SDG-801, SDG-758, SDG-784, `docs/runbooks/database-backup-restore.md`,
  `docs/runbooks/incident-response.md`, `docs/plans/2026-12-10-1509-feat-encrypted-backups-plan.md`,
  `docs/plans/2026-12-16-1156-feat-golddr-warm-standby-plan.md` (lands with SDG-801), `charts/postgres`

## Context

SDG runs every environment on BC Gov's Gold OpenShift cluster (plate d62e77: `d62e77-dev`, `-test`, `-prod`), in one
data centre in Kamloops. GoldDR is Gold's fallback cluster, in Calgary. SDG's `d62e77` namespaces exist on GoldDR, with
the same quota as Gold, but nothing runs there yet.

Today's resilience, all inside Gold:

- **Database:** a Crunchy PGO `PostgresCluster` per environment. PROD runs a Patroni standby (`replicas: 2`) that takes
  over in under a minute when the primary's pod or node is lost. The chart sets no pod anti-affinity, so the
  scheduler, not SDG, decides whether the two instances share a node.
- **Backups:** pgBackRest, encrypted (`aes-256-cbc`) before the data leaves the pod, to two repos: repo1 on a PVC in the
  namespace and repo2 in OCIO Object Storage (S3), off the cluster. WAL is archived at least every 5 minutes.
  The passphrases and S3 keys are kept in Vault.
- **Recovery procedures** (backup runbook): A restores repo2 into a scratch cluster, B restores in place to a point in
  time, and C rebuilds a lost namespace from repo2. All three run on Gold; A and C have been rehearsed.
- **Objectives:** RPO 5 minutes, RTO 1 hour during business hours, for the loss of a pod, a node, the data or the
  namespace.
- **Apps:** the BFFs and gateway-api forward to core-api with a 10-second timeout and answer 503 when core-api is down
  or slow; there is no circuit breaker.

A Gold-wide outage takes SDG down, with nothing to recover onto. SDG-781 needs a recovery procedure, ownership,
invocation criteria and exercise evidence for ISRA PR.IP-9/10, and a whole-Gold outage is the gap in that evidence.

What GoldDR offers, checked on 2026-12-16:

- **Shared services in Calgary:** Vault has a disaster-recovery instance there; Artifactory has a Gold DR instance with
  federated project repositories; SSO (Keycloak's loginproxy) fails over automatically to a Calgary cluster, typically
  within 15 minutes, running from a backup snapshot. OCIO reports that Object Storage mirrors Kamloops to Calgary;
  whether SDG's buckets are mirrored, and how far behind, is still to be confirmed. A pod on GoldDR already logs in to
  Vault with SDG's roles.
- **Cross-cluster TCP:** Platform Services' Porter operator gives a self-service `TransportServerClaim` between Gold
  and GoldDR, made for uses such as database replication. Its F5 address is reachable by every host on SPAN-BC, the
  government's internal network, and a NetworkPolicy can't narrow that.
- **Database service:** the Private Cloud database service (DBaaS), which would replicate across data centres for us,
  is still not available.

## Decision

We will run a warm standby of TEST and of PROD on GoldDR. A Crunchy PGO standby cluster on GoldDR streams from Gold
through a mutual-TLS tunnel behind one cross-cluster `TransportServerClaim`, and replays repo2 when streaming stops.
A person approves one workflow run to promote GoldDR, and another to fail back once Gold is healthy; nothing fails
over on its own. A signed marker on a protected branch, outside both data centres, records which site is active, and
each site fences itself against it. Residents move to the GoldDR URLs at failover; there is no shared hostname yet.

Until the TEST rehearsal passes and PROD's standby is enabled, SDG still runs in one data centre, as described in
Context.

## Options considered

### Option 1: A warm standby on GoldDR, streaming from Gold (chosen)

- Pros: a data-centre outage becomes a failover within minutes of an approved run, losing seconds of writes while
  streaming; GoldDR's namespaces and Calgary instances of the shared services already exist; it uses PGO's own standby
  cluster and the platform's cross-cluster TCP; promotion and failback run as rehearsed workflows, not by hand.
- Cons: a second PGO cluster, a tunnel, a marker, certificates from a CA per target and new GitHub environments to run;
  failover changes URLs; GoldDR runs one database instance while active; promotion and failback need a rehearsal now
  and a drill each year.

### Option 2: Single data centre, recovery from off-cluster backups

The first draft of this ADR chose this.

- Pros: built and rehearsed; one cluster to run.
- Cons: a Gold-wide outage takes SDG down with no RTO; recovering on another cluster has no runbook and has never been
  tried; it leaves SDG-781's evidence gap open.

### Option 3: A pilot light restored from repo2, or a standby replaying only repo2

- Pros: no cross-cluster network path; less running on GoldDR.
- Cons: both lose up to 5 minutes of writes (the WAL archive interval), and a pilot light adds a full restore to the
  recovery time.

### Option 4: Wait for the Private Cloud DBaaS

- Pros: cross-data-centre replication run by the platform.
- Cons: not available, and no date.

## Consequences

- **Positive:** once PROD's standby is enabled, losing Gold is recoverable on GoldDR within minutes of an approved run.
  Writes lost are seconds while streaming, and at most 5 minutes when streaming had already fallen back to repo2.
  A Gold that comes back unattended stays fenced, so there are never two writable primaries the marker knows about.
  Every release keeps both sites on the same images. Failback returns PROD to Gold without losing writes, and reports
  anything Gold alone committed.
- **Negative:**
  - **Until PROD is enabled:** nothing changes. If Gold as a whole is down, SDG is down, maintenance mode included (the
    edge runs on Gold), and no RTO is promised. What exists for that case today: repo2's backups and WAL, held off the
    cluster; the charts, images and deploy workflows; and empty namespaces on GoldDR. What doesn't: Vault access and
    deploy settings for GoldDR, hosts and Keycloak redirect URIs there, a runbook, or a rehearsal. If Gold were lost
    for good, data written after the last archived WAL segment (up to 5 minutes) would be lost too.
  - **Failover changes URLs** to the `apps.golddr` hosts. Partner sites that load the shared header and footer, and
    gateway callers, keep pointing at Gold until they switch.
  - **Reduced protection while on GoldDR:** one database instance, no in-cluster standby, until failback.
  - **Sign-in depends on others:** residents can't sign in while BC Services Card is down, and its behaviour in a
    Kamloops outage is undocumented. SSO's Calgary cluster runs from a snapshot, so GoldDR's redirect URIs must be
    registered well before they're needed, and the integration must not change while SSO runs from Calgary.
  - **Accepted: a partition the marker can't see.** A Gold that residents can still reach, but that neither GitHub nor
    GoldDR can reach, isn't fenced until it can read the marker, and isn't detected by the promotion checks. Its writes
    diverge until failback reports and keeps them. Closing this needs a third-site witness.
  - **Accepted: a flood can slow replication.** Any SPAN-BC host can open connections to the tunnel. It can't reach
    Postgres without the tunnel's client certificate, but by keeping the tunnel full it could stop the standby
    reconnecting, which then falls back to repo2's pace (up to 5 minutes behind). The lag check alerts.
  - **If OCIO is unreachable at promotion:** promotion can still run, with a recorded reason, using what GoldDR
    streamed. The writes lost are then not bounded by the 5-minute archive interval, and the site is protected only by
    its own PVC backups until repo2 is attached again.
  - **More to run:** the standby, tunnel, marker, fence, certificates and their CA custody, new GitHub environments,
    scheduled checks, and a yearly drill.
- **Follow-up work:**
  - SDG-801 builds this; its TEST rehearsal measures RPO and RTO before PROD is enabled.
  - Confirm with OCIO whether `sdgtst` and `sdgprd` are mirrored to Calgary, and with Platform Services whether Gold
    and GoldDR always run the same PGO version.
  - A PROD failover and failback drill after launch, under the yearly exercise rule in the incident-response runbook.
  - A shared hostname behind GSLB, so failover needs no URL change; revisit automatic failover with it.
  - Consider pod anti-affinity for PROD's two database instances.

## Notes

Rewritten on 2026-12-16, before acceptance: the first draft, dated 2026-12-14, chose a single data centre (Option 2).
Automatic failover was also considered and rejected: without a witness at a third site, it can't tell a Gold outage
from a broken link between the clusters.

Revisit when the Private Cloud DBaaS is available, when SDG gets a shared hostname behind GSLB, if SDG's availability
target changes, or after any Gold-wide outage or failover.
