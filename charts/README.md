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
| `openfga`       | OpenFGA, the role authority core-api asks (:8080; only core-api reaches it), its data in its own database |
| `shared-ui`     | The header script on Caddy (:8080): `/shared-ui/` on the portal host, the one path other origins may read |
| `edge`          | Caddy + Coraza WAF (:3000; metrics :3003 on `<release>-edge-metrics`) and the Ingress                     |
| `postgres`      | A Crunchy PGO `PostgresCluster` (PostgreSQL 17, PostGIS 3.5)                                              |
| `sdg`           | Umbrella: all of the above in one release (`<chart>.enabled` toggles each)                                |
| `observability` | Separate release: Grafana, Prometheus, Loki, Tempo and Alloy in `<plate>-tools` / `<plate>-prod` (doc 20) |

Only standard Kubernetes objects are used, apart from Crunchy's `PostgresCluster` and the Vault Agent annotations. The edge Ingress carries `route.openshift.io/termination: edge`, so OpenShift creates an edge-TLS Route from it, and `haproxy.router.openshift.io/disable_cookies: "true"`, so the router sets no sticky-session cookie (the edge is stateless).

## Prerequisites

- The Crunchy Postgres operator (PGO v5) watching the namespace.
- A Vault KV v2 secret for each BFF (`<role>/portal-api`, `<role>/console-api`) holding `SESSION_SECRET` (≥ 32 chars, e.g. `openssl rand -base64 48`) and its client's `KEYCLOAK_CLIENT_SECRET`, a Vault role that can read them, and the service account that role trusts (BC Gov: `<plate>-vault`). Values must not contain `'` or newlines.
- A Vault KV v2 secret `<role>/openfga` holding `OPENFGA_PRESHARED_KEY` (e.g. `openssl rand -base64 48`), which OpenFGA and core-api both read; during a key rotation it also holds the old key as `OPENFGA_PRESHARED_KEY_PREVIOUS`, which OpenFGA still accepts.
- Images `portal-web`, `portal-api`, `console-web`, `console-api`, `gateway-api`, `core-api`, `shared-ui`, `database` and `edge` pushed as `<registry>/<name>:<tag>`. OpenFGA runs the upstream `docker.io/openfga/openfga`, pinned by tag and digest in `charts/openfga/values.yaml`.

## Install

```sh
helm dependency build charts/portal-web   # likewise portal-api, console-web, console-api, gateway-api, core-api, openfga, shared-ui, edge, postgres, then:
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
  --set core-api.keycloak.consoleClientId=<console client> \
  --set core-api.vault.role=abc123-nonprod \
  --set core-api.vault.serviceAccountName=abc123-vault \
  --set openfga.vault.role=abc123-nonprod \
  --set openfga.vault.serviceAccountName=abc123-vault
```

core-api's only secret is OpenFGA's preshared key (`core-api.vault`, the same `<role>/openfga` secret OpenFGA reads), which its Vault Agent writes to `/vault/secrets/core-api.env`; it needs no Keycloak client secret, since it only verifies the access tokens the forwarders pass on. Its `authz-setup` initContainer creates OpenFGA's store and model and keeps their ids in the `core` schema. Two CronJobs (`core-api.authzSync`, on by default, one run of each at a time) run `dist/authz-reconcile.js` in the core-api image: `authz-sync` (`authzSync.pending`, every 5 minutes, 4-minute limit) with `--repair --pending-only` pushes pending role changes to OpenFGA, and `authz-drift` (`authzSync.drift`, hourly at :17, 50-minute limit, more memory) with `--repair` also reads every tuple and fixes drift. Both pods are labelled `core-api-authz-sync` (and `sdg.gov.bc.ca/authz-sync-job: pending` or `drift`), so nothing of core-api's selects them, and each reads the same Vault secret through its own init-only agent. `core-api.keycloak.consoleClientId` names console-api's client; left empty, no console-client token is accepted. The umbrella points the edge's `upstreams.consoleApi` at `<release>-console-api` and `upstreams.consoleWeb` at `<release>-console-web`, so the console host's `/api` reaches console-api and everything else console-web, and `upstreams.gatewayApi` at `<release>-gateway-api`, so the gateway host's `/api` reaches gateway-api (everything else there is 404), and `upstreams.sharedUi` at `<release>-shared-ui`, so the portal host's `/shared-ui/` reaches shared-ui. Its real files alone (the loader, manifest and bundles, when served) get `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin` (never credentials), so other sites can load the header script; `/api*`, portal-web and the console and gateway hosts stay `same-origin`. gateway-api needs no values: it forwards GET `/api/v<N>/gateway/…` to `gateway-api.coreApiUrl` (default `http://<release>-core-api:3000`) with the caller's Bearer token and holds no secret; core-api's NetworkPolicy admits it (`core-api.networkPolicy.clients`), and its own admits only the edge.

Maintenance mode (SDG-785): `edge.maintenanceMode: true` (from the `MAINTENANCE_MODE` deploy variable, `scripts/deploy-values.sh`; unset is on for prod until it is set to `false` at launch, off for PRs and test) sets the edge's `MAINTENANCE_MODE=on`. The portal and gateway hosts' `/api*` then answer a JSON 503 and every other portal path a static placeholder page (503, `noindex`), so nothing reaches portal-web, portal-api or gateway-api, which still deploy and run; `/shared-ui/` stays open for other sites, and the gateway host's non-API paths stay 404. The console host is untouched: it is limited to IDIR admins and is needed to finish PROD's setup (see console access below). `oc set env deployment/<release>-edge MAINTENANCE_MODE=on` switches it at once, until the next deploy.

Backups (SDG-758): `postgres.backups.encryption` encrypts every pgBackRest repo (`aes-256-cbc`) with the passphrases in the Secret `postgres.backups.configurationSecret` (default `<fullname>-pgbackrest`, key `s3.conf`), which no chart renders: a person creates it from Vault. `postgres.backups.schedules` (UTC cron) runs a weekly full and daily differential on repo1, and `backups.s3.schedules` the same an hour later on repo2, and `backups.archiveTimeout` (300 s) bounds the RPO. `postgres.backups.s3` (`endpoint`, `bucket`, `region`, `path`, `retentionDays`) adds `repo2` on OCIO Object Storage, which requires encryption and opens HTTPS-out egress for the PGO pods (`postgres.networkPolicy.externalEgress` replaces the default if the endpoint is in a private range). TEST and PROD turn encryption on; `scripts/deploy-values.sh` sets `s3` from the `PGBACKREST_S3_*` variables (required for PROD); PROD also runs `instances.replicas: 2`. Setup, checks and restores: [`docs/runbooks/database-backup-restore.md`](../docs/runbooks/database-backup-restore.md).

Console access by network (SDG-786): `edge.consoleAllowedRanges` (addresses or CIDRs) sets the edge's `CONSOLE_ALLOWED_RANGES`, and every caller outside them gets a 403 on the console host; the portal and gateway hosts are unaffected. Empty (the default) renders nothing and allows every address; an entry that isn't an address or CIDR fails the render. `scripts/deploy-values.sh` sets it from the `CONSOLE_ALLOWED_RANGES` deploy variable, which PROD requires (its deploy fails without it) and any other environment may set, e.g. your own address as a `/32` on a PR to check access on and off the VPN (that PR's console smoke and console-web e2e checks then fail from GitHub's runners).

OpenFGA (`charts/openfga`): core-api and its `authz-sync` and `authz-drift` CronJobs are its only callers. Its NetworkPolicy admits only their pods on 8080, every API call needs a preshared key, and the playground and both check caches are off. The Vault Agent renders `<role>/openfga` (`openfga.vault.secretPath`) as `/etc/openfga/config.yaml`, the first path OpenFGA reads its config from (`authn.preshared.keys`); the rest of its settings are `OPENFGA_*` env. Unlike the BFFs, the pod mounts no service account token: only the Vault agent gets one, from the projected `vault-token` volume (`vault.hashicorp.com/agent-service-account-token-volume-name`). Alloy scrapes its metrics on 2112; it sends no OTLP.

Without Vault, create a Secret with `SESSION_SECRET` and `KEYCLOAK_CLIENT_SECRET` and pass `--set portal-api.vault.enabled=false --set portal-api.existingSecret=<name>` (likewise for `console-api`). core-api and openfga have no such option: they always read OpenFGA's key from Vault.

Environment sizes live in `charts/sdg/values-{pr,test,prod}.yaml`. PR environments are throwaway: `postgres.backups.enabled: false` (no pgBackRest), smaller requests and `strategy: { type: Recreate }` on portal-web, portal-api, console-web, console-api, gateway-api, core-api, openfga, shared-ui and edge, so a PR takes about 170m CPU, 886Mi memory and 256Mi of PVC. New service charts default to PR-level requests (core-api, console-api and gateway-api 20m / 128Mi, openfga 20m / 64Mi, console-web and shared-ui 10m / 32Mi), which TEST and PROD inherit. PROD runs two openfga replicas with a PodDisruptionBudget. `postgres.parameters` go to Patroni; Postgres keeps about `max(max_wal_size, wal_keep_size)` of WAL, so keep both at about a quarter of `postgres.instances.storage` or less (`max_wal_size` 256MB default, 80MB PROD, 96MB TEST, 64MB PR; `wal_keep_size` Patroni's 128MB, 32MB PROD and TEST, 16MB PR). TEST and PROD each fill a 1Gi PVC quota exactly: TEST 384Mi data and 384Mi repo1, PROD 320Mi for each of its two instances and 384Mi repo1.

On first install portal-api, console-api and core-api pods wait (`CreateContainerConfigError`) until PGO has created the user Secrets; their migrate initContainers then retry until the database accepts connections.

The postgres chart creates one database, `portal`, and one login per service (`postgres.users`: `core`, `portal`, `console`). PGO writes each login's credentials to Secret `<release>-postgres-pguser-<login>`. Its init SQL gives each login a schema of its own name, which Postgres's default `search_path` resolves first, so no login can read another's tables; nothing lives in `public`. The `openfga` login is the exception: it has its own `openfga` database (`postgres.users[].databases`), which PGO also adds to a live cluster, so OpenFGA's unqualified tables never share the app database. PGO creates no schema there and the init SQL doesn't run on it, so the openfga chart's `schema` initContainer (node-postgres in the `database` image) creates the `openfga` schema before `openfga migrate` runs as a second initContainer; OpenFGA connects with `sslmode=verify-full` against PGO's CA. The database migrator (`database` image) applies the `core` schema as the `core` login, as core-api's initContainer; portal-api's own image (`node dist/migrate.js`) applies bff-core's sessions migrations to the `portal` schema as the `portal` login, as portal-api's initContainer, and schedules that login's `portal-prune-expired-sessions` job; console-api's image does the same in the `console` schema as the `console` login (`console-prune-expired-sessions`). portal-api and console-api reach core-api at `<chart>.coreApiUrl` (default `http://<release>-core-api:3000`). The chart also preloads pg_cron (`postgres.parameters`); the init SQL installs it, grants the `portal` and `console` logins its `cron` schema so they can schedule their own jobs, and schedules `purge-cron-run-details` as the superuser (`SELECT jobname, schedule FROM cron.job;`). PGO runs the init SQL only when it creates a cluster, so a change to it reaches an existing environment only by deleting the `PostgresCluster` and its PVCs, which a person does (never the deploy workflow); the next deploy recreates the cluster. compose mirrors the init SQL in `packages/database/dev-postgres/init-roles.sql`; change both together.

## Network policies

Every pod has a NetworkPolicy with both `Ingress` and `Egress`: it accepts only its callers and opens only the connections it needs (SDG-777). The egress helpers are in `charts/common/templates/_egress.tpl`.

| Pods                               | May connect to                                                                                                                                                       |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| portal-web, console-web, shared-ui | nothing (`egress: []`): Caddy serves files only                                                                                                                      |
| edge                               | DNS; each upstream that is set (`upstreams.*`: the APIs on 3000, the static servers on 8080)                                                                         |
| portal-api, console-api            | DNS; core-api 3000; their Postgres cluster 5432 (`database.clusterName`); HTTPS out (Keycloak, Vault)                                                                |
| core-api                           | DNS; Postgres 5432; OpenFGA 8080; HTTPS out (Keycloak discovery, JWKS, userinfo)                                                                                     |
| core-api-authz-sync (CronJobs)     | DNS; Postgres 5432; OpenFGA 8080; HTTPS out (Vault, for the Vault Agent init container). Ingress: none                                                               |
| openfga                            | DNS; Postgres 5432; HTTPS out (Vault, for the Vault Agent init container). Ingress: core-api and core-api-authz-sync on 8080 only, and Alloy on 2112 when configured |
| gateway-api                        | DNS; core-api 3000                                                                                                                                                   |
| Postgres (every PGO pod)           | DNS; the cluster's own pods (any port); the Kubernetes API (Patroni's leader election, backup Jobs); HTTPS out of the cluster only with an S3 backup repo            |
| Alloy                              | DNS; Prometheus, Loki, Tempo; the source namespaces' `part-of: sdg` pods on `networkPolicy.scrapePorts`; the Kubernetes API                                          |
| Grafana                            | DNS; Prometheus, Loki, Tempo; HTTPS out (Keycloak, Vault)                                                                                                            |
| Prometheus, Loki, Tempo            | DNS (Tempo also Prometheus 9090)                                                                                                                                     |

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
| OpenFGA's preshared keys                                          | Vault → `/etc/openfga/config.yaml` (OpenFGA's config path)  |
| `OPENFGA_PRESHARED_KEY` (core-api)                                | Vault → `/vault/secrets/core-api.env` → `node --env-file`   |

## Test

```sh
helm plugin install https://github.com/helm-unittest/helm-unittest   # once (Helm 4: add --verify=false)
brew install kubeconform                                             # once
pnpm test:charts
```

`scripts/charts-test.sh` builds dependencies, runs `helm lint --strict` on every chart and the helm-unittest suites in each chart's `tests/`, checks that a disabled subchart renders nothing, and validates the rendered umbrella with kubeconform (`KUBERNETES_VERSION`, default `1.31.0`).
