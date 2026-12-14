# ADR 0002: Single-data-centre high availability, with recovery from off-cluster backups

- **Status:** Proposed
- **Date:** 2026-12-14
- **Deciders:** SDG portal team
- **Product team:** SDG portal
- **Related:** SDG-781, SDG-758, SDG-784, `docs/runbooks/database-backup-restore.md`,
  `docs/runbooks/incident-response.md`, `docs/plans/2026-12-10-1509-feat-encrypted-backups-plan.md`, `charts/postgres`

## Context

SDG runs every environment on BC Gov's Gold OpenShift cluster (plate d62e77: `d62e77-dev`, `-test`, `-prod`), which
sits in one data centre. Platform Services runs GoldDR as Gold's fallback cluster in another data centre, but SDG has no namespaces, deploys
or data there.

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
- **Apps:** the BFFs and gateway-api forward to core-api with a 10-second timeout and answers 503 when core-api is down or slow; there is no
  circuit breaker.

Running active-active (or a warm standby) across data centres needs a Postgres that replicates between clusters.
Platform Services plans a Private Cloud database service (DBaaS) that would provide one; it isn't available yet. Doing
it ourselves would mean a second PGO cluster on GoldDR, replication over the network between clusters, a second set of
namespaces, Vault access and hosts, and failover routing, for one small team to run.

## Decision

We will run SDG in one data centre: high availability inside Gold (the Patroni standby in PROD), and recovery from the
encrypted, off-cluster backups in repo2. Active-active or a standby in a second data centre is deferred until the
Private Cloud DBaaS is available, when this decision is revisited.

## Options considered

### Option 1: Single data centre, recovery from off-cluster backups (chosen)

- Pros: what is built and rehearsed today; one cluster to run; the backups leave the cluster encrypted, so a lost
  namespace or cluster doesn't lose the data.
- Cons: a Gold-wide outage takes SDG down; recovering on another cluster has no runbook and has never been tried.

### Option 2: A warm standby on GoldDR, built by the team now

- Pros: a data-centre outage becomes a failover instead of an outage.
- Cons: a second PGO cluster and cross-cluster replication to build and run; namespaces, Vault, hosts, Keycloak
  clients and failover routing to duplicate; more than the team can run before launch, and likely replaced by DBaaS.

### Option 3: Wait for the Private Cloud DBaaS

- Pros: replication across data centres run by the platform.
- Cons: not available yet.

## Consequences

- **Positive:** the database survives the loss of a pod or node (failover) and of its data or namespace (restore from
  repo2), within the stated RPO and RTO; rehearsed (backup runbook, run-through log).
- **Negative:** if Gold as a whole is down, SDG is down, maintenance mode included (the edge runs on Gold), until Gold
  returns. The RPO and RTO above don't apply to that case: no RTO is promised. What exists for it: repo2's backups and
  WAL, held off the cluster, and the charts, images and deploy workflows to install SDG on a cluster. What doesn't: a
  namespace on GoldDR (or any other cluster), its Vault access and `OC_SERVER`, hosts and Keycloak redirect URIs,
  a runbook, or a rehearsal. Whether OCIO Object Storage is itself in a different data centre from Gold is not recorded
  here; confirm it with OCIO before relying on repo2 for a data-centre loss. If Gold were lost for good, data written
  after the last archived WAL segment (up to 5 minutes) would be lost too.
- **Follow-up work:** confirm where OCIO Object Storage keeps repo2's data; decide whether SDG needs a documented
  rebuild on GoldDR (procedure C adapted for a new namespace) before DBaaS; consider pod anti-affinity for
  PROD's two database instances; revisit this ADR when DBaaS is offered.

## Notes

Revisit when the Private Cloud DBaaS is available, if SDG's availability target changes, or after any Gold-wide outage.
