# Production asset and external-dependency register

Every production asset SDG runs or stores, and every outside system it depends on, reconciled against the live PROD
namespace. Covers ISRA ID.AM-2 (software platforms and applications), ID.AM-3 (communication and data flows) and ID.AM-4
(external information systems) (SDG-779). How the pieces fit together is in [`architecture.md`](./architecture.md); data
at rest and keys are in [`data-at-rest.md`](./data-at-rest.md); scanning is in [`devsecops.md`](./devsecops.md); who holds
privileged access to each system is in [`privileged-access.md`](./privileged-access.md).

Values kept out of the repository on purpose (allowed network ranges, bucket names, client IDs) are named by the GitHub
variable that holds them. The security classification of the data is set by the STRA (SDG-765); the "Data" column says
what each asset holds.

## Production environment

| Item           | Value                                                                                                                                             |
| :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| Platform       | BC Gov Private Cloud OpenShift, **Gold** cluster (`api.gold.devops.gov.bc.ca`), run by Platform Services                                          |
| Namespace      | `d62e77-prod` (license plate `d62e77`; `-dev` for PRs, `-test`, `-tools` for observability)                                                       |
| Helm release   | `sdg-prod`, umbrella chart `charts/sdg`, deployed only by `release.yml` from a published GitHub release                                           |
| Public hosts   | `sdg-prod.apps.gold.devops.gov.bc.ca` (portal), `sdg-prod-console…` (console), `sdg-prod-gateway…` (gateway); no vanity host (`ROUTE_HOST` unset) |
| Console access | Only from `CONSOLE_ALLOWED_RANGES` (`prod` environment variable), enforced at the edge                                                            |
| Owner          | SDG team (on-call: [incident response](./runbooks/incident-response.md))                                                                          |

## Applications (ID.AM-2)

Images are built by `pr-open.yml` and pulled from GHCR (`ghcr.io/bcgov/sdg/<image>`), tagged with the PR number; PROD
runs the tag of the release's PR. Base images: `node:26.14.0-slim` (build), `alpine:3.24` (runtime), `caddy:2.11.9`
builder (Docker Hub).

| Asset       | What it does                                                                                                                                              | Runtime                                                                                        | Data                                                                                                                      | Calls                                                                        |
| :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------- |
| edge        | The only Route: TLS-terminated traffic from the router, Coraza WAF, CSP and security headers, routing by host, maintenance mode, console network check    | Caddy 2.11.9 + Coraza (xcaddy)                                                                 | None stored; every request passes through                                                                                 | The next six services                                                        |
| portal-web  | Resident portal SPA                                                                                                                                       | Caddy 2.11.9 static server                                                                     | None (public static files)                                                                                                | Nothing (`egress: []`)                                                       |
| console-web | Console SPA for government staff                                                                                                                          | Caddy 2.11.9 static server                                                                     | None (public static files)                                                                                                | Nothing                                                                      |
| shared-ui   | Signed header and footer bundle served to SDG and other sites (`/shared-ui/*`)                                                                            | Caddy 2.11.9 static server                                                                     | None (public, signed manifest)                                                                                            | Nothing                                                                      |
| portal-api  | Residents' BFF: BCSC sign-in, session, forwards `/api` to core-api                                                                                        | Node.js 24 (Alpine), NestJS                                                                    | Sessions in the `portal` schema (encrypted tokens, name, email)                                                           | core-api, Postgres, BC Gov SSO, Vault (pod start)                            |
| console-api | Console BFF: IDIR sign-in, session, forwards `/api` to core-api                                                                                           | Node.js 24 (Alpine), NestJS                                                                    | Sessions in the `console` schema                                                                                          | core-api, Postgres, BC Gov SSO, Vault (pod start)                            |
| gateway-api | Partner entry point: checks shape, forwards GET with the partner's token                                                                                  | Node.js 24 (Alpine), NestJS                                                                    | None stored                                                                                                               | core-api                                                                     |
| core-api    | Owns the rules and the `core` schema; verifies every token; checks and changes roles in OpenFGA                                                           | Node.js 24 (Alpine), NestJS                                                                    | `core` schema: principals, identities (personal information), service clients, flags, role history (actor names, reasons) | Postgres, OpenFGA, BC Gov SSO (discovery, JWKS, userinfo), Vault (pod start) |
| openfga     | The role authority ([ADR 0002](./adr/0002-openfga-authorization.md)); only core-api reaches it, with a preshared key; two pods with a PodDisruptionBudget | Upstream `docker.io/openfga/openfga`, pinned by tag and digest in `charts/openfga/values.yaml` | Role tuples and the model in the `openfga` database: principal UUIDs only, no personal information                        | Postgres, Vault (pod start)                                                  |
| database    | Migrator, run as core-api's initContainer                                                                                                                 | Node.js 24 (Alpine)                                                                            | Schema changes only                                                                                                       | Postgres                                                                     |

## Platform components and data stores

| Asset                               | What it is                                                                                                                          | Provided by                                                                                                   | Data                                                                             |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------- |
| PostgresCluster `sdg-prod-postgres` | PostgreSQL 17.7 with PostGIS 3.5, primary and Patroni standby (`replicas: 2`), 320Mi each                                           | Crunchy PGO, the platform's operator; images `crunchy-postgres-gis` and `crunchy-pgbackrest` from Artifactory | `core`, `portal`, `console` schemas; the `openfga` database                      |
| pgBackRest repo1                    | Encrypted backups on the namespace PVC `sdg-prod-postgres-repo1` (384Mi)                                                            | PGO                                                                                                           | Backups and WAL (AES-256-CBC)                                                    |
| pgBackRest repo2                    | Encrypted off-cluster backups in OCIO Object Storage (`PGBACKREST_S3_ENDPOINT`, `PGBACKREST_S3_BUCKET`)                             | OCIO                                                                                                          | Backups and WAL (AES-256-CBC)                                                    |
| Vault                               | Secrets at pod start: `d62e77-prod` paths `portal-api`, `console-api`, `openfga`, `pgbackrest`; role `d62e77-prod`                  | Platform Services; Agent image `hashicorp/vault` from Artifactory                                             | Session secrets, client secrets, the OpenFGA key, backup passphrases and S3 keys |
| OpenShift Secrets                   | PGO's certificates and database logins, `sdg-prod-postgres-pgbackrest`, Helm release history                                        | OpenShift (etcd)                                                                                              | Credentials and TLS keys                                                         |
| Service accounts                    | `github-actions` (deploys), `shared-ui-resign` (daily manifest re-sign), `d62e77-vault`, PGO's own                                  | OpenShift                                                                                                     | Tokens held as GitHub secrets ([data-at-rest](./data-at-rest.md))                |
| Observability                       | Alloy, Grafana, Loki, Tempo, Prometheus (`charts/observability`). Runs in `d62e77-tools` for dev and test; **not deployed in PROD** | Docker Hub images (`grafana/*`, `prom/prometheus`); Grafana secrets in Vault                                  | Metrics, logs, traces (TEST)                                                     |

## External dependencies (ID.AM-4)

| System                                                        | Owner                          | What SDG uses it for                                                                                                                                                                          | Connection (from)                                              | Data exchanged                                 |
| :------------------------------------------------------------ | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------- | :--------------------------------------------- |
| BC Gov SSO (Keycloak, `loginproxy.gov.bc.ca`, standard realm) | Platform Services (SSO team)   | Sign-in: BC Services Card for the portal (`KEYCLOAK_CLIENT_ID`), IDIR for the console (`KEYCLOAK_CONSOLE_CLIENT_ID`), Grafana (`GRAFANA_OIDC_CLIENT_ID`); partners' client-credentials tokens | HTTPS 443 out (portal-api, console-api, core-api, Grafana)     | Tokens and user claims (name, email, identity) |
| BC Services Card                                              | Ministry of Citizens' Services | Residents' identity, brokered by BC Gov SSO; SDG never talks to it directly                                                                                                                   | Through BC Gov SSO                                             | Identity claims                                |
| Vault                                                         | Platform Services              | Secrets, read once at pod start                                                                                                                                                               | HTTPS 443 out (Vault Agent)                                    | Secrets                                        |
| OCIO Object Storage                                           | OCIO                           | Off-cluster backup repo2                                                                                                                                                                      | HTTPS 443 out (PGO pods)                                       | Encrypted backups                              |
| OpenShift Gold                                                | Platform Services              | Hosting: router and its Entrust wildcard certificate, PGO, storage (`netapp-file-standard`), ACS scanning                                                                                     | Inside the cluster; PGO and Alloy also call the Kubernetes API | Everything SDG runs                            |
| Artifactory (`artifacts.developer.gov.bc.ca`)                 | Platform Services              | Crunchy Postgres and pgBackRest images, the Vault Agent image                                                                                                                                 | Image pulls by the cluster                                     | Images                                         |
| GitHub (`bcgov/sdg`)                                          | GitHub; repo by SDG team       | Source, Actions (build, deploy, release), GHCR images, environments and secrets, CodeQL, Dependabot, secret scanning                                                                          | Actions → OpenShift API 6443; cluster → GHCR                   | Source, images, deploy tokens                  |
| Docker Hub                                                    | Docker                         | Base images (`node`, `alpine`, `caddy`), the `openfga` image and the observability images                                                                                                     | Image pulls (builds; the cluster)                              | Images                                         |
| SonarCloud (`bcgov-sonarcloud/bcgov_sdg`)                     | SonarSource; org by BC Gov     | Code analysis and quality gate on PRs                                                                                                                                                         | From GitHub Actions                                            | Source code, coverage                          |
| Sysdig                                                        | Sysdig; BC Gov tenant          | PROD alert notifications (`release.yml`)                                                                                                                                                      | From GitHub Actions                                            | Team and alert configuration                   |
| Mend Renovate                                                 | Mend; BC Gov app               | Dependency update PRs                                                                                                                                                                         | GitHub App                                                     | Repository contents                            |
| Partner systems                                               | Each partner                   | Read SDG data through the gateway with their own BC Gov SSO client. The registry of partners is core-api's service-client table, kept in the console                                          | HTTPS 443 in (gateway host)                                    | Data the partner's client is allowed to read   |
| `*.gov.bc.ca` (browsers)                                      | BC Government                  | The edge's CSP lets pages load scripts, styles, images and connect (including `wss:`) to `*.gov.bc.ca`, e.g. SSO pages and the shared header on other sites                                   | From residents' and staff's browsers                           | Page assets                                    |

No other third-party origin is allowed: the CSP's Google Fonts, FontAwesome CDN, OpenStreetMap and `www.w3.org`
entries, which nothing used, were removed (#160).

## Data flows (ID.AM-3)

Every connection, with its protocol and protection, is in [architecture.md, Data in transit](./architecture.md#data-in-transit).
What each pod may connect to is enforced by its NetworkPolicy ([`charts/README.md`](../charts/README.md#network-policies)).
Connections that leave the cluster are allowed by IP only: TCP 443 to anything outside private ranges (`externalEgress`
default), not to named hosts.

## Reconciliation

Done 2026-12-14 by Sid McLaughlin, read-only, against:

- the repository: `charts/` (values, egress rules), `scripts/deploy-values.sh`, Dockerfiles, workflows, the edge CSP;
- GitHub: the names of the repository's and each environment's (`prod`, `prod-resign`, `test`, `tools`) variables and
  secrets;
- the cluster: `oc get` of Routes, Deployments, StatefulSets, Pods (images, initContainers), the PostgresCluster, PVCs,
  Secret and ServiceAccount names in `d62e77-prod`, and Deployments in `d62e77-tools`; a TLS probe of the PROD host.

PROD ran release v0.1.1 (images `:150`) with no surprises among its workloads. What the check found:

| Finding                                                                                                                                                              | Resolution                                                                                      |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| `architecture.md` put PROD on Silver; it runs on Gold                                                                                                                | Fixed; the PROD TLS probe was repeated on Gold with the same result                             |
| `architecture.md` counted 8 GHCR images; there are 9                                                                                                                 | Fixed                                                                                           |
| The context and deployment diagrams left out OCIO Object Storage and Artifactory                                                                                     | Added; the transit table gains the backup, Kubernetes API and Grafana connections               |
| Artifactory wasn't listed as a dependency; PGO's Postgres images and the Vault Agent image come from it                                                              | Listed above                                                                                    |
| The key inventory left out Grafana's Vault secrets, `PLAYWRIGHT_CLIENT_PASSWORD`, `SONAR_TOKEN` and the `tools` `OC_TOKEN`                                           | Added to [`data-at-rest.md`](./data-at-rest.md#keys-and-certificates)                           |
| `SYSDIG_API_TOKEN` was also a **repository variable** (plain text, readable by any workflow); the `prod` secret is the real one                                      | Variable deleted and token rotated 2026-12-14                                                   |
| Leftovers of the old header signing: `OC_TOKEN_HEADER` (`prod-resign`), and the `header-resign` service account, Role, RoleBinding and token Secret in `d62e77-prod` | Deleted 2026-12-14                                                                              |
| `NOTIFICATION_CLIENT_ID` (repository and `test` variables) was used by nothing                                                                                       | Deleted 2026-12-14                                                                              |
| `PROD_URL` is unset, so the Tests workflow skips PROD's live shared-ui manifest check                                                                                | Deferred to launch: set it then ([first PROD deploy](./runbooks/first-prod-deploy.md))          |
| The CSP allowed third-party origins nothing used (Google Fonts, FontAwesome CDN, OpenStreetMap tiles, `www.w3.org`)                                                  | Removed from the edge CSP (#160)                                                                |
| Egress outside the cluster is any address on TCP 443                                                                                                                 | Accepted for now: Keycloak's and Vault's ranges aren't published as stable. Revisit if they are |

## Keeping it current

- **When:** in the same PR as any new service, image, external system, GitHub variable or secret, or outbound
  connection; and at each quarterly [access review](./runbooks/access-review.md), repeat the
  reconciliation above and add a dated line here.
- **Who:** the SDG team.

| Date       | By             | Result                                                                                                                                                                                         |
| :--------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Sid McLaughlin | First reconciliation: 4 doc fixes; CSP narrowed (#160); unused variables, secrets and the `header-resign` objects deleted; Sysdig token rotated. `PROD_URL` deferred to launch; 1 accepted gap |
