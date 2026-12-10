---
title: Egress Rules - Plan
type: feat
date: 2026-12-10
topic: egress-rules
artifact_contract: ce-unified-plan/v1
product_contract_source: ticket
execution: code
---

# Egress Rules - Plan

## Goal Capsule

- **Objective:** Every pod the charts deploy may open only the connections it needs. Today each chart's NetworkPolicy has `policyTypes: [Ingress]`, so outbound traffic is unrestricted. This plan covers SDG-777 (parent SDG-776: ASRA-C24–C26 / PR.DS-2).
- **Means:** Add `Egress` to every chart's NetworkPolicy, with default-deny outbound plus allow rules built from shared helpers in the common library (`charts/common/templates/_egress.tpl`).
- **Authority:** The ticket's acceptance ("implement egress rules to strengthen security posture") and AGENTS.md's chart rules (map values with platform defaults stay `{}` and fall back in the template; charts never create RBAC; observability is opt-in).
- **Stop Conditions:** Stop and ask if a rule would need RBAC, a namespace label the deploy account can't set, or a change to OpenShift or GitHub settings.
- **Execution Profile:** One pull request, five units (U1–U5).
- **Ownership:** `ce-work` implements U1–U5 and runs the Verification Contract. A PR deploy on OpenShift is the only end-to-end proof (Risks).
- **Open blockers:** None. The ticket names a `notification-api` chart; there is none in `charts/`, so it is out of scope.

---

## Product Contract

### Summary

Each workload gets an egress allow-list. Static servers (portal-web, console-web, shared-ui) get none. The edge reaches only its upstreams. The BFFs reach core-api, Postgres and Keycloak/Vault over HTTPS. core-api reaches Postgres and Keycloak. gateway-api reaches only core-api. Postgres reaches its own pods and the Kubernetes API. Each observability component reaches only its peers. Every policy that resolves a name allows cluster DNS. OTLP and Faro egress to Alloy render only when `global.observability.collectorHost` is set.

### Requirements

- R1. Every NetworkPolicy the charts render lists `Egress` in `policyTypes`.
- R2. Each workload's egress allows exactly the destinations in the table below and nothing else.
- R3. Egress to Alloy (OTLP 4318, Faro 12347) renders only when `global.observability.collectorHost` is set, and selects Alloy's pods in the collector's namespace.
- R4. External egress (Keycloak, Vault) is TCP 443 to non-private addresses by default and can be replaced per chart or per release.
- R5. Cluster DNS and the Kubernetes API have OpenShift defaults that a non-OpenShift cluster can replace without editing templates.
- R6. No chart creates RBAC or needs a new value to keep rendering.

| Workload                           | Destination                                               | Port                                          | Why                                                                                               | Evidence                                                                                                  |
| ---------------------------------- | --------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| portal-web, console-web, shared-ui | none                                                      |                                               | Caddy static servers: `admin off`, `auto_https off`, no `reverse_proxy`                           | `apps/portal-web/Caddyfile`, `apps/console-web/Caddyfile`, `packages/shared-ui/Caddyfile`                 |
| edge                               | DNS                                                       | 53/5353 UDP+TCP                               | resolves upstream Service names                                                                   | `charts/edge/values.yaml` `upstreams`                                                                     |
| edge                               | portal-api, console-api, gateway-api                      | 3000                                          | `api_proxy` upstreams                                                                             | `apps/portal-web/caddy/Caddyfile`, `charts/edge/templates/deployment.yaml`                                |
| edge                               | portal-web, console-web, shared-ui                        | 8080                                          | `reverse_proxy` upstreams                                                                         | same                                                                                                      |
| edge                               | Alloy (collector namespace), only with `collectorHost`    | 12347                                         | `/collect` proxies to `FARO_COLLECTOR_URL`                                                        | `apps/portal-web/caddy/common.caddy` `collect_on`                                                         |
| portal-api, console-api            | DNS                                                       | 53/5353                                       | core-api, Postgres and Keycloak names                                                             |                                                                                                           |
| portal-api, console-api            | core-api                                                  | 3000                                          | `CORE_API_URL` forwarding and principal upsert                                                    | `charts/portal-api/templates/configmap.yaml`                                                              |
| portal-api, console-api            | Postgres cluster pods                                     | 5432                                          | sessions (app and `migrate` initContainer)                                                        | `charts/portal-api/templates/deployment.yaml`, `common.databaseUrlEnv`                                    |
| portal-api, console-api            | external                                                  | 443                                           | Keycloak (openid-client discovery, token, end-session) and the Vault Agent init container (Vault) | `packages/bff-core/src/auth/auth.controller.ts`, `portal-api.vaultAnnotations`                            |
| portal-api, console-api            | Alloy, only with `collectorHost`                          | 4318                                          | `OTEL_EXPORTER_OTLP_ENDPOINT`                                                                     | the configmaps                                                                                            |
| core-api                           | DNS; Postgres 5432; external 443; Alloy 4318 (opt-in)     |                                               | migrator and app on the `core` login; discovery, JWKS and userinfo from Keycloak; OTLP            | `apps/core-api/src/auth/auth.module.ts`, `userinfo.client.ts`, `charts/core-api/templates/configmap.yaml` |
| gateway-api                        | DNS; core-api 3000; Alloy 4318 (opt-in)                   |                                               | forwards to `CORE_API_URL`; no database, secret or Keycloak call (KTD12)                          | `charts/gateway-api/templates/configmap.yaml`, AGENTS.md                                                  |
| postgres (all PGO pods)            | DNS                                                       | 53/5353                                       | pgBackRest reaches the repo host and instances by pod DNS name                                    | PGO v5                                                                                                    |
| postgres                           | the cluster's own pods                                    | any                                           | replication 5432, Patroni REST 8008, pgBackRest TLS 8432 (mirrors the existing ingress rule)      | `charts/postgres/templates/networkpolicy.yaml`                                                            |
| postgres                           | Kubernetes API                                            | 6443 (and 443 to the `kubernetes` Service IP) | Patroni's Kubernetes DCS (leader election); PGO backup Jobs exec through the API                  | `charts/postgres/templates/postgrescluster.yaml` (PGO-managed Patroni)                                    |
| alloy                              | DNS; Prometheus 9090, Loki 3100, Tempo 4318               |                                               | remote write, OTLP logs/Faro to Loki, traces to Tempo                                             | `charts/observability/files/alloy/common.alloy`                                                           |
| alloy                              | `part-of: sdg` pods in the source namespaces              | `networkPolicy.scrapePorts` (3000, 3003)      | scrapes the annotated `/metrics` ports                                                            | `files/alloy/kubernetes/metrics.alloy`, `common.scrapeAnnotations` callers                                |
| alloy                              | Kubernetes API                                            | 6443 (+443 Service IP)                        | `discovery.kubernetes` pod discovery                                                              | `files/alloy/kubernetes/metrics.alloy`                                                                    |
| grafana                            | DNS; Prometheus 9090, Loki 3100, Tempo 3200; external 443 |                                               | datasources; Keycloak token and userinfo; Vault Agent                                             | `files/grafana/provisioning/datasources/datasources.yaml`, `templates/_grafana.tpl`                       |
| tempo                              | DNS; Prometheus 9090                                      |                                               | metrics generator remote write                                                                    | `files/tempo/tempo.yaml`                                                                                  |
| prometheus, loki                   | DNS only                                                  |                                               | Prometheus scrapes only `localhost`; Loki's ring is in memory                                     | `files/prometheus/prometheus.yaml`, `files/loki/loki.yaml`                                                |

### Key Decisions

- **External egress is an IP rule, not a hostname rule.** NetworkPolicy can't match hostnames. The default is TCP 443 to `0.0.0.0/0` except the private, CGNAT and link-local ranges (`10.0.0.0/8`, `100.64.0.0/10`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`). That keeps in-cluster pods (pod and Service networks), OVN's join subnet and cloud metadata off the HTTPS rule. Only the charts that call Keycloak or Vault get it (portal-api, console-api, core-api, Grafana). `networkPolicy.externalEgress` (per chart) or `global.networkPolicy.externalEgress` (per release, per environment) replaces the default with a list of `{ cidr, except, ports }`, e.g. the gov.bc.ca ranges once the platform team confirms them. Hostname control (an EgressFirewall) needs cluster-admin and is out of scope.
- **Platform defaults live in the template.** DNS (`networkPolicy.dnsNamespaceSelector`, default `kubernetes.io/metadata.name: openshift-dns`, ports 5353 and 53 on UDP and TCP), external egress and the Kubernetes API (`networkPolicy.kubeApiEgress`, default TCP 6443 anywhere plus TCP 443 to `172.30.0.1/32`) each resolve chart value, then `global.networkPolicy.<key>`, then the OpenShift default, following AGENTS.md's map rule. OVN-Kubernetes matches egress after Service DNAT, so DNS is the DNS pods' 5353 and the API is the control plane's 6443; the Service ports are kept for CNIs that match before DNAT.
- **Peers are selected by label, never by IP.** Same-release peers use `common.peerSelectorLabels`; Postgres uses PGO's `postgres-operator.crunchydata.com/cluster` label, from a new `database.clusterName` value (default `<release>-postgres`, like `database.secretName`).
- **Alloy's namespace comes from `collectorHost`.** `observability-alloy.<namespace>.svc` names it; a bare Service name means the release's own namespace. Any other shape fails the render, so a wrong host can't silently drop telemetry.
- **Static servers get `egress: []`.** They make no connection, not even DNS.

### Scope Boundaries

- No EgressFirewall, AdminNetworkPolicy or namespace-wide default-deny (cluster-admin, or a person's setup script).
- No change to ingress rules.
- No `notification-api`: no such chart exists.

---

## Implementation Units

### U1. Common helpers

- **Files:** `charts/common/templates/_egress.tpl` (new; `_helpers.tpl` would pass the 300-line limit).
- **Approach:** add `common.networkPolicySetting` (chart → global → default), `common.dnsEgressRule`, `common.peerEgressRule` (`name`, `ports`), `common.postgresEgressRule`, `common.ipBlockEgressRules`, `common.externalEgressRule`, `common.kubeApiEgressRule`, `common.collectorEgressRule` (`port`).
- **Verification:** each chart's tests (U2–U4) render them.

### U2. App charts

- **Files:** `charts/{portal-api,console-api,core-api,gateway-api,edge,portal-web,console-web,shared-ui}/templates/networkpolicy.yaml`, their `values.yaml` (documented keys, `database.clusterName`), new `tests/egress_test.yaml` per chart, and the `policyTypes` assertion in the static servers' existing suites.
- **Test scenarios:** exact `spec.egress` by default; the Alloy rule appears only with `collectorHost`, in its namespace; overrides replace DNS and external defaults; the edge lists only the upstreams that are set.

### U3. Postgres

- **Files:** `charts/postgres/templates/networkpolicy.yaml`, `values.yaml`, `tests/postgres_test.yaml`.
- **Test scenarios:** exact egress: DNS, own cluster pods, Kubernetes API; `kubeApiEgress` override.

### U4. Observability

- **Files:** `charts/observability/templates/networkpolicy.yaml`, `values.yaml`, `tests/observability_test.yaml`.
- **Approach:** Alloy, Grafana and backends get `Egress`; a fourth policy lets Tempo reach Prometheus.
- **Test scenarios:** exact egress for each policy; scrape ports configurable.

### U5. Guard and docs

- **Files:** `scripts/charts-test.sh` (every rendered NetworkPolicy lists Egress), `charts/sdg/values.yaml` (`global.networkPolicy`), `charts/README.md`, `AGENTS.md`, `SECURITY.md` (network segmentation row).

---

## Verification Contract

| Check                   | Command                                                                         |
| ----------------------- | ------------------------------------------------------------------------------- |
| Lint, unit, kubeconform | `pnpm test:charts`                                                              |
| Format                  | `pnpm format:check`                                                             |
| Rendered policies       | `helm template` of `charts/sdg` with each `values-<env>.yaml` and deploy values |

## Risks (PR deploy on OpenShift)

- Patroni and Alloy reach the API only if the control plane listens on 6443 at the address OVN sees. Check the primary elects (`oc get pods -l postgres-operator.crunchydata.com/role=master`) and Alloy's targets appear.
- Keycloak (loginproxy.gov.bc.ca) and Vault (vault.developer.gov.bc.ca) must resolve to non-private addresses; if either resolves into `10/8` or `172.16/12` from the cluster, set `global.networkPolicy.externalEgress`.
- DNS must be served from the `openshift-dns` namespace on 5353.
- pgBackRest backups (TEST, PROD) exercise the Job path; PRs run without backups, so TEST is the first proof.
