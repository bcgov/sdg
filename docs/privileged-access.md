# Privileged access inventory

Every privileged (admin, root or elevated) role and account across SDG's systems: what it permits, why it exists, how it
is granted and authenticated, and who answers for it (SDG-764). The application's own roles and route permissions are
in [`access-control.md`](./access-control.md); keys and secrets in [`data-at-rest.md`](./data-at-rest.md#keys-and-certificates);
every system SDG depends on in [`asset-register.md`](./asset-register.md).

**This document lists roles and accounts, never the people who hold them.** Each row names the system that grants the
role, which is the source of truth for its holders. The holder list itself (each person or account with its owner, date
granted and date last reviewed) is recorded in Jira at every [access review](./runbooks/access-review.md), first in
SDG-764.

Owners are teams or roles. "SDG team" is the product team listed for the license plate in the Product Registry.

## SDG Portal

The portal has **no privileged role**. Residents sign in with BC Services Card and can read only their own record
([access-control](./access-control.md#route-authorization-matrix-prac-4)). Operating the portal is OpenShift and CI/CD
access, below.

## SDG Console

| Role or account                     | Permits                                                                                                                                           | Justification                                                                     | Granted and authenticated                                                                                                                                           | Owner                                      | Holders listed in                                                  |
| :---------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------- | :----------------------------------------------------------------- |
| Console admin (`admin` client role) | Every console function: feature flags and per-person overrides, people search (residents' names and emails), the partner service-account registry | Running the service: flags, support look-ups, onboarding and cutting off partners | Assigned to an IDIR user on the console client (`KEYCLOAK_CONSOLE_CLIENT_ID`) in BC Gov SSO's role management. IDIR sign-in, and only from `CONSOLE_ALLOWED_RANGES` | SDG team                                   | BC Gov SSO, the console client's role assignments, per environment |
| Partner service accounts            | Read-only `GET` calls through the gateway                                                                                                         | Partner systems reading SDG data                                                  | A partner's own Keycloak client (client credentials), usable only once a console admin registers and enables it                                                     | Each partner, with the SDG team as sponsor | The console's service-account registry (with its history)          |

Console staff without the `admin` role can't sign in to the console at all.

## Keycloak (BC Gov SSO)

| Role or account                                        | Permits                                                                                                                                      | Justification                                        | Granted and authenticated                                                                           | Owner                                              | Holders listed in                                         |
| :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :------------------------------------------------- | :-------------------------------------------------------- |
| SSO integration team admin                             | Manage SDG's SSO integrations: client settings, redirect URIs, client secrets, client roles and **who holds them** (including console admin) | Managing sign-in for the portal, console and Grafana | Added to the integration's team by an existing team admin in BC Gov SSO's request app; IDIR sign-in | SDG team (the service is run by Platform Services) | BC Gov SSO request app, the integration's team members    |
| SSO integration team member                            | View the integrations and their settings                                                                                                     | Day-to-day development                               | As above                                                                                            | SDG team                                           | As above                                                  |
| Grafana `admin` and `editor` client roles              | Grafana administration (users, data sources) or dashboard editing; observability runs in `<plate>-tools` only, not in PROD                   | Operating and debugging TEST                         | Client roles on `GRAFANA_OIDC_CLIENT_ID`; IDIR sign-in. A user with none of the roles is refused    | SDG team                                           | BC Gov SSO, the Grafana client's role assignments         |
| Confidential client secrets (portal, console, Grafana) | Act as that SSO client                                                                                                                       | The BFFs' and Grafana's sign-in                      | Issued by BC Gov SSO; stored only in Vault                                                          | SDG team                                           | Whoever can read Vault (OpenShift, below)                 |
| E2E test login (`PLAYWRIGHT_CLIENT_USERNAME`)          | Signs in as a test identity (no resident data)                                                                                               | End-to-end tests in CI                               | A test account; its password is a GitHub repository secret                                          | SDG team                                           | GitHub secrets (CI/CD, below); record its roles at review |

## CI/CD (GitHub, `bcgov/sdg`)

| Role or account                            | Permits                                                                                                                                                                            | Justification                               | Granted and authenticated                                                                                       | Owner                      | Holders listed in                                                  |
| :----------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------------------------------- | :------------------------- | :----------------------------------------------------------------- |
| Repository admin and maintain              | Repository settings, branch rules, environments, **secrets and variables** (which reach every namespace through deploy tokens)                                                     | Administering the pipeline                  | Granted in GitHub by an SDG team repository admin; GitHub sign-in under the organization's rules                | SDG team                   | GitHub, the repository's collaborators and teams                   |
| Repository write                           | Push branches and open PRs; PR environments deploy to `<plate>-dev` automatically                                                                                                  | Development                                 | As above                                                                                                        | SDG team                   | As above                                                           |
| `prod` environment reviewers               | Approve a PROD deploy                                                                                                                                                              | Separation of duties for PROD changes       | Set by a person with `scripts/setup-environments.sh --reviewers` (never committed)                              | SDG team                   | GitHub, the `prod` environment's required reviewers                |
| Deploy tokens (`OC_TOKEN` per environment) | `edit` in that namespace (the `github-actions` service account)                                                                                                                    | Automated deploys                           | Service-account token copied to GitHub environment secrets                                                      | SDG team                   | `scripts/setup-openshift.sh`; GitHub environments                  |
| `OC_TOKEN_SHARED_UI` (`prod-resign`)       | `get` and `patch` on one ConfigMap in `<plate>-prod` (`shared-ui-resign`)                                                                                                          | The daily manifest re-sign                  | As above                                                                                                        | SDG team                   | As above                                                           |
| shared-ui manifest signing keys            | Sign the header and footer every embedding site loads                                                                                                                              | Supply-chain integrity of shared-ui         | GitHub environment secrets; the backup key is held offline ([signing runbook](./runbooks/shared-ui-signing.md)) | SDG team                   | GitHub environments; the offline custodian, recorded at review     |
| `SONAR_TOKEN`                              | Run analysis on the SonarCloud project                                                                                                                                             | Quality gate                                | SonarCloud token, GitHub repository secret                                                                      | SDG team                   | SonarCloud project permissions                                     |
| `SYSDIG_API_TOKEN` (`prod`)                | The Sysdig team manager's API access: alert configuration for PROD                                                                                                                 | PROD alert notifications from `release.yml` | A team manager's personal token ([secrets runbook](./runbooks/secrets-rotation.md#sysdig_api_token))            | SDG team                   | The `SysdigTeam` resource in `<plate>-tools` (`ROLE_TEAM_MANAGER`) |
| Mend Renovate, Dependabot                  | Open dependency-update PRs, and merge them to `main` where automerge allows, which deploys to TEST (`merge.yml`); can't publish a release, so can't deploy to PROD (`release.yml`) | Keeping dependencies current                | GitHub Apps installed on the organization                                                                       | BC Gov organization owners | GitHub, the organization's installed apps                          |

## OpenShift (Gold, `<plate>-dev`, `-test`, `-prod`, `-tools`) and Vault

| Role or account                                           | Permits                                                                                     | Justification                                 | Granted and authenticated                                                                                                                                                                                                          | Owner                             | Holders listed in                                                                       |
| :-------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :-------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------- | :-------------------------------------------------------------------------------------- |
| Product Registry admins                                   | Namespace `admin` in all four namespaces and read-write access to the plate's Vault secrets | Operating SDG                                 | Named on the license plate in the Product Registry; Platform Services applies it. BC Gov SSO sign-in to OpenShift and Vault                                                                                                        | SDG team (product owner approves) | The Product Registry; `oc get rolebindings -n <plate>-<env>`                            |
| Namespace `admin` or `edit` (other rolebindings)          | Read every Secret, `oc exec` into pods, change workloads                                    | Operating SDG                                 | Granted by a namespace admin with `oc`; same sign-in                                                                                                                                                                               | SDG team                          | `oc get rolebindings -n <plate>-<env>`                                                  |
| `github-actions` service account                          | `edit` in its namespace                                                                     | Deploys (CI/CD, above)                        | `scripts/setup-openshift.sh`                                                                                                                                                                                                       | SDG team                          | The script; `oc get rolebindings`                                                       |
| `shared-ui-resign` service account                        | `get`, `patch` on one ConfigMap in `<plate>-prod`                                           | Manifest re-sign                              | As above                                                                                                                                                                                                                           | SDG team                          | As above                                                                                |
| Alloy pod discovery (`observability-alloy`)               | `get`, `list`, `watch` on pods in each app namespace                                        | Metrics scraping (only with observability on) | `scripts/setup-openshift.sh --observability`                                                                                                                                                                                       | SDG team                          | As above                                                                                |
| `<plate>-vault` service account                           | Vault Agent's read of the plate's secrets at pod start                                      | Secrets delivery                              | Platform Services                                                                                                                                                                                                                  | Platform Services                 | Platform Services                                                                       |
| Crunchy PGO's service accounts                            | Manage the PostgresCluster and its backups                                                  | The database operator                         | Created by PGO                                                                                                                                                                                                                     | Platform Services (PGO)           | `oc get sa -n <plate>-<env>`                                                            |
| Postgres superuser                                        | Everything in the database: every schema, role and setting                                  | Break-glass repair and restores               | No password: `oc exec` into the primary's `database` container and run `psql`, which PGO's local socket admits as superuser. Needs namespace `admin` or `edit`, so the `github-actions` deploy account (`OC_TOKEN`) reaches it too | SDG team                          | Namespace `admin` and `edit`; repository admins and maintainers, who control `OC_TOKEN` |
| Per-service database logins (`core`, `portal`, `console`) | Only their own schema                                                                       | Each service's data                           | Passwords generated by PGO into namespace Secrets                                                                                                                                                                                  | SDG team                          | Not people: the Secrets `<release>-postgres-pguser-<login>`                             |

## Break-glass accounts

Accounts for when normal access fails. Each is used only during an incident ([incident response](./runbooks/incident-response.md)),
and every use is recorded in the incident's Jira ticket and followed by rotating any credential that was used.

| Account                                | Where it lives                                 | Reached by                                                                                        |
| :------------------------------------- | :--------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| Postgres superuser                     | Inside the database pods; no password          | Namespace `admin` or `edit` (`oc exec`), and repository admins and maintainers through `OC_TOKEN` |
| Grafana local admin (`ADMIN_PASSWORD`) | Vault (`<role>/grafana`), `<plate>-tools` only | Whoever can read Vault, when SSO sign-in to Grafana fails                                         |
| shared-ui backup signing key           | Offline custody                                | Its custodian ([signing runbook](./runbooks/shared-ui-signing.md))                                |
| Vault and the namespace Secrets        | Platform                                       | Product Registry admins                                                                           |

The Postgres superuser has no password, on purpose. `oc exec` records who opened the session under their own sign-in,
leaves no shared secret to rotate or leak, and the NetworkPolicy would keep a password usable only from inside the
namespace anyway. Don't add `postgres` to the chart's `users` for emergencies. Add it only if a tool must sign in over
the network as superuser: PGO then generates its Secret, a copy goes in Vault under the plate's path, it is rotated
after every use, and it gets a row here and in the access review.

## Requesting, approving and revoking access

1. **Request:** a Jira ticket in the SDG project naming the role, the system, the environment and the reason. Service
   and partner accounts name the owning team.
2. **Approve:** the product owner approves in the ticket. Nobody approves their own request: when the product owner
   asks, another SDG team member who is a Product Registry admin approves.
3. **Grant:** an SDG team member who holds the granting role (above) grants it in that system, and records the date in
   the ticket.

Only SDG team members approve or grant. Admins from outside the team, such as bcgov organization owners, other teams'
repository admins and Platform Services, may hold access to SDG's systems, and the access review lists them, but they
take no part in approving or granting SDG's access. 4. **Revoke:** in the same system, on the day someone leaves the team or no longer needs it, or when a review finds it
unowned or unjustified. Then rotate every secret the person could read
([secrets runbook](./runbooks/secrets-rotation.md), [backup runbook](./runbooks/database-backup-restore.md#rotation)).
Record it in the ticket.

## Review

Quarterly, and when someone leaves the team: the [access review runbook](./runbooks/access-review.md). It exports each
system's holders into a Jira ticket, checks every entry has an owner and a justification, and opens a follow-up ticket
for anything that doesn't.

## Review owner and sign-off

Both are named in SDG-764, not here:

- **Review owner:** runs the quarterly [access review](./runbooks/access-review.md) and owns its follow-up tickets.
- **Sign-off:** signs off this inventory and each review's ticket.
