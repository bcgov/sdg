# Helm charts

Deploy the portal to Kubernetes/OpenShift. Deploy workflows: DEVELOPER.md, Workflows.

| Chart           | Deploys                                                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `common`        | Library: names (`<release>-<chart>`), labels, image refs, restricted-SCC security contexts                |
| `portal-web`    | The SPA on Caddy (:8080)                                                                                  |
| `portal-api`    | The resident BFF on bff-core (:3000), forwarding to core-api; its sessions migration as initContainer     |
| `console-web`   | The console SPA on Caddy (:8080): everything on the console host but `/api`                               |
| `console-api`   | The console's BFF on bff-core (:3000, the console host's `/api`); its sessions migration likewise         |
| `gateway-api`   | The service accounts' forwarder on server-core (:3000, the gateway host's `/api`); no database or secret  |
| `core-api`      | The NestJS service owning the business rules (:3000; only the forwarders reach it), with the migrator     |
| `shared-ui`     | The header script on Caddy (:8080): `/shared-ui/` on the portal host, the one path other origins may read |
| `edge`          | Caddy + Coraza WAF (:3000; metrics :3003 on `<release>-edge-metrics`) and the Ingress                     |
| `postgres`      | A Crunchy PGO `PostgresCluster` (PostgreSQL 17, PostGIS 3.5)                                              |
| `dr-agent`      | GoldDR (SDG-801): a one-minute CronJob that fences this site when the signed marker names the other one   |
| `sdg`           | Umbrella: all of the above in one release (`<chart>.enabled` toggles each)                                |
| `observability` | Separate release: Grafana, Prometheus, Loki, Tempo and Alloy in `<plate>-tools` / `<plate>-prod` (doc 20) |

Only standard Kubernetes objects are used, apart from Crunchy's `PostgresCluster` and the Vault Agent annotations. The edge Ingress carries `route.openshift.io/termination: edge`, so OpenShift creates an edge-TLS Route from it, and `haproxy.router.openshift.io/disable_cookies: "true"`, so the router sets no sticky-session cookie (the edge is stateless).

## Prerequisites

- The Crunchy Postgres operator (PGO v5) watching the namespace.
- A Vault KV v2 secret for each BFF (`<role>/portal-api`, `<role>/console-api`) holding `SESSION_SECRET` (≥ 32 chars, e.g. `openssl rand -base64 48`) and its client's `KEYCLOAK_CLIENT_SECRET`, a Vault role that can read them, and the service account that role trusts (BC Gov: `<plate>-vault`). Values must not contain `'` or newlines.
- Images `portal-web`, `portal-api`, `console-web`, `console-api`, `gateway-api`, `core-api`, `shared-ui`, `database` and `edge` pushed as `<registry>/<name>:<tag>`.

## Install

```sh
helm dependency build charts/portal-web   # likewise portal-api, console-web, console-api, gateway-api, core-api, shared-ui, edge, postgres, dr-agent, then:
helm dependency build charts/sdg
helm upgrade --install sdg-12 charts/sdg -n abc123-dev \
  --set global.image.registry=ghcr.io/<owner>/sdg \
  --set global.image.tag=12 \
  --set global.host=sdg-12.apps.silver.devops.gov.bc.ca \
  --set global.consoleHost=sdg-12-console.apps.silver.devops.gov.bc.ca \
  --set global.gatewayHost=sdg-12-gateway.apps.silver.devops.gov.bc.ca \
  --set portal-api.keycloak.issuerUrl=https://<keycloak>/realms/<realm> \
  --set portal-api.keycloak.clientId=<client> \
  --set portal-api.vault.role=abc123-nonprod \
  --set portal-api.vault.secretPath=abc123-nonprod/portal-api \
  --set portal-api.vault.serviceAccountName=abc123-vault \
  --set console-api.keycloak.issuerUrl=https://<keycloak>/realms/<realm> \
  --set console-api.keycloak.clientId=<console client> \
  --set console-api.vault.role=abc123-nonprod \
  --set console-api.vault.secretPath=abc123-nonprod/console-api \
  --set console-api.vault.serviceAccountName=abc123-vault \
  --set core-api.keycloak.issuerUrl=https://<keycloak>/realms/<realm> \
  --set core-api.keycloak.portalClientId=<client> \
  --set core-api.keycloak.consoleClientId=<console client>
```

`global.image.digests` (image name to `sha256:…`) makes `common.image` render `<registry>/<name>@<digest>` for the images it names, and the tag for the rest. TEST and PROD deploy by digest: `scripts/deploy-values.sh` renders it from `IMAGE_DIGESTS`, which the deploy workflow looks up from the tag, or takes from the active site's run on GoldDR's standby leg (SDG-801).

core-api needs no secret: it only verifies the access tokens the forwarders pass on. `core-api.keycloak.consoleClientId` names console-api's client; left empty, no console-client token is accepted. The umbrella points the edge's `upstreams.consoleApi` at `<release>-console-api` and `upstreams.consoleWeb` at `<release>-console-web`, so the console host's `/api` reaches console-api and everything else console-web, and `upstreams.gatewayApi` at `<release>-gateway-api`, so the gateway host's `/api` reaches gateway-api (everything else there is 404), and `upstreams.sharedUi` at `<release>-shared-ui`, so the portal host's `/shared-ui/` reaches shared-ui. Its real files alone (the loader, manifest and bundles, when served) get `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin` (never credentials), so other sites can load the header script; `/api*`, portal-web and the console and gateway hosts stay `same-origin`. gateway-api needs no values: it forwards GET `/api/v<N>/gateway/…` to `gateway-api.coreApiUrl` (default `http://<release>-core-api:3000`) with the caller's Bearer token and holds no secret; core-api's NetworkPolicy admits it (`core-api.networkPolicy.clients`), and its own admits only the edge.

Maintenance mode (SDG-785): `edge.maintenanceMode: true` (from the `MAINTENANCE_MODE` deploy variable, `scripts/deploy-values.sh`; unset is on for prod until it is set to `false` at launch, off for PRs and test) sets the edge's `MAINTENANCE_MODE=on`. The portal and gateway hosts' `/api*` then answer a JSON 503 and every other portal path a static placeholder page (503, `noindex`), so nothing reaches portal-web, portal-api or gateway-api, which still deploy and run; `/shared-ui/` stays open for other sites, and the gateway host's non-API paths stay 404. The console host is untouched: it is limited to IDIR admins and is needed to finish PROD's setup (see console access below). `oc set env deployment/<release>-edge MAINTENANCE_MODE=on` switches it at once, until the next deploy.

Backups (SDG-758): `postgres.backups.encryption` encrypts every pgBackRest repo (`aes-256-cbc`) with the passphrases in the Secret `postgres.backups.configurationSecret` (default `<fullname>-pgbackrest`, key `s3.conf`), which no chart renders: a person creates it from Vault. `postgres.backups.schedules` (UTC cron) runs a weekly full and daily differential on repo1, and `backups.s3.schedules` the same an hour later on repo2, and `backups.archiveTimeout` (300 s) bounds the RPO. `postgres.backups.s3` (`endpoint`, `bucket`, `region`, `path`, `retentionDays`) adds `repo2` on OCIO Object Storage, which requires encryption and opens HTTPS-out egress for the PGO pods (`postgres.networkPolicy.externalEgress` replaces the default if the endpoint is in a private range). TEST and PROD turn encryption on; `scripts/deploy-values.sh` sets `s3` from the `PGBACKREST_S3_*` variables (required for PROD); PROD also runs `instances.replicas: 2`. Setup, checks and restores: [`docs/runbooks/database-backup-restore.md`](../docs/runbooks/database-backup-restore.md).

Console access by network (SDG-786): `edge.consoleAllowedRanges` (addresses or CIDRs) sets the edge's `CONSOLE_ALLOWED_RANGES`, and every caller outside them gets a 403 on the console host; the portal and gateway hosts are unaffected. Empty (the default) renders nothing and allows every address; an entry that isn't an address or CIDR fails the render. `scripts/deploy-values.sh` sets it from the `CONSOLE_ALLOWED_RANGES` deploy variable, which PROD requires (its deploy fails without it) and any other environment may set, e.g. your own address as a `/32` on a PR to check access on and off the VPN (that PR's console smoke and console-web e2e checks then fail from GitHub's runners).

Without Vault, create a Secret with `SESSION_SECRET` and `KEYCLOAK_CLIENT_SECRET` and pass `--set portal-api.vault.enabled=false --set portal-api.existingSecret=<name>` (likewise for `console-api`).

Environment sizes live in `charts/sdg/values-{pr,test,prod}.yaml`. PR environments are throwaway: `postgres.backups.enabled: false` (no pgBackRest), smaller requests and `strategy: { type: Recreate }` on portal-web, portal-api, console-web, console-api, gateway-api, core-api, shared-ui and edge, so a PR takes about 150m CPU, 822Mi memory and 256Mi of PVC. New service charts default to PR-level requests (core-api, console-api and gateway-api 20m / 128Mi, console-web and shared-ui 10m / 32Mi), which TEST and PROD inherit. `postgres.parameters` go to Patroni; Postgres keeps about `max(max_wal_size, wal_keep_size)` of WAL, so keep both at about a quarter of `postgres.instances.storage` or less (`max_wal_size` 256MB default, 80MB PROD, 96MB TEST, 64MB PR; `wal_keep_size` Patroni's 128MB, 32MB PROD and TEST, 16MB PR). TEST and PROD each have 5Gi of PVC quota (`requests.storage`, the same on GoldDR; checked 2026-12-16): TEST uses 384Mi data and 384Mi repo1, PROD 320Mi for each of its two instances and 384Mi repo1. With DR on (SDG-801), `global.dr` adds the `dr-gate` initContainer (`common.drGate`, before any migration) to core-api, portal-api and console-api, which starts them only while the signed active-site marker names their site, and `dr-agent.enabled` adds the agent; `scripts/deploy-values.sh` sets both from `DR_ENABLED` and `DR_STATE_PUBLIC_KEYS`, and `scripts/dr-state.sh` signs, verifies and guards the marker. A standby (`postgres.standby`, SDG-801) runs one instance with PROD's storage, no backup schedules, a 32MiB `archive-get-queue-max` and `log-level-file: warn`; `postgres.backups.s3.generation` moves repo2 to `-g<N>` after a promotion.

GoldDR roles (SDG-801; runbook `docs/runbooks/database-backup-restore.md`, GoldDR warm standby): `scripts/deploy-values.sh` renders one site's role from `SITE` (`gold`, `golddr`) and `ROLE` (`primary`, `standby`). A **standby** sets `replicaCount: 0` on core-api, portal-api, console-api, gateway-api, portal-web and console-web, `edge.maintenanceMode: true` whatever `MAINTENANCE_MODE` says, one Postgres instance and `postgres.standby` (`host: <release>-pg-tunnel`, port 5432, `repoName: repo2` as the fallback); the edge and shared-ui still run, so `/shared-ui/*` stays served and signed. `postgres.dr` (from `DR_ENABLED`, `DR_PEER_ADDRESS`, `DR_PEER_PORT`) renders the `<release>-pg-tunnel` Deployment, its Services (`<release>-pg-tunnel` for the local standby, the NodePort `<release>-pg-tunnel-xc` for the F5), `<release>-postgres-xc` (the leader) and, on Gold only, the TransportServerClaim, with NetworkPolicies admitting the F5 only to the tunnel's server port. `postgres.tls.customSecret` and `customReplicationSecret` (from `POSTGRES_CUSTOM_TLS`) point PGO and the APIs at the target CA's Secrets. Only DR Promote and DR Failback change a role: an ordinary deploy stops at `scripts/dr-state.sh guard` when the live PostgresCluster's role or `repo2-path` differs from the deploy's.

On first install portal-api, console-api and core-api pods wait (`CreateContainerConfigError`) until PGO has created the user Secrets; their migrate initContainers then retry until the database accepts connections.

The postgres chart creates one database, `portal`, and one login per service (`postgres.users`: `core`, `portal`, `console`). PGO writes each login's credentials to Secret `<release>-postgres-pguser-<login>`. Its init SQL gives each login a schema of its own name, which Postgres's default `search_path` resolves first, so no login can read another's tables; nothing lives in `public`. The database migrator (`database` image) applies the `core` schema as the `core` login, as core-api's initContainer; portal-api's own image (`node dist/migrate.js`) applies bff-core's sessions migrations to the `portal` schema as the `portal` login, as portal-api's initContainer, and schedules that login's `portal-prune-expired-sessions` job; console-api's image does the same in the `console` schema as the `console` login (`console-prune-expired-sessions`). portal-api and console-api reach core-api at `<chart>.coreApiUrl` (default `http://<release>-core-api:3000`). The chart also preloads pg_cron (`postgres.parameters`); the init SQL installs it, grants the `portal` and `console` logins its `cron` schema so they can schedule their own jobs, and schedules `purge-cron-run-details` as the superuser (`SELECT jobname, schedule FROM cron.job;`). PGO runs the init SQL only when it creates a cluster, so a change to it reaches an existing environment only by deleting the `PostgresCluster` and its PVCs, which a person does (never the deploy workflow); the next deploy recreates the cluster. compose mirrors the init SQL in `packages/database/dev-postgres/init-roles.sql`; change both together.

## Network policies

Every pod has a NetworkPolicy with both `Ingress` and `Egress`: it accepts only its callers and opens only the connections it needs (SDG-777). The egress helpers are in `charts/common/templates/_egress.tpl`.

| Pods                               | May connect to                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| portal-web, console-web, shared-ui | nothing (`egress: []`): Caddy serves files only                                                                                                           |
| edge                               | DNS; each upstream that is set (`upstreams.*`: the APIs on 3000, the static servers on 8080)                                                              |
| portal-api, console-api            | DNS; core-api 3000; their Postgres cluster 5432 (`database.clusterName`); HTTPS out (Keycloak, Vault)                                                     |
| core-api                           | DNS; Postgres 5432; HTTPS out (Keycloak discovery, JWKS, userinfo)                                                                                        |
| gateway-api                        | DNS; core-api 3000                                                                                                                                        |
| Postgres (every PGO pod)           | DNS; the cluster's own pods (any port); the Kubernetes API (Patroni's leader election, backup Jobs); HTTPS out of the cluster only with an S3 backup repo |
| Alloy                              | DNS; Prometheus, Loki, Tempo; the source namespaces' `part-of: sdg` pods on `networkPolicy.scrapePorts`; the Kubernetes API                               |
| Grafana                            | DNS; Prometheus, Loki, Tempo; HTTPS out (Keycloak, Vault)                                                                                                 |
| Prometheus, Loki, Tempo            | DNS (Tempo also Prometheus 9090)                                                                                                                          |

With `global.observability.collectorHost` set, the APIs also reach Alloy's OTLP port (4318) and the edge its Faro port (12347), in the namespace the host names (`observability-alloy.<namespace>.svc`; no namespace part means the release's own).

NetworkPolicy can't match hostnames, so anything outside the cluster is an IP rule. Three settings have OpenShift defaults in the template; each is read from the chart's `networkPolicy.<key>`, then `global.networkPolicy.<key>` (one value for the whole release, e.g. in `charts/sdg/values-<env>.yaml`), and setting one replaces its default:

- `dnsNamespaceSelector`: the cluster DNS pods' namespace, default `openshift-dns` (ports 5353, which OVN-Kubernetes matches after the `dns-default` Service's DNAT, and 53).
- `externalEgress`: HTTPS out of the cluster, a list of `{ cidr, except, ports }` (ports default `[443]`). Default: TCP 443 to `0.0.0.0/0` except `10.0.0.0/8`, `100.64.0.0/10`, `169.254.0.0/16`, `172.16.0.0/12` and `192.168.0.0/16`, so no in-cluster pod or Service and no cloud metadata address matches it. Narrow it to Keycloak's and Vault's ranges where those are known and stable.
- `kubeApiEgress`: the Kubernetes API, same shape. Default: TCP 6443 anywhere (the control plane after the `kubernetes` Service's DNAT) and TCP 443 to `172.30.0.1/32` (that Service on OpenShift). Narrow the CIDR to the control-plane nodes where known.

Peers are selected by label, never by address. A peer whose chart is disabled matches no pod, so its rule allows nothing. Hostname-level control (an `EgressFirewall`) needs cluster-admin and isn't used.

## Observability

`charts/observability` is installed on its own as release `observability` by `.github/workflows/observability.yml`: in `<plate>-tools` (`values-tools.yaml`; collects from `<plate>-dev` and `<plate>-test`) and in `<plate>-prod` (`values-prod.yaml`; its own namespace only). Its configs are `charts/observability/files/`, shared with `compose.observability.yaml`. Only Grafana has an Ingress, with Keycloak login; users need the `console`, `editor` or `viewer` client role.

The app charts report to it through `global.observability` (`collectorHost`, `scraperNamespace`, `environment`), which `scripts/deploy-values.sh` fills in when the `OBSERVABILITY` variable is `true`. Left empty, nothing is rendered. Set, portal-api, console-api and core-api get `OTEL_*` env, the edge turns `/collect` on, their pods get `sdg.gov.bc.ca/scrape*` annotations and a NetworkPolicy rule for the stack's Alloy, the APIs and the edge may send OTLP and Faro to it (egress), and Alloy may scrape them. Alloy's read-only pod discovery (Role and RoleBinding `observability-discovery`) is made once per namespace by a person with `scripts/setup-openshift.sh --observability --apply`; the deploy account can't manage RBAC.

## Where configuration lives

| Kind                                                              | Where                                                       |
| ----------------------------------------------------------------- | ----------------------------------------------------------- |
| Plain config (`APP_URL`, Keycloak issuer/client id, log level, …) | values → ConfigMap                                          |
| `DATABASE_URL`                                                    | Secret `<release>-postgres-pguser-<login>` (created by PGO) |
| `SESSION_SECRET`, `KEYCLOAK_CLIENT_SECRET`                        | Vault → `/vault/secrets/<app>.env` → `node --env-file`      |

## Test

```sh
helm plugin install https://github.com/helm-unittest/helm-unittest   # once (Helm 4: add --verify=false)
brew install kubeconform                                             # once
pnpm test:charts
```

`scripts/charts-test.sh` builds dependencies, runs `helm lint --strict` on every chart and the helm-unittest suites in each chart's `tests/`, checks that a disabled subchart renders nothing, and validates the rendered umbrella with kubeconform (`KUBERNETES_VERSION`, default `1.31.0`).
