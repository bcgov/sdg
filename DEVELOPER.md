# Developer Guide

## Pull Request-Based Workflows with Sample Stack

This repository deploys the SDG portal, a modern web application stack, to OpenShift using GitHub Actions, incorporating best practices for CI/CD, security, and observability. It is based on [bcgov/quickstart-openshift](https://github.com/bcgov/quickstart-openshift) and includes built‑in **Maintenance Mode Automation**, which allows an app to go on autopilot for security and dependency updates. This limits developer involvement to critical issues only, drastically reducing labor costs and freeing up resources for higher priority work.

**Includes:**

- Pull Request-based pipeline
- Sandboxed development environments: a full, throwaway stack per pull request
- Gated/controlled production deployments (optional)
- Container publishing (ghcr.io) of nine images: `portal-web`, `portal-api`, `console-web`, `console-api`, `gateway-api`, `core-api`, `shared-ui` (the shared UI elements' loader and bundle), `database` (the migrator) and `edge`
- Helm charts (`charts/`) with an `sdg` umbrella chart, deployed with Helm from GitHub Actions
- Secrets from Vault, injected by the Vault Agent sidecar; database and cache credentials generated in-cluster
- Security, vulnerability, infrastructure, and container scan tools
- Out-of-the-box alignment with **OWASP ASVS** Level 1 & 2 controls (see [SECURITY.md](./SECURITY.md#owasp-asvs-alignment))
- Inline Coraza WAF at the edge and NetworkPolicies between tiers
- Automatic dependency patching via [bcgov/renovate-config](https://github.com/bcgov/renovate-config)
- Maintenance Mode Automation (hands‑off updates, low‑dev mode) via the same Renovate config
- Enforced code reviews and workflow jobs (pass|fail)
- Prometheus metrics export from portal-api and the edge, and an optional self-hosted Grafana LGTM stack (ADR 0001)
- Rolling updates with zero downtime in PROD
- Database migrations with Drizzle, run as initContainers: the `database` image migrates the `core` schema before core-api starts, and portal-api migrates its sessions before it starts
- Pod disruption budgets for high availability
- Self-healing through probes/checks (startup, readiness, liveness)
- Helm chart lint, unit tests and schema validation; workflow lint (actionlint)
- k6 load tests against TEST, weekly
- Local stack with compose behind Caddy and the WAF at `https://sdg.localhost`
- **Sample application stack** (pnpm + Turborepo monorepo):
  - Database: PostgreSQL 17 + PostGIS 3.5 (Crunchy PGO), Drizzle; each service has its own login and schema (`core`, `portal`, `console`); portal-api keeps the express-session store (encrypted at rest; pg_cron deletes expired sessions every 15 minutes)
  - Frontend: `portal-web`, React + Vite with TanStack Router, served by Caddy
  - Edge: Caddy with Coraza WAF, routing by host: the portal host sends `/api*` to portal-api, `/shared-ui/*` to shared-ui (the shared-ui loader, manifest and bundles, the only path other origins may read) and everything else to portal-web; the console host (`<release>-console`) sends `/api*` to console-api and everything else to console-web; the gateway host (`<release>-gateway`) sends `/api*` to gateway-api and answers everything else with 404
  - Backend: `portal-api`, a thin NestJS backend-for-frontend on `@repo/bff-core` (Keycloak OIDC sign-in, sessions) that forwards `/api` calls to `core-api`, which owns the principals and the `core` schema
  - Console: `console-web` (React: a sign-in card, then a sidebar app shell built from `design-system` around the service-account registry) and `console-api`, a second backend-for-frontend on `@repo/bff-core` that signs privileged government users in with IDIR (cookie `console.sid`, `console` schema) and forwards to `core-api`; a sign-in without the `admin` client role is ended at Keycloak and lands on `/not-authorized`
  - Service accounts: `gateway-api`, a NestJS forwarder on `@repo/server-core` only (no login, session or database). It forwards `GET /api/v1/gateway/…` with the caller's client-credentials Bearer token to core-api, which verifies it and checks the client against the registry (403 when it is not registered and enabled). gateway-api answers 401 itself to a missing or non-Bearer `Authorization`, 405 to any method other than GET, and 404 outside the gateway routes, without calling core-api
  - Shared packages: `design-system`, `shared-ui` (the shared web components, today `<sdg-header>`, every site loads from the edge through one loader), `auth`, `bff-core`, `server-core`, `database`
  - Diagrams: C4 context, container, component and deployment views in [`docs/architecture.md`](./docs/architecture.md)
  - Data at rest, encryption and the key and certificate inventory: [`docs/data-at-rest.md`](./docs/data-at-rest.md)

# Setup

Setup takes an hour or less, plus waiting for the platform team to issue the Keycloak clients (portal and console). Scripts in [`scripts/`](./scripts/) do the GitHub and OpenShift parts. Each one previews its changes by default, makes them only with `--apply`, and is safe to re-run: it changes only what differs and leaves everything else alone. Running any of them without `--apply` verifies the setup: it ends with `All set: nothing to change.`, or exits non-zero with the number of things to change. It confirms secrets exist but can't verify their values. Run them yourself, with your own logins.

## Checklist

1. **Accounts** (by hand): [GitHub accounts](https://github.com/signup) for the team. For BC Government, also IDIR accounts and membership in the bcgov GitHub organization ([instructions](https://developer.gov.bc.ca/docs/default/component/bc-developer-guide/use-github-in-bcgov/bc-government-organizations-in-github/#directions-to-sign-up-and-link-your-account-for-bcgov)).
2. **OpenShift namespaces** (by hand): request a project set (DEV, TEST and PROD) from Platform Services at the [registry](https://registry.developer.gov.bc.ca). You get a licence plate, e.g. `abc123`, and namespaces `abc123-dev`, `abc123-test`, `abc123-prod` and `abc123-tools`. Each namespace needs the Crunchy Postgres operator (PGO v5) watching it, which BC Gov platforms provide.
3. **Create the repository** (by hand): use this repository as a template.

   ![](./.github/graphics/template.png)

4. **Log in** (by hand): `gh auth login`, then in the OpenShift console select your name (top right) > `Copy login command` and paste it into a shell (`oc login --token=... --server=...`). You need admin rights on the repo and edit rights in all three namespaces.
   Then run steps 5 to 7 with one command, which previews by default and exits non-zero if anything needs changing; add `--apply` to make the changes:
   ```bash
   scripts/setup.sh --plate abc123 --reviewers alice,bcgov/my-team   # preview, then add --apply
   ```
5. **OpenShift deploy account**: creates the `github-actions` service account, `edit` role binding and `github-actions-token` Secret in each namespace. In `<plate>-prod` it also creates the shared-ui re-signer's account: service account `shared-ui-resign`, a Role and RoleBinding `shared-ui-resign` that can only get and patch the ConfigMap `<repo>-prod-shared-ui-manifest`, and its `shared-ui-resign-token` Secret (see [Shared UI signing keys](#shared-ui-signing-keys)). The release name comes from the repository's name (`--repo`, default the current one).
   ```bash
   scripts/setup-openshift.sh --plate abc123          # preview, then add --apply
   ```
6. **GitHub environments, secrets and variables**: creates the `test`, `prod` and `prod-resign` environments (PROD with required reviewers if you name them; without `--reviewers` it reports the current ones; `prod-resign` never has reviewers) and limits which refs can deploy to them: `test` and `prod-resign` `main` only, `prod` `main` and `v*` tags, removing any other rule. It sets the `OC_NAMESPACE` variable and `OC_TOKEN` secret for pull requests (repository level), TEST and PROD, plus the `OC_SERVER` variable, `OC_NAMESPACE=<plate>-prod` and `OC_TOKEN_SHARED_UI` (from `shared-ui-resign-token`) for `prod-resign`, and `SHARED_UI_FLOOR_TEST` and `SHARED_UI_FLOOR_PROD` to `0` when unset (it never changes a floor that is set). It checks that the shared-ui signing keys and key ids exist (step 10) and that no `SHARED_UI_SIGNING_KEY` is stored at repository level, where pull requests could read it. It also checks the `KEYCLOAK_ISSUER_URL`, `KEYCLOAK_CLIENT_ID` and `KEYCLOAK_CONSOLE_CLIENT_ID` variables for each (and `CONSOLE_ALLOWED_RANGES`, `PGBACKREST_S3_ENDPOINT` and `PGBACKREST_S3_BUCKET` for `prod`), and that the backups' `<release>-postgres-pgbackrest` Secret exists in TEST and PROD ([runbook](./docs/runbooks/database-backup-restore.md)), and prints the `gh variable set` command for any that are missing; it never invents them. Without `--plate` it reads the plate from existing `OC_NAMESPACE` variables. Secrets that are already set are never overwritten. Secret values are piped from `oc` straight into `gh secret set`; they're never printed or written to disk, and previews show only the secret's name.
   ```bash
   scripts/setup-environments.sh --plate abc123 --reviewers alice,bcgov/my-team   # preview, then add --apply
   ```
7. **GitHub repository settings**: the `main` ruleset (including approval of the last push, which the unattended shared-ui re-signer relies on), pull request settings and private vulnerability reporting (see [Repository Configuration](#repository-configuration)).
   ```bash
   scripts/setup-github.sh                              # preview, then add --apply
   ```
8. **Vault secrets** (by hand): write `SESSION_SECRET` and `KEYCLOAK_CLIENT_SECRET` to Vault at `<plate>-nonprod/portal-api` and `<plate>-nonprod/console-api` (pull requests and TEST), and at `<plate>-prod/portal-api` and `<plate>-prod/console-api` (PROD). The two apps use different clients, so their secrets differ. DEV and TEST loginproxy issue different secrets for the same client, so give TEST its own paths (for example `<plate>-nonprod/test/portal-api` and `<plate>-nonprod/test/console-api`) and set `VAULT_SECRET_PATH` and `CONSOLE_VAULT_SECRET_PATH` on the `test` environment. See [Vault](#vault).
9. **Keycloak clients** (by hand): add `https://<release>.apps.<cluster>.devops.gov.bc.ca/api/auth/callback` and `https://<release>.apps.<cluster>.devops.gov.bc.ca/` as valid redirect URIs. Wildcards are allowed on the pull request and TEST clients, so `https://<repo>-*.apps.<cluster>.devops.gov.bc.ca/*` covers every pull request. They are not allowed in PROD: list the exact `https://<repo>-prod.apps.<cluster>.devops.gov.bc.ca` URIs (and the vanity URL's, if you set [`ROUTE_HOST`](#optional-values)).
   Request a second client for the console: IDIR, confidential, with an `admin` client role (core-api refuses a console token without it). Its redirect URIs are `https://<release>-console.apps.<cluster>.devops.gov.bc.ca/api/auth/callback`, and its post-logout redirect URIs are `https://<release>-console.apps.<cluster>.devops.gov.bc.ca/` and `.../not-authorized`. DEV allows a wildcard for every pull request's console host (`https://<repo>-*-console.apps.<cluster>.devops.gov.bc.ca/*`); TEST uses its exact `<repo>-test-console` host or a wildcard if the client allows it; PROD lists the exact `<repo>-prod-console` URIs. Set `KEYCLOAK_CONSOLE_CLIENT_ID` (repository, `test` and `prod` scopes) to that client's id; it also tells core-api which client's tokens are administrators'. The gateway host needs no client of its own: each service account is a client-credentials client in the same realm, registered by an administrator in console-web.
10. **Shared UI signing keys** (by hand, after steps 5 to 7 are applied): generate the `pr`, `test` and `prod` keysets offline, commit the public keys and regenerated loaders, then store each primary private key and key id in GitHub. Every deploy signs the shared-ui manifest and fails without its key. Follow [the shared-ui signing runbook](./docs/runbooks/shared-ui-signing.md); see [Shared UI signing keys](#shared-ui-signing-keys).
11. **First pull request**: open one to run the pipeline, then make the packages public (see [Packages](#packages)).
    PROD's first release and launch follow the [First PROD deploy runbook](./docs/runbooks/first-prod-deploy.md).
12. **Optional** (by hand): [SonarCloud](#code-quality-with-sonarcloud), [Renovate](#renovate), Sysdig, a vanity URL with TLS, team members and the [GoldDR warm standby](#golddr-warm-standby-optional), all described below.

### Adding the console app to an existing deployment

Teams that already run the portal alone do these by hand (agents never do):

- Before merging the PR that adds the `core`/`portal`/`console` logins and schemas, delete the TEST `PostgresCluster` and its PVCs, so the merge deploy recreates it with the new init SQL (PGO runs init SQL only on creation). After the merge, do the same for every PR environment still open; PR data is throwaway. PROD's first release creates its cluster fresh.
- Developers recreate the local Postgres volume once after pulling (`podman compose down -v`, or remove `portal-pgdata`), because the dev init script runs only on a fresh volume.
- Before the PR that deploys console-api is opened, request the DEV console client and set `KEYCLOAK_CONSOLE_CLIENT_ID` and the `console-api` Vault secret (checklist steps 8 and 9). Before it is merged, do the same for TEST, because the merge deploys console-api there; PROD needs it before the first release that includes console-api.

## Secrets, Variables and Environments

Configuration lives in three places:

- **GitHub** holds what the workflows need to reach the cluster, render the chart and sign the shared-ui manifest. Repository-level values are used by pull request deploys; `test` and `prod` environment values override them for those deploys, and `prod-resign` holds only what the Shared UI Re-sign workflow needs for PROD. Checklist steps 5 and 6 set the required ones; step 10 stores the signing keys.
- **OpenShift** holds credentials that are created in the cluster and never leave it.
- **Vault** holds the application secrets that people choose. The Vault Agent sidecar renders them into portal-api's pod at startup.

### GitHub

| Environment                      | Name                                                                                                                                                                                                                                                               | Description                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| none                             | `vars.OC_SERVER`                                                                                                                                                                                                                                                   | OpenShift API server, `https://api.<cluster>.devops.gov.bc.ca:6443` (repository-level)                                                                                         |
| none                             | `vars.OC_NAMESPACE`                                                                                                                                                                                                                                                | PR namespace, `<plate>-dev`                                                                                                                                                    |
| none                             | `secrets.OC_TOKEN`                                                                                                                                                                                                                                                 | PR service token (from the `github-actions-token` Secret in `<plate>-dev`)                                                                                                     |
| none                             | `vars.KEYCLOAK_ISSUER_URL`, `vars.KEYCLOAK_CLIENT_ID`                                                                                                                                                                                                              | PR portal-api Keycloak client                                                                                                                                                  |
| none                             | `vars.KEYCLOAK_CONSOLE_CLIENT_ID`                                                                                                                                                                                                                                  | PR console (IDIR) Keycloak client: console-api's, and the console client core-api accepts                                                                                      |
| none                             | `vars.PLAYWRIGHT_CLIENT_USERNAME`                                                                                                                                                                                                                                  | E2E client username to run authenticated tests in portal-web and load                                                                                                          |
| none                             | `secrets.PLAYWRIGHT_CLIENT_PASSWORD`                                                                                                                                                                                                                               | E2E client password to run authenticated tests in portal-web and load                                                                                                          |
| test                             | `vars.OC_NAMESPACE`                                                                                                                                                                                                                                                | TEST namespace, `<plate>-test`                                                                                                                                                 |
| test                             | `secrets.OC_TOKEN`                                                                                                                                                                                                                                                 | TEST service token (from `<plate>-test`)                                                                                                                                       |
| test                             | `vars.KEYCLOAK_ISSUER_URL`, `vars.KEYCLOAK_CLIENT_ID`                                                                                                                                                                                                              | TEST portal-api Keycloak client                                                                                                                                                |
| test                             | `vars.KEYCLOAK_CONSOLE_CLIENT_ID`                                                                                                                                                                                                                                  | TEST console Keycloak client                                                                                                                                                   |
| prod                             | `vars.OC_NAMESPACE`                                                                                                                                                                                                                                                | PROD namespace, `<plate>-prod`                                                                                                                                                 |
| prod                             | `secrets.OC_TOKEN`                                                                                                                                                                                                                                                 | PROD service token (from `<plate>-prod`)                                                                                                                                       |
| prod                             | `vars.KEYCLOAK_ISSUER_URL`, `vars.KEYCLOAK_CLIENT_ID`                                                                                                                                                                                                              | PROD portal-api Keycloak client                                                                                                                                                |
| prod                             | `vars.KEYCLOAK_CONSOLE_CLIENT_ID`                                                                                                                                                                                                                                  | PROD console Keycloak client                                                                                                                                                   |
| none                             | `secrets.SHARED_UI_SIGNING_KEY_PR`                                                                                                                                                                                                                                 | Primary private key (JWK) of the `pr` keyset; signs PR shared-ui manifests, trusted only by the pr loader                                                                      |
| none                             | `vars.SHARED_UI_SIGNING_KEY_ID_PR`                                                                                                                                                                                                                                 | Its key id, e.g. `pr-primary-20261123`                                                                                                                                         |
| test                             | `secrets.SHARED_UI_SIGNING_KEY`                                                                                                                                                                                                                                    | Primary private key (JWK) of the `test` keyset; never a repository secret                                                                                                      |
| test                             | `vars.SHARED_UI_SIGNING_KEY_ID`                                                                                                                                                                                                                                    | Its key id, e.g. `test-primary-20261123`                                                                                                                                       |
| prod                             | `secrets.SHARED_UI_SIGNING_KEY`                                                                                                                                                                                                                                    | Primary private key (JWK) of the `prod` keyset                                                                                                                                 |
| prod                             | `vars.SHARED_UI_SIGNING_KEY_ID`                                                                                                                                                                                                                                    | Its key id, e.g. `prod-primary-20261123`                                                                                                                                       |
| prod-resign                      | `vars.OC_NAMESPACE`                                                                                                                                                                                                                                                | PROD namespace, `<plate>-prod`                                                                                                                                                 |
| prod-resign                      | `secrets.OC_TOKEN_SHARED_UI`                                                                                                                                                                                                                                       | Re-signer token (from `shared-ui-resign-token` in `<plate>-prod`): get and patch on the manifest ConfigMap only                                                                |
| prod-resign                      | `secrets.SHARED_UI_SIGNING_KEY`, `vars.SHARED_UI_SIGNING_KEY_ID`                                                                                                                                                                                                   | A copy of PROD's signing key and its key id                                                                                                                                    |
| none                             | `vars.SHARED_UI_FLOOR_TEST`, `vars.SHARED_UI_FLOOR_PROD`                                                                                                                                                                                                           | Lowest build sequence TEST and PROD will sign, `0` until a release is withdrawn                                                                                                |
| none (opt)                       | `vars.TEST_URL`, `vars.PROD_URL`                                                                                                                                                                                                                                   | TEST and PROD portal URLs; when set, Tests fails if a live shared-ui manifest expires within 30 days                                                                           |
| any (opt)                        | `vars.VAULT_SECRET_PATH`                                                                                                                                                                                                                                           | Vault KV path; default `<plate>-nonprod/portal-api` (PROD: `<plate>-prod/portal-api`)                                                                                          |
| any (opt)                        | `vars.CONSOLE_VAULT_SECRET_PATH`                                                                                                                                                                                                                                   | console-api's Vault KV path; default `<plate>-nonprod/console-api` (PROD: `<plate>-prod/console-api`)                                                                          |
| any (opt)                        | `vars.MAINTENANCE_MODE`                                                                                                                                                                                                                                            | `true`: the portal shows a placeholder and portal and gateway `/api` answer 503; console untouched; unset is on for prod, off elsewhere (SDG-785)                              |
| prod                             | `vars.CONSOLE_ALLOWED_RANGES`                                                                                                                                                                                                                                      | Addresses or CIDRs (spaces or commas) that may reach the PROD console host, everyone else 403; its deploy fails without it (SDG-786)                                           |
| any (opt)                        | `vars.CONSOLE_ALLOWED_RANGES`                                                                                                                                                                                                                                      | The same for a PR (repository level) or TEST, e.g. your own address as a `/32` to check VPN access; unset leaves the console open                                              |
| prod                             | `vars.PGBACKREST_S3_ENDPOINT`, `vars.PGBACKREST_S3_BUCKET`                                                                                                                                                                                                         | OCIO Object Storage host and bucket for the off-cluster, encrypted backup repo; its deploy fails without them (SDG-758, [runbook](./docs/runbooks/database-backup-restore.md)) |
| test (opt)                       | `vars.PGBACKREST_S3_ENDPOINT`, `vars.PGBACKREST_S3_BUCKET`                                                                                                                                                                                                         | The same for TEST; unset keeps TEST's backups on the namespace PVC only                                                                                                        |
| test, prod (opt)                 | `vars.PGBACKREST_S3_REGION`, `vars.PGBACKREST_S3_PATH`                                                                                                                                                                                                             | Region (default `us-east-1`; Object Storage ignores it) and repo prefix in the bucket (default `/<release>-postgres`)                                                          |
| prod (opt)                       | `vars.ROUTE_HOST`                                                                                                                                                                                                                                                  | Vanity URL hostname (repository or environment)                                                                                                                                |
| prod (opt)                       | `secrets.TLS_CERTIFICATE`                                                                                                                                                                                                                                          | Leaf certificate PEM for vanity URL                                                                                                                                            |
| prod (opt)                       | `secrets.TLS_PRIVATE_KEY`                                                                                                                                                                                                                                          | Private key PEM for vanity URL                                                                                                                                                 |
| prod (opt)                       | `secrets.TLS_CA_CERTIFICATE`                                                                                                                                                                                                                                       | Issuing CA PEM for vanity URL                                                                                                                                                  |
| none (opt)                       | `vars.DR_STATE_PUBLIC_KEYS_TEST`, `vars.DR_STATE_PUBLIC_KEYS_PROD`                                                                                                                                                                                                 | GoldDR: each target's marker public key(s), PEM; releases, merges and the DR workflows verify the marker with them ([GoldDR](#golddr-warm-standby-optional))                   |
| test, prod (opt)                 | `vars.DR_ENABLED`, `vars.POSTGRES_CUSTOM_TLS`                                                                                                                                                                                                                      | GoldDR: `true` renders the tunnel, gate and agent; `true` switches Postgres to the target CA's certificates, which DR needs                                                    |
| test, prod (opt)                 | `vars.DR_PEER_ADDRESS`, `vars.DR_PEER_PORT`                                                                                                                                                                                                                        | GoldDR: the peer site's F5 address and port for the tunnel (on `test`/`prod`, GoldDR's; on `test-dr`/`prod-dr`, Gold's)                                                        |
| test-dr, prod-dr                 | `vars.OC_NAMESPACE`, `vars.OC_SERVER`, `secrets.OC_TOKEN`, and a copy of `test`'s or `prod`'s deploy variables and shared-ui key                                                                                                                                   | GoldDR's deploys; environment-level `OC_SERVER` (GoldDR's API), never the repository one                                                                                       |
| prod-dr-resign                   | `vars.OC_NAMESPACE`, `vars.OC_SERVER`, `secrets.OC_TOKEN_SHARED_UI`, `secrets.SHARED_UI_SIGNING_KEY`, `vars.SHARED_UI_SIGNING_KEY_ID`                                                                                                                              | Shared UI Re-sign on GoldDR's PROD                                                                                                                                             |
| test-failover, prod-failover     | `vars.OC_SERVER_GOLD`, `vars.OC_SERVER_GOLDDR`, `secrets.OC_TOKEN_GOLD`, `secrets.OC_TOKEN_GOLDDR`, `secrets.DR_STATE_SIGNING_KEY`, `secrets.DR_STATE_DEPLOY_KEY`, the deploy variables, `vars.DR_PEER_ADDRESS_GOLD`/`_GOLDDR`, `vars.DR_PEER_PORT_GOLD`/`_GOLDDR` | DR Promote and DR Failback: both clusters' deploy tokens and the marker's keys; `prod-failover` has `prod`'s reviewers                                                         |
| test-dr-monitor, prod-dr-monitor | `vars.OC_SERVER_GOLD`, `vars.OC_SERVER_GOLDDR`, `secrets.OC_TOKEN_GOLD`, `secrets.OC_TOKEN_GOLDDR`                                                                                                                                                                 | Read-only `dr-monitor` tokens: the lag check and the DR workflows' preflights                                                                                                  |
| none (opt)                       | `secrets.SONAR_TOKEN`                                                                                                                                                                                                                                              | See [SonarCloud](#code-quality-with-sonarcloud)                                                                                                                                |
| none (opt)                       | `secrets.SYSDIG_API_TOKEN`                                                                                                                                                                                                                                         | PROD alert sync                                                                                                                                                                |

Deploys install the `charts/sdg` Helm chart as release `<repo>-<target>` (`sdg-12`, `sdg-test`, `sdg-prod`) at `https://<release>.apps.<cluster>.devops.gov.bc.ca`, with the console app at `https://<release>-console.apps.<cluster>.devops.gov.bc.ca` and the service-account gateway at `https://<release>-gateway.apps.<cluster>.devops.gov.bc.ca`. [`scripts/deploy-values.sh`](./scripts/deploy-values.sh) derives the host, images and Vault settings (role `<plate>-nonprod`/`<plate>-prod`, service account `<plate>-vault`, auth path `auth/k8s-<cluster>`) from these values; sizes per environment live in `charts/sdg/values-{pr,test,prod}.yaml`. The Keycloak issuer URL and client ids reach portal-api, console-api and core-api through ConfigMaps; they are not secrets.

**Copied the template before `OC_NAMESPACE` became a variable?** Move it: `gh variable set OC_NAMESPACE --body <plate>-dev`, and the same with `--env test` / `--env prod` (or run `scripts/setup-environments.sh --apply`). The old secret is unused and can be deleted. `DB_PASSWORD` is no longer used either (see [OpenShift](#openshift)).

### OpenShift

Nobody sets these by hand; they are created in the namespace and read there.

| Secret                                                                                    | Namespace(s)                       | Holds                                                                                    | Created by                                                                                    |
| ----------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `github-actions-token`                                                                    | `<plate>-dev/test/prod`            | Deploy service account token                                                             | `scripts/setup-openshift.sh`; copied to GitHub `OC_TOKEN` by checklist step 6                 |
| `shared-ui-resign-token`                                                                  | `<plate>-prod`                     | Shared UI re-signer token: get and patch on the manifest ConfigMap                       | `scripts/setup-openshift.sh`; copied to `prod-resign`'s `OC_TOKEN_SHARED_UI` by step 6        |
| `dr-monitor-token`                                                                        | `<plate>-test/prod`, both clusters | GoldDR's read-only token: get on the PostgresCluster and the dr-agent's status ConfigMap | `scripts/setup-openshift.sh --dr` / `--cluster golddr`; copied to `<target>-dr-monitor`       |
| `<release>-postgres-tls`, `<release>-postgres-replication-tls`, `<release>-pg-tunnel-tls` | `<plate>-test/prod`, both clusters | Postgres and tunnel certificates from the target's CA (GoldDR)                           | A person, from Vault ([runbook](./docs/runbooks/database-backup-restore.md#tls-certificates)) |
| `<release>-postgres-pguser-<login>`                                                       | the release's namespace            | `DATABASE_URL` (key `uri`) of logins `core`, `portal`, `console`                         | The Crunchy operator, from the chart's `PostgresCluster`                                      |

On first install the core-api, portal-api and console-api pods wait (`CreateContainerConfigError`) until the operator has created their database user Secrets; the migrators then retry until the database accepts connections.

### Vault

portal-api and console-api each read two secrets from a Vault KV v2 secret. Deploys use the role `<plate>-nonprod` (pull requests and TEST) or `<plate>-prod` (PROD) with the `<plate>-vault` service account; portal-api's path defaults to `<role>/portal-api` and console-api's to `<role>/console-api`; `VAULT_SECRET_PATH` and `CONSOLE_VAULT_SECRET_PATH` change them. Pull requests and TEST share the `<plate>-nonprod` role, so TEST needs its own paths when its client secrets differ from DEV's.

| Key                      | Description                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`         | Session cookie signing and stored-session encryption key, at least 32 characters (e.g. `openssl rand -base64 48`); rotating it signs everyone out |
| `KEYCLOAK_CLIENT_SECRET` | Secret of the Keycloak confidential client named by `KEYCLOAK_CLIENT_ID` (portal-api) or `KEYCLOAK_CONSOLE_CLIENT_ID` (console-api)               |

Values must not contain `'` or newlines. The Vault Agent writes them to `/vault/secrets/portal-api.env`, which portal-api loads with `node --env-file`; console-api's is `/vault/secrets/console-api.env`. See [`charts/README.md`](./charts/README.md) for where every other value lives and how to deploy without Vault.

### Shared UI signing keys

Every deploy signs shared-ui's release manifest (`/shared-ui/v1/manifest.json`), and the SRI-pinned loader that embedding sites load runs the bundle only when the signature verifies with a key built into that loader. Each environment has its own keyset (`pr`, `test`, `prod`), each with a primary and a backup key pair. The public keys are committed in `packages/shared-ui/keys/<keyset>.json` and baked into `packages/shared-ui/loaders/<keyset>/loader.js`, whose integrity is in `loaders.lock.json`.

Where the private keys live:

- **Primary**: a GitHub secret only usable by the workflows that sign for that environment: `SHARED_UI_SIGNING_KEY_PR` (repository, trusted only by the pr loader), `SHARED_UI_SIGNING_KEY` on `test`, and on `prod` and `prod-resign` (the same PROD key in both). The `test` and `prod` keys must never be repository secrets: pull request workflows can read those. Each secret's key id goes in the matching `SHARED_UI_SIGNING_KEY_ID` variable.
- **Backup**: offline or under separate custody, never in GitHub or the cluster. It is used only to rotate away from a lost primary.
- The `dev` keyset's private keys are committed (`keys/dev.private.json`) and trusted only by the local dev loader.

The keys are never reachable from the edge, the `shared-ui` image or the cluster: CI signs the manifest and passes it to Helm. The `prod-resign` environment lets the daily Shared UI Re-sign workflow refresh PROD's signature without a reviewer, so it is limited to `main`, its OpenShift token can only get and patch the manifest ConfigMap, and the `main` ruleset requires approval of the last push so nothing reaches `main` unreviewed.

Generate a keyset on a trusted workstation, with the private keys written outside the repository:

```bash
pnpm --filter @repo/shared-ui generate-keys test --out ~/sdg-shared-ui-keys/test   # writes keys/test.json and two private JWK files
pnpm --filter @repo/shared-ui build:loaders                                      # regenerates loaders/ and loaders.lock.json
```

Commit `keys/`, `loaders/` and `loaders.lock.json` through a pull request, then store the primary: `gh secret set SHARED_UI_SIGNING_KEY --env test < ~/sdg-shared-ui-keys/test/test-primary-<date>.private.jwk.json` and `gh variable set SHARED_UI_SIGNING_KEY_ID --env test --body test-primary-<date>`. Move the backup file to offline custody and delete the working copies. `scripts/setup-environments.sh` reports any key or key id still missing.

**Rotation.** A new key means a new loader: the loader trusts exactly the keys built into it, and embedding sites pin the loader's integrity. Rotating to the backup after losing the primary needs no change on embedding sites (store the backup as the secret and its id as the variable). Replacing a compromised key, primary or backup, or replacing both, needs a new keyset and loader, which is a breaking change for every embedding site. The [runbook](./docs/runbooks/shared-ui-signing.md) has the steps for setup, rollback, withdrawal, re-signing and rotation.

### Optional Values

Set these by hand with `gh secret set` / `gh variable set` when you need them.

**`SYSDIG_API_TOKEN`**

Sysdig API token used to sync the PROD email-alert set on every PROD deploy (releases). Optional: if unset, the `monitor-prod` step no-ops with a warning, so the deploy still succeeds.

Your `SysdigTeam` CR (in `<plate>-tools`) only creates the Sysdig team and its members; no Secret in the cluster holds a token. Copy it from Sysdig Monitor (`https://app.sysdigcloud.com`): switch to your team, then open **Settings → User Profile → Sysdig Monitor API Token**. Store it on the `prod` environment with `gh secret set SYSDIG_API_TOKEN --env prod` (it prompts for the value). The token belongs to the person who copied it and works only for the team selected when it was copied, so replace it when that person leaves the team or resets it.

- Reference: `${{ secrets.SYSDIG_API_TOKEN }}`
- Alert templates live in [`monitoring/alerts/`](./monitoring/alerts/) and cover `portal-web`, `portal-api` and `edge`. Add or remove files to customize the alert set per app — see [`bcgov/actions-openshift` (sysdig-monitor)](https://github.com/bcgov/actions-openshift) for the template schema and placeholder vocabulary.

**`OBSERVABILITY`, `GRAFANA_OIDC_CLIENT_ID` and the `tools` environment**

The observability stack (ADR 0001, `charts/README.md`, Observability). Optional, and off until set up by a person on the team:

1. Request a Keycloak client for Grafana (redirect URI `https://grafana-<plate>-{tools,prod}.apps.<cluster>.devops.gov.bc.ca/login/generic_oauth`) with client roles `admin`, `editor` and `viewer`; users without one are refused. Set its id as the `GRAFANA_OIDC_CLIENT_ID` variable.
2. In Vault, create `<plate>-nonprod/grafana` and `<plate>-prod/grafana` with `OIDC_CLIENT_SECRET` and `ADMIN_PASSWORD`.
3. Set up the tools namespace and pod discovery with the setup scripts (preview first, then `--apply`):
   - `scripts/setup-openshift.sh --observability`: the deploy account (`github-actions`, `edit`, token Secret) in `<plate>-tools`, and Alloy's read-only pod discovery (Role and RoleBinding `observability-discovery`) in dev, test and prod. The deploy account can't create RBAC, so this is done by a person.
   - `scripts/setup-environments.sh --observability`: the `tools` GitHub environment with `OC_NAMESPACE=<plate>-tools` and `OC_TOKEN` from that token. Check `oc describe quota -n <plate>-<env>` first: the stack requests about 140m CPU and 900Mi memory (Vault agent included). In tools (1Gi of PVC in total) only metrics and logs get volumes, 960Mi together, and traces and Grafana's state live on emptyDir; prod's `values-prod.yaml` asks for 12.25Gi.
4. Run the **Observability** workflow (stack `tools`, later `prod`); it also runs on any change to `charts/observability` on main.
5. Set the `OBSERVABILITY` variable to `true`. From the next deploy, PR, test and prod releases report to their stack (`scripts/deploy-values.sh`).

**`ROUTE_HOST` (vanity URL certificate)**

Vanity URL hostname for the application (e.g., `myapp.gov.bc.ca` — hostname only, no scheme). Optional repository variable. While it is unset, the standalone `Cert Keeper` workflow ([`cert-keeper.yml`](./.github/workflows/cert-keeper.yml)) does nothing.

- Reference: `${{ vars.ROUTE_HOST }}`
- Set as a repository variable: `gh variable set ROUTE_HOST --body 'myapp.gov.bc.ca'`. The workflow checks `ROUTE_HOST` at job level, so it must be a repository variable, not an environment-only variable.
- Once `ROUTE_HOST` is set, `Cert Keeper` runs daily and on-demand (`workflow_dispatch`) to keep a [Let's Encrypt](https://letsencrypt.org/) certificate valid on `<repo>-vanity-url` pointing to `<repo>-prod-edge` (or pass `tls_certificate` / `tls_private_key` / `tls_ca_certificate` if using pre-supplied certificates). See the [cert-keeper README](https://github.com/bcgov/actions-openshift/blob/main/cert-keeper/README.md#add-a-host-step-by-step).
- Add `https://<ROUTE_HOST>/api/auth/callback` and `https://<ROUTE_HOST>/` to the PROD Keycloak client's redirect URIs.

### GoldDR warm standby (optional)

A second, read-only copy of TEST and PROD on GoldDR, Gold's fallback cluster in Calgary, which a person promotes when
Gold is lost (SDG-801, ADR 0002). Off until a person sets it up with the
[backup runbook's GoldDR setup](./docs/runbooks/database-backup-restore.md#first-time-setup-golddr), TEST first; the
variables, environments and Secrets are in the tables above. The setup scripts take `--cluster golddr` (logged in to
GoldDR) and `--dr` (on Gold, and for `scripts/setup-github.sh`'s `dr-state` and `release-tags` rulesets); without them
they behave as before.

GoldDR's hosts are `https://<release>.apps.golddr.devops.gov.bc.ca`, `-console` and `-gateway`. **Register their
Keycloak redirect URIs well before the target's DR is enabled**, on the same clients: `https://<release>.apps.golddr.devops.gov.bc.ca/api/auth/callback`
and `https://<release>.apps.golddr.devops.gov.bc.ca/` on the portal client, and the console client's
`https://<release>-console.apps.golddr.devops.gov.bc.ca/api/auth/callback`, `/` and `/not-authorized`. BC Gov SSO fails
over to a DR cluster in Calgary that runs from a backup snapshot, so URIs added after the last snapshot are missing
there, and changes made while SSO is in DR mode are lost when it returns: **never change the integration while SSO is
in DR mode.** DR Promote's preflight sends an `authorize` request for each client from inside GoldDR, which checks the
URIs against whichever SSO cluster is serving.

### PROD Deployment Branches and Tags (optional)

| Environment                                                  | Refs                    | Used by                                                                                         |
| ------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------- |
| `test`                                                       | branch `main`           | `merge.yml`, Shared UI Re-sign (TEST)                                                           |
| `prod`                                                       | branch `main`, tag `v*` | `release.yml` (release tags and rollbacks), `cert-keeper.yml`, `observability.yml` (prod stack) |
| `prod-resign`                                                | branch `main`           | Shared UI Re-sign (PROD)                                                                        |
| `test-dr`                                                    | branch `main`           | `merge.yml`'s GoldDR leg, Shared UI Re-sign (TEST on GoldDR)                                    |
| `prod-dr`                                                    | branch `main`, tag `v*` | `release.yml`'s GoldDR leg                                                                      |
| `prod-dr-resign`, `<target>-failover`, `<target>-dr-monitor` | branch `main`           | Shared UI Re-sign (PROD on GoldDR); DR Promote and DR Failback; DR Checks and the DR preflights |

Release tags must match `v*`, or releases can't deploy.

## Releases (optional)

Runbooks: [Releases](./docs/runbooks/releases.md) (every release, rollback, maintenance mode),
[First PROD deploy](./docs/runbooks/first-prod-deploy.md) (from an empty namespace to launch) and
[Incident response](./docs/runbooks/incident-response.md) (when PROD is down, losing data or may have exposed information).

Two workflows deploy:

- `merge.yml` deploys every merge to TEST and runs the tests.
- `release.yml` deploys a published [GitHub release](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) to PROD. It finds the PR that the release's commit came from and deploys that PR's images, the same ones `merge.yml` deployed. Nothing is rebuilt.

PROD is release-only: the `deploy-prod`, `monitor-prod` and `promote` jobs in `merge.yml` are commented out, so merges go to TEST and stop, and PROD changes only when you publish a release. To deploy PROD on every merge instead, uncomment them.

Notes:

- Publish releases from a commit on `main` that was merged from a PR. Commits pushed straight to `main` have no PR images to deploy.
- Publish with generated notes (`gh release create v… --target <sha> --generate-notes`): they are grouped by the PRs' type labels ([Validation](#validation)).
- Release tags must match `v*`: the `prod` environment accepts only those tags (see [Deployment Branches and Tags](#prod-deployment-branches-and-tags-optional)).
- To roll back, dispatch the release workflow on an earlier release's tag: `gh workflow run release.yml --ref <tag>`. It redeploys that release with a freshly signed shared-ui manifest. Never run `helm rollback` by hand. See the [shared-ui signing runbook](./docs/runbooks/shared-ui-signing.md).
- Both workflows share a concurrency group, so they never deploy PROD at the same time.

## Updating Dependencies

Dependabot and Mend Renovate can both provide dependency updates using pull requests. Dependabot is simpler to configure, while Renovate is much more configurable and lighter on resources.

### Renovate

A configuration file (`renovate.json`) is included with this template that sources configuration from our [renovate repository](https://github.com/bcgov/renovate-config).

> [!TIP]
> Once Renovate is set up, you can enable **Maintenance Mode Automation** by following the checklist in the [Maintenance Mode Automation](#maintenance-mode-automation) section of this guide. This will let Renovate auto‑merge safe updates after all CI checks pass.

BC Government employees can request having the Renovate and Renovate Approve GitHub Apps installed on their repository through the [CITZ Service Desk](https://citz-do.atlassian.net/servicedesk/customer/portal/2/). Most others can add their repositories directly from the [Renovate](https://github.com/apps/renovate) and [Renovate Approve](https://github.com/apps/renovate-approve) GitHub Apps.

### Dependabot

Dependabot is no longer recommended as an alternative to Renovate for generating security, vulnerability and dependency pull requests. This repository has Dependabot alerts on (no Dependabot PRs): they appear under the GitHub Security tab, which is only viewable by repository administrators.

## Code Quality with SonarCloud

SonarCloud performs static code analysis, test coverage tracking, and quality gate checks via the `bcgov/action-test-and-analyse` action in [`.github/workflows/analysis.yml`](./.github/workflows/analysis.yml). SonarCloud integration is optional—the test suites and CI pipeline run successfully without it.

BC Government employees can request SonarCloud projects via the [CITZ Service Desk](https://citz-do.atlassian.net/servicedesk/customer/portal/2/group/9/create/594).

### Onboarding Steps

Before submitting the request, ensure the designated project administrator has logged in to the [SonarCloud console under bcgov-sonarcloud](https://sonarcloud.io/organizations/bcgov-sonarcloud/projects) using their GitHub account.

Fill out the intake form using the following selections:

| Field                   | Selection                         | Notes                                                                                         |
| ----------------------- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| **GitHub username**     | `<admin-username>`                | Must be the user who logged into SonarCloud above; will be assigned project administrator.    |
| **GitHub Repo URL**     | `https://github.com/bcgov/<repo>` | Full repository URL.                                                                          |
| **New Code Definition** | **Previous version**              | Quality gates evaluate changes relative to previous releases rather than a rolling day count. |
| **Setup as a monorepo** | **No**                            | One project covers the pnpm workspace (`apps/`, `packages/`, `tooling/`).                     |

### Post-Provisioning Configuration

Once the platform team provisions the project:

1. Generate an analysis token in SonarCloud and save it as the repository secret `SONAR_TOKEN`. Without it the `Tests` job skips the Sonar scan.
2. Check `-Dsonar.projectKey` in [`.github/workflows/analysis.yml`](./.github/workflows/analysis.yml) (`bcgov_sdg`) against the key SonarCloud assigned.

## Dependency Scanning with Knip

This repository uses [Knip](https://knip.dev/) for dependency scanning to identify unused dependencies and exports. Knip runs automatically as part of the Analysis workflow via the `bcgov/action-test-and-analyse` action.

**Note:** As a template repository, Knip runs in **warning mode** (non-blocking) to allow teams to customize dependencies without build failures. Teams can optionally change `dep_scan: warn` to `dep_scan: error` in their forks to enforce dependency scanning as a blocking check.

### Handling Unused Dependencies

When Knip identifies unused dependencies, you have two options:

1. **Remove the dependency** - If it's truly unused, remove it from `package.json`
2. **Report as false positive** - If the dependency is used but not detected by static analysis

### Reporting False Positives

**Do not create team-specific `knip.config.ts` files.** All Knip configuration is managed centrally in the upstream action repository.

If you encounter a false positive (a dependency that is used but flagged as unused), report it upstream:

1. **Verify it's a false positive** by checking:
   - Is it exported from a utility file (e.g., `test-utils.tsx`)?
   - Is it used via dynamic imports?
   - Is it required by build tools or other dependencies?
   - Is it used in configuration files that Knip doesn't analyze?

2. **Open a PR to the upstream repository:**
   - Repository: [`bcgov/action-test-and-analyse`](https://github.com/bcgov/action-test-and-analyse)
   - File: `.knip.json`
   - Add the dependency to the `ignoreDependencies` array

3. **Include justification** in your PR:
   - Why it's a false positive
   - How the dependency is used
   - Example: "Exported from test-utils files for use in tests but may not be directly imported yet. Common pattern in testing utilities."

### Example: Reporting a False Positive

If `@testing-library/user-event` is flagged but exported from `test-utils.tsx`:

**Upstream PR to `bcgov/action-test-and-analyse/.knip.json`:**

```json
{
  "ignoreDependencies": [
    "swagger-ui-express",
    "rimraf",
    "@types/node",
    "@types/react",
    "@types/react-dom",
    "@testing-library/user-event"
  ],
  "ignoreBinaries": ["rimraf"]
}
```

**PR Description:**

> Add `@testing-library/user-event` to ignoreDependencies
>
> This dependency is exported from test-utils files for use in tests but may not be directly imported yet. This is a common pattern in testing utilities where dependencies are re-exported for convenience.

### Common False Positive Patterns

- **Exported APIs**: Dependencies exported from utility files (like `test-utils.tsx`) that are intended for use but may not be directly imported yet
- **Indirect usage**: Dependencies used by build tools, scripts, or other dependencies that static analysis can't detect
- **Dynamic imports**: Dependencies loaded via dynamic imports or string-based requires
- **Configuration files**: Dependencies used in config files that aren't detected by static analysis
- **Type-only imports**: TypeScript type-only imports that are stripped at runtime

## Repository Configuration

`scripts/setup-github.sh` (checklist step 7) sets:

- **Ruleset `main`** on the default branch: blocks deletion and force pushes; requires a pull request with 1 approval of its last push (approvals are dismissed when new commits are pushed, so a Renovate rebase needs a fresh approval) and resolved conversations, merged by squash only; requires CodeQL code scanning results with no alerts at high or higher; and requires these status checks, which must be up to date with `main`:
  - `PR Results` (PR workflow)
  - `Analysis Results` (Analysis workflow)
  - `Validate Results` (PR Validate workflow)

  Each is the summary job of a workflow that runs on every pull request. The jobs they summarize (builds, deploys, tests, scans) are left out because they're skipped when their paths don't change, which would block merges. Repository admins may bypass the ruleset only by merging a pull request. Trivy results are still reported to the Security tab, but Trivy is deliberately not a merge gate because it fails often; it gates releases instead ([docs/devsecops.md](./docs/devsecops.md)). Other rules already in the ruleset (e.g. Copilot code review) are kept.

- **Pull requests**: squash merging only, defaulting to the pull request title; suggest updating branches; allow auto-merge; delete head branches after merge.
- **Private vulnerability reporting**, which [SECURITY.md](./SECURITY.md) points reporters to.

### Packages

Packages are available from your repository (link on right). New packages are private until a person makes them public, so do it after the first pull request's build. All nine (`portal-web`, `portal-api`, `console-web`, `console-api`, `gateway-api`, `core-api`, `shared-ui`, `database`, `edge`) should have visibility set to public for the workflows to run successfully.

E.g. `https://github.com/<owner>/<repo>/packages`

### Adding Team Members

Don't forget to add your team members!

1.  Select Settings (gear, top right) *> Collaborators and teams (under `Access`)
2.  Click `Add people` or `Add teams`
3.  Use the search box to find people or teams
4.  Choose a role (read, triage, write, maintain, admin)
5.  Click Add

## Security & OWASP ASVS Alignment

This repository is architected and hardened out-of-the-box to align with Levels 1 and 2 of the **OWASP Application Security Verification Standard (ASVS) v4.0.3**. A detailed security mapping matrix is documented in [SECURITY.md](./SECURITY.md#owasp-asvs-alignment), detailing our implementation of:

- **Active WAF Defense:** Inline Coraza WAF running inside the Caddy reverse proxy (the edge).
- **Tiered Isolation:** NetworkPolicies enforcing network boundaries between the edge, the web apps, the forwarders (portal-api, console-api, gateway-api), core-api and database tiers.
- **Platform/Container Hardening:** Read-only root filesystems, non-root execution, privilege escalation blocks, default seccomp profiles, and drop capabilities.
- **Secret Management:** Application secrets from Vault; database and cache credentials generated in-cluster and never stored in GitHub.
- **Build-Time & Dynamic Testing:** Automated static analysis (Trivy, CodeQL), dependency auditing (Renovate, Knip), and weekly dynamic vulnerability scans (**OWASP ZAP**).

## Container Hardening & Writable Paths

Out of the box, the Helm charts in this repository enforce strict container-level security contexts (defined once in `charts/common`):

- **Read-Only Root Filesystems:** Containers cannot write to the root filesystem at runtime (`readOnlyRootFilesystem: true`).
- **Non-Root Execution:** Containers are blocked from executing as the root user (`runAsNonRoot: true`).
- **Privilege Escalation Blocked:** Containers cannot gain more privileges than their parent process (`allowPrivilegeEscalation: false`).
- **Capabilities Dropped:** Every capability is dropped (`capabilities.drop: [ALL]`), and the images carry no file capabilities. `scripts/images-smoke.sh` checks this.

### Handling Dynamic Writes

If your application requires writing files at runtime (e.g., temporary caches, uploaded attachments, config logs):

1. **Do not disable the security context.**
2. Mount an `emptyDir` volume on the writable path in the chart's `templates/deployment.yaml` (portal-api and the edge already mount `/tmp` this way; portal-web and the edge mount Caddy's `/config` and `/data`). For a memory-backed (`tmpfs`) volume:
   ```yaml
             volumeMounts:
               - mountPath: /tmp
                 name: tmp
         volumes:
           - name: tmp
             emptyDir:
               medium: Memory
               sizeLimit: 256Mi
   ```
3. **Always specify a `sizeLimit`.** Running memory-backed volumes without a size limit allows a runaway container to exhaust the host node's RAM, triggering an out-of-memory (OOM) storm that will terminate other pods.

Run `pnpm test:charts` after changing a chart.

# Local Stack

`compose.yaml` runs the whole portal with its dev commands behind Caddy and the Coraza WAF at **https://sdg.localhost**:

| Service           | Runs                                                                                     | Reachable from the host             |
| ----------------- | ---------------------------------------------------------------------------------------- | ----------------------------------- |
| `caddy`           | `apps/portal-web/caddy/Caddyfile.dev` (TLS from Caddy's local CA, WAF, security headers) | `https://sdg.localhost` (port 443)  |
| `portal-web`      | `vite` with HMR                                                                          | only through Caddy                  |
| `portal-api`      | `nest start --watch`                                                                     | only through Caddy (`/api`)         |
| `core-api`        | `nest start --watch`                                                                     | only through the forwarders         |
| `console-web`     | `vite` with HMR                                                                          | `https://console.sdg.localhost`     |
| `console-api`     | `nest start --watch`                                                                     | only through Caddy (console `/api`) |
| `gateway-api`     | `nest start --watch` (no `.env` needed)                                                  | `https://gateway.sdg.localhost/api` |
| `migrate-console` | console-api's sessions migration; console-api starts only after it succeeds              | —                                   |
| `migrate`         | `drizzle-kit migrate` (core schema); core-api starts only after it succeeds              | —                                   |
| `migrate-portal`  | portal-api's sessions migration; portal-api starts only after it succeeds                | —                                   |
| `deps`            | `pnpm install` into Linux-only `node_modules` volumes                                    | —                                   |
| `postgis`         | database                                                                                 | `localhost:5432`                    |

## First run

1. Copy `apps/portal-api/.env.example` to `apps/portal-api/.env` and set `SESSION_SECRET` and the `KEYCLOAK_*` values. compose overrides the URLs (`APP_URL`, `DATABASE_URL`, `TRUST_PROXY`), so the file's `localhost` values can stay for host-run development.
2. On the Keycloak client, add `https://sdg.localhost/api/auth/callback` and `https://sdg.localhost/` as valid redirect URIs.
   Optional, for the console app at **https://console.sdg.localhost**: copy `apps/console-api/.env.example` to `apps/console-api/.env`, set `SESSION_SECRET` and the console client's `KEYCLOAK_*` values, and add `https://console.sdg.localhost/api/auth/callback` as a redirect URI and `https://console.sdg.localhost/` as a post-logout URI on that client. Without the file console-api doesn't start and only the console host answers 502; the portal works. Put core-api's `CONSOLE_CLIENT_ID` (`apps/core-api/.env`) on the same client. If you ran the stack before the console schema existed, recreate the Postgres volume once (see Troubleshooting).
3. Start the stack. The first run installs dependencies and takes a few minutes:
   ```sh
   podman compose up -d --build   # or: docker compose up -d --build
   ```
4. Trust Caddy's local root certificate once (it is kept in the `caddy-data` volume, so this survives restarts; rerun if that volume is deleted):
   ```sh
   pnpm stack:trust   # macOS System keychain or the Linux CA store; prompts for sudo, no-op if already trusted
   ```
   Firefox keeps its own store: import the certificate there, or set `security.enterprise_roots.enabled` to `true` in `about:config`.
5. Check the stack end to end with `scripts/compose-smoke.sh --no-up` (TLS, headers, WAF, API proxy, port isolation, migrations).

## Observability (optional)

`compose.observability.yaml` adds the LGTM stack (Prometheus, Loki, Tempo, Grafana, plus Grafana Alloy as the collector) and turns telemetry on for portal-api and the edge:

```sh
podman compose -f compose.yaml -f compose.observability.yaml up -d
```

Grafana is at **https://grafana.sdg.localhost** (anonymous admin, local only), with the `SDG` dashboards and Prometheus, Loki and Tempo linked by `trace_id`. Without the override nothing is wired: portal-api starts no OpenTelemetry SDK (`OTEL_EXPORTER_OTLP_ENDPOINT` unset), and the edge answers `/telemetry.json` with `{"enabled":false}` and `/collect` with 204, so portal-web never loads Faro. To add the stack to a running base stack, recreate `portal-api`, `portal-web` and `caddy` after starting it (podman-compose doesn't recreate them for an env change). Configs live in `charts/observability/files/`, shared with the Helm chart (doc 20, `.mdd/docs/20-observability-lgtm.md`).

## Troubleshooting

- **`rootlessport cannot expose privileged port 443`**: allow rootless Podman to bind 443 with `podman machine ssh "echo net.ipv4.ip_unprivileged_port_start=443 | sudo tee /etc/sysctl.d/99-unprivileged-ports.conf && sudo sysctl --system"`.
- **`sdg.localhost` or `console.sdg.localhost` does not resolve** (some Safari versions): add `127.0.0.1 sdg.localhost console.sdg.localhost` to `/etc/hosts`.
- **`permission denied` under `/data` or `/config` in the caddy logs**: the volumes were created when the edge image ran as root. Remove them with `podman compose down && podman volume rm portal_caddy-data portal_caddy-config`, start the stack, and rerun `pnpm stack:trust` (a new local CA is generated).
- **`schema "cron" does not exist`, `role "core" does not exist` or `permission denied` when migrating**: the `portal-pgdata` volume predates pg_cron or the per-service logins (`core`, `portal`, `console`, each owning its own schema), and the `postgis` image only runs its init scripts (`packages/database/dev-postgres/`) on a fresh volume. Recreate it with `podman compose down && podman volume rm portal_portal-pgdata && podman compose up -d --build`, which deletes local data. Keeping the old volume isn't worth it: the image moved from alpine to Debian, which changes collations.
- **After changing `Dockerfile.dev`, `apps/portal-web/caddy/Dockerfile` or `packages/database/dev-postgres/Dockerfile`**: podman-compose does not recreate containers for a rebuilt image, so run `podman compose down && podman compose up -d --build`. Caddyfile edits only need `podman compose restart caddy`.
- **Adding a workspace package**: add its `node_modules` volume to `x-workspace` and `volumes:` in `compose.yaml`.
- **WAF**: rules using `block` (1001, 1002, 1005, 1007, 1008) follow Coraza's default action (`pass`) and only log a `Coraza: Warning`. Rules using `deny` (1003, 1004) return 403.

# Production Images

Multi-stage Dockerfiles for OpenShift. The app images build from the repository root:

| Image         | Build                                             | Runs                                                                                                                                |
| ------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `portal-web`  | `podman build -f apps/portal-web/Dockerfile .`    | Caddy serving the built SPA on `:8080` (cluster-internal)                                                                           |
| `portal-api`  | `podman build -f apps/portal-api/Dockerfile .`    | `node dist/main.js` on `:3000`; `node dist/migrate.js` (sessions) as initContainer                                                  |
| `console-web` | `podman build -f apps/console-web/Dockerfile .`   | Caddy serving the built console SPA on `:8080` (cluster-internal)                                                                   |
| `console-api` | `podman build -f apps/console-api/Dockerfile .`   | `node dist/main.js` on `:3000`; `node dist/migrate.js` (sessions) as initContainer                                                  |
| `gateway-api` | `podman build -f apps/gateway-api/Dockerfile .`   | `node dist/main.js` on `:3000`: GET `/api/v1/gateway/*` forwarded to core-api; no database or secrets                               |
| `core-api`    | `podman build -f apps/core-api/Dockerfile .`      | `node dist/main.js` on `:3000` (internal; the forwarders call it)                                                                   |
| `shared-ui`   | `podman build -f packages/shared-ui/Dockerfile .` | Caddy serving the shared-ui loader, manifest and bundles on `:8080` (cluster-internal; the edge's `/shared-ui/*` → `SHARED_UI_URL`) |
| `database`    | `podman build -f packages/database/Dockerfile .`  | `node dist/migrate.js` as core-api's initContainer (needs `DATABASE_URL`, core login)                                               |
| edge          | `podman build apps/portal-web/caddy`              | Caddy + Coraza WAF on `:3000`: `/api*` → `PORTAL_API_URL`, `/*` → `PORTAL_WEB_URL`; console and gateway hosts likewise              |

All run on Alpine without a package manager, as an arbitrary UID in group 0 with every capability dropped. `scripts/images-smoke.sh` builds them and checks them that way against the compose `postgis` (migrations, health, SPA routing and caching, edge headers, WAF).

# Workflows

These workflows and actions enforce a pull request based flow.

```mermaid
flowchart TD
    A1(PR_Env_1) -->|tests| B
    A2(PR_Env_2) -->|tests| B
    A3(PR_Env_3) -->|tests| B
    Ad@{ shape: text, label: "..." }
    An(PR Env n) -->|tests| B
    B(TEST_Env) -->|tests| C(PROD_Env)

    %% Define styles with good contrast for light/dark modes
    %% PR Environments (using distinct, reasonably bright colors)
    style A1 fill:#ffeadb,stroke:#ff8c42,stroke-width:2px,color:#5c3d1e  %% Light Orange/Orange
    style A2 fill:#dbeaff,stroke:#4285f4,stroke-width:2px,color:#1a3f7a  %% Light Blue/Blue
    style A3 fill:#dfffea,stroke:#34a853,stroke-width:2px,color:#154b24  %% Light Green/Green
    style An fill:#fce8ff,stroke:#a142f4,stroke-width:2px,color:#4d1e7a  %% Light Purple/Purple
    %% TEST Environment
    style B fill:#e6f4ea,stroke:#34a853,stroke-width:3px,color:#154b24  %% Lighter Green/Green
    %% PROD Environment
    style C fill:#fff4d8,stroke:#fbbc05,stroke-width:3px,color:#7a5f01  %% Light Gold/Gold

    %% Link style
    linkStyle default stroke:#757575,stroke-width:1px
```

Here's a more detailed view showing a single pull request.

```mermaid
flowchart TD
    A(Developer)
    B(Pull Request)
    Ba(Build Images,<br/>Deploy Images,<br/>E2E Tests)
    Bb(Unit Tests,<br/>Security Analysis,<br/>Vulnerability Analysis)
    Bc(Validate PR Title,<br/>Provide User Feedback)
    Bd(Code Review)
    C{Verify Results}
    D(Merge)
    E(Deploy Images to TEST)
    F{Smoke Tests,<br/>E2E Tests}
    G(Deploy Images to PROD)
    H(Tag Images as PROD)

    A --> B
    B --> Ba --> C
    B --> Bb --> C
    B --> Bc --> C
    B --> Bd --> C
    C -- fail --> A
    C -- pass --> D --> E --> F
    F -- fail --> A
    F -- pass --> G --> H

    %% Define styles with good contrast for light/dark modes
    %% Developer & PR Actions (Blue)
    style A fill:#dbeaff,stroke:#4285f4,stroke-width:2px,color:#1a3f7a
    style B fill:#dbeaff,stroke:#4285f4,stroke-width:2px,color:#1a3f7a
    %% PR Checks & Validation (Light Green)
    style Ba fill:#e6f4ea,stroke:#34a853,stroke-width:2px,color:#154b24
    style Bb fill:#e6f4ea,stroke:#34a853,stroke-width:2px,color:#154b24
    style Bc fill:#e6f4ea,stroke:#34a853,stroke-width:2px,color:#154b24
    %% Code Review (Light Gold - requires attention)
    style Bd fill:#fff4d8,stroke:#fbbc05,stroke-width:2px,color:#7a5f01
    %% Decision Points (Purple)
    style C fill:#fce8ff,stroke:#a142f4,stroke-width:2px,color:#4d1e7a
    style F fill:#fce8ff,stroke:#a142f4,stroke-width:2px,color:#4d1e7a
    %% Merge & TEST Deployment (Green)
    style D fill:#dfffea,stroke:#34a853,stroke-width:2px,color:#154b24
    style E fill:#e6f4ea,stroke:#34a853,stroke-width:3px,color:#154b24
    %% PROD Deployment & Tagging (Gold)
    style G fill:#fff4d8,stroke:#fbbc05,stroke-width:3px,color:#7a5f01
    style H fill:#fff4d8,stroke:#fbbc05,stroke-width:3px,color:#7a5f01

    %% Link style
    linkStyle default stroke:#757575,stroke-width:1px
```

## Pull Request

Runs on pull request submission.

- Provides safe, sandboxed deployment environments
- Build action pushes to GitHub Container Registry (ghcr.io)
- Build triggers select new builds vs reusing builds
- Deploy only when changes are made
- Builds `portal-web`, `portal-api`, `console-web`, `console-api`, `gateway-api`, `core-api`, `shared-ui`, `database` and `edge`; deploys the `charts/sdg` Helm release `<repo>-<pr>` to `<plate>-dev`
- Smoke checks through the edge and Playwright E2E (chromium) when changes are made
- Posts sticky comment with deployment links when deployments occur
- Other checks and updates as required

![](.github/graphics/pr-open.png)

> Screenshot out of date: shows the original quickstart jobs; see [`pr-open.yml`](.github/workflows/pr-open.yml).

## Validation

Runs on pull request submission.

- Enforces conventional commits in PR title
- Labels the PR with its title's type (`feat`, `fix`, `docs`, ..., plus `breaking` for `!` and `dependencies` for scope `deps`) with [`scripts/label-pr-types.sh`](./scripts/label-pr-types.sh), run from `main`'s copy. The labels group a release's generated notes (`.github/release.yml`: breaking changes, features, fixes, performance, documentation, dependencies, other). After changing a PR's title, the next validation run fixes its labels.

![](.github/graphics/pr-validate.png)

## Analysis

Runs on pull request submission or merge to the default branch.

- Lint, format, typecheck and unit tests with coverage (pnpm/turbo), optional SonarCloud
- Helm chart lint, unit tests and kubeconform (`pnpm test:charts`); workflow lint (`actionlint`)
- k6 load script checks (`tests/load/load.test.sh`, no traffic)
- CodeQL/GitHub security reporting (now handled as GitHub default!)
- Trivy secret, vulnerability and misconfiguration scanning of the repository (reported, not a gate; images are scanned at release, see [docs/devsecops.md](./docs/devsecops.md))

![](.github/graphics/analysis.png)

> Screenshot out of date: shows the original quickstart jobs; see [`analysis.yml`](.github/workflows/analysis.yml).

## Pull Request Closed

Runs on pull request close or merge.

- Uninstalls the PR's Helm release (`helm uninstall <repo>-<pr>`)
- Merge retags successful build images as `latest`

![](.github/graphics/pr-close.png)

> Screenshot out of date: shows the original quickstart jobs; see [`pr-close.yml`](.github/workflows/pr-close.yml).

## Merge

Runs on merge to main branch.

- Zero-downtime* TEST deployment
- With the [GoldDR warm standby](#golddr-warm-standby-optional) set up, the active site first (from TEST's signed marker), then the standby site at the same image digests; a failed standby leg notifies and doesn't fail the merge
- Smoke checks and Playwright E2E on TEST

PROD deploys only from a published release ([`release.yml`](.github/workflows/release.yml), [releases runbook](docs/runbooks/releases.md)): Trivy scans every image, then a reviewer approves the zero-downtime* PROD deployment, Sysdig email alerts are synced (no-op if `SYSDIG_API_TOKEN` is unset) and the images are labelled `prod`.

\* excludes database changes

![](.github/graphics/merge.png)

> Screenshot out of date: shows the original quickstart jobs; see [`merge.yml`](.github/workflows/merge.yml).

## Scheduled

Runs on scheduled job (cronjob) or workflow dispatch.

- PR environment purge (Helm releases not updated for 3 days)
- ZAP scans of the TEST portal, console and gateway hosts, one at a time, each reporting to its own `ZAP Security Report` issue; by-design informational alerts are ignored in `.zap/rules.tsv`, each with its reason
- k6 load tests on TEST after ZAP (see [Load tests](#load-tests)); a breached threshold fails the job
- Stale branch/PR cleanup

![](.github/graphics/scheduled.png)

> Screenshot out of date: shows the original quickstart jobs; see [`scheduled.yml`](.github/workflows/scheduled.yml).

## Shared UI Re-sign

Runs daily (10:41 UTC) or by hand: `gh workflow run shared-ui-resign.yml`.

- Re-signs TEST's and PROD's shared-ui manifests from CI's own record of the current release, with a new 90-day expiry and the current floor, and waits until the edge serves the new signature
- Skips with a notice while a Merge, Release or Route TLS run is active or queued; the next run covers it
- PROD runs in the `prod-resign` environment (no reviewers, `main` only); notifies CODEOWNERS on failure

See the [shared-ui signing runbook](./docs/runbooks/shared-ui-signing.md).

## GoldDR workflows

Only once a target's GoldDR standby is set up ([backup runbook](./docs/runbooks/database-backup-restore.md#golddr-warm-standby)).

- **DR Checks** (`dr-checks.yml`): an outage probe of Gold every 10 minutes (no token), the standby's lag every 15
  minutes (`<target>-dr-monitor`), and, while GoldDR is active, an hourly ready-to-fail-back check. Each keeps a rolling
  history as an artifact, alerts CODEOWNERS once a streak, and stays quiet while a merge, release, promote or failback
  runs. `gh workflow run dr-checks.yml -f check=lag` runs one by hand.
- **DR Promote** (`dr-promote.yml`, `scripts/dr-promote.sh`): `init` writes a target's first marker; `start` promotes
  GoldDR after a read-only preflight and one approval of `<target>-failover`; `resume`, `abort` (before the database
  patch) and `attach-repo2`. Procedure D in the runbook.
- **DR Failback** (`dr-failback.yml`, `scripts/dr-failback.sh`): `start` archives Gold's tail and reports the gap, then
  a second approval rebuilds Gold as GoldDR's standby, switches over and rebuilds GoldDR; `resume` and `abort` (before
  Gold's promotion). Procedure E.

Promote and failback share the `dr-<target>` concurrency group and record every step in the signed marker, so a release
or merge waits while one runs. Their logic is tested without a cluster in `scripts/dr-promote.test.sh` and
`scripts/dr-failback.test.sh` (Analysis).

## Load tests

[k6](https://grafana.com/docs/k6/latest/) scripts in [`tests/load/`](./tests/load/) load the deployed stack through the edge: `portal-web.ts` (the index and the JS/CSS it links) and `portal-api.ts` (`/api/auth/me` signed out, so no session or Postgres lookup). Both share profiles and thresholds from `tests/load/lib/config.ts`: failed requests under 1%, p95 under 500 ms, checks over 99%. The Scheduled workflow runs them weekly against TEST with the `ramp` profile (50 VUs over 5 minutes) and uploads an HTML report per script.

```bash
brew install k6                                                     # once
BASE_URL=https://sdg-test.apps.gold.devops.gov.bc.ca pnpm test:load  # both scripts, ramp profile
BASE_URL=https://sdg.localhost LOAD_PROFILE=smoke pnpm test:load portal-api
tests/load/load.test.sh                                             # checks the scripts' options, no traffic
```

Never point `pnpm test:load` at PROD. The compose stack serves portal-web from the Vite dev server, which has no built `/assets/`, so run `portal-web` against a deployment or `vite preview --host 127.0.0.1` of a build.

# Maintenance Mode Automation

This repository supports operating downstream projects in a low-maintenance, sustainment-only mode. When configured, dependency updates can be completely automated with zero manual intervention required for minor and patch updates, and optional hands-off major version bumps.

## How It Works

1. **Automated Dependency Updates**: The repository includes a `renovate.json` file configured to extend [`bcgov/renovate-config`](https://github.com/bcgov/renovate-config). This allows Mend Renovate to scan for updates, group related package updates together, and prepare automated Pull Requests.
2. **Branch Protection & Gated Merging**: The `main` ruleset ensures that no PR is merged without verifying that the application remains functional.
3. **CI/CD Validation**: The `PR` workflow builds, deploys, and runs tests against sandboxed preview environments; `PR Validate` enforces PR title/description conventions.
4. **(Optional) Automerging**: If Renovate automerge is enabled and all required checks pass, Renovate can merge updates back to the `main` branch, triggering an automated rolling deployment.

## Maintenance Mode Readiness Checklist

Before transitioning an application utilizing this template to full maintenance mode, downstream teams should verify and meet the following criteria:

- [ ] **Robust Automated Test Coverage**: A high test coverage threshold (e.g., 70% or higher for both statements and branches) should be enforced. Unit, integration, and end-to-end tests must be capable of catching regressions automatically.
- [ ] **PR Preview Environments**: Ensure sandboxed preview environments deploy reliably to OpenShift for all pull requests.
- [ ] **Automated Smoke Tests / Probes**: The application must implement runtime health checks that verify connectivity to database instances and external downstream services (e.g., S3, Keycloak, or mail services).
- [ ] **Automerge Policies**: Verify that the Mend Renovate GitHub app is integrated and allowed to manage automerges for passing builds.

## Runtime Health Checks & Smoke Testing

To safely automate dependency updates, runtime health checks are mandatory to catch runtime connectivity failures before an update is merged.

### QuickStart Health Check Implementation

This repository provides out-of-the-box support for self-healing and verification through container probes:

- **portal-api and core-api (NestJS)**: Implement `/healthz/live` (process up; startup and liveness probes) and `/healthz/ready` (readiness probe) using NestJS Terminus. Readiness checks only the service's own database (portal-api: its sessions, as the `portal` login) and returns `503 Service Unavailable` when it is down. Keycloak and core-api outages surface per request as `503` and at sign-in as `authError=unavailable` instead, so they never pull pods from their Service. Both sit outside `/api`, so the edge doesn't expose them. gateway-api has no database, so its readiness equals liveness: a core-api outage is a `503` per request.
- **portal-web (Caddy)**: readiness/liveness probes check `/` to confirm the web server is responsive and serving assets.
- **edge (Caddy + Coraza)**: readiness/liveness probes are TCP checks, so the edge's health doesn't depend on its upstreams.
- **Smoke checks**: after every deploy, `reusable-tests.yml` requests `/` (portal-web, expects 200) and `/api/auth/me` (portal-api through the edge, signed out, so no session lookup; expects 401) before running Playwright E2E.

_Tip: Keep readiness to each service's own database. A shared dependency in a readiness check takes every pod out of its Service at once when that dependency fails, turning each `/api` call into an edge 502 instead of a 503 the web app can handle._

## Automerge Expectations

### When Automerge Occurs

- Renovate creates PRs for dependency updates (npm packages, GitHub Actions, Docker base images).
- All status checks pass successfully:
  - Linting and unit tests complete.
  - Preview environment successfully deploys to OpenShift.
  - Automated smoke tests verify the preview environment is fully functional.
- No merge conflicts are detected.

### When Manual Intervention is Needed

- A dependency upgrade causes compile, build, lint, or test failures.
- A smoke test or deep health check fails post-deployment.
- A security vulnerability scanner (e.g., Trivy or CodeQL) flags a new vulnerability.
