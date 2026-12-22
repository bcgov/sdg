# ADR 0002: OpenFGA as the authority for SDG's roles

- **Status:** Proposed
- **Date:** 2026-12-21
- **Deciders:** SDG portal team
- **Product team:** SDG portal
- **Related:** SDG-808, `apps/core-api/authz/`,
  `charts/openfga`, [cutover runbook](../runbooks/openfga-cutover.md), [access-control](../access-control.md#roles-in-openfga)

## Context

Console admin is a Keycloak client role (`admin` on the console client), granted in BC Gov SSO's request app. SDG
can't show who granted it, when or why; a revoke waits for the access token to expire; and anyone with a team role on
the SSO integration can grant it. Residents have no role at all: any portal token is admitted.

Roles scoped to objects are coming next (staff over workspaces), so a flat list of roles per person would need to be
replaced. Constraints:

- core-api is the only service that applies rules, and it trusts no forwarder.
- Every service has its own Postgres login, and the cluster's encrypted backups cover only what lives in it.
- The deploy account can't create RBAC objects, and every pod needs a NetworkPolicy in both directions.
- Namespace quotas are small (TEST and PROD fill their 1Gi PVC quota).

## Decision

We will hold SDG's roles in OpenFGA, which only core-api calls, with its data in its own `openfga` database and login in
the existing Postgres cluster. This release has two roles, console admin (`console:sdg#admin`) and portal user
(`portal:sdg#user`). Every grant and revoke writes a history row in the `core` schema before OpenFGA changes, and the
Keycloak `admin` role is no longer read, with no import of its holders.

## Options considered

### Option 1: OpenFGA, run from our own chart (chosen)

- Pros: relationship-based, so object-scoped roles (staff on workspaces) and a later suspension are model changes,
  not code changes; the model is versioned and tested in the repository (`apps/core-api/authz/`); checks are live, so
  a revoke applies on the next request; our chart (`charts/openfga`) has no RBAC, a NetworkPolicy, playground and check
  caches off, and migrations as an initContainer.
- Cons: a new service on every request path, so an outage refuses portal and console requests (503); a new secret
  (the preshared key in Vault `<role>/openfga`); OpenFGA and the history can drift if someone changes OpenFGA outside
  core-api, which needs a reconciliation report.

### Option 2: A roles table in the `core` schema

- Pros: no new service; one transaction covers the change and its history.
- Cons: object-scoped roles and derived permissions would be built by hand, then reworked for workspaces.

### Option 3: Keep Keycloak client roles

- Pros: nothing to build.
- Cons: no history or reason, revocation waits for token expiry, granting sits with the SSO integration's team, and
  Keycloak roles can't be scoped to SDG's objects.

### Option 4: The upstream OpenFGA Helm chart as a subchart

- Pros: maintained upstream.
- Cons: renders a Role and RoleBinding the deploy account can't create, has no NetworkPolicy, and runs migrations as a
  Job, which the repository has no pattern for.

## Consequences

- **Positive:** who granted or revoked each role, when and why, is in `core.role_assignment_events` and on the
  console's Role History page; a revoke applies on the next request; console admins manage admins in the console, and
  the console always keeps one (no self-revoke, no revoking the last admin); every resident holds portal user, which
  later portal roles and a suspension can build on.
- **Negative:** OpenFGA unavailable means 503 on the portal and the console (fail closed); a deploy that changes the
  model needs OpenFGA up; the cutover refuses every console admin until each is granted again, and the first admin per
  environment is granted with a command in a core-api pod; people with namespace access, the OpenFGA key or the
  Postgres superuser can change roles outside the console, which the access review checks with `authz-reconcile`.
- **Follow-up work:** the cutover in each environment ([runbook](../runbooks/openfga-cutover.md)), then removing the
  `admin` role from the console client; the staff role over workspaces.

## Notes

- **History first.** core-api's `RoleAssignmentsService` takes an advisory lock, records the row as `pending`, writes
  to OpenFGA, then marks the row `applied` or `failed`. An unknown outcome is `applied` when a re-read shows the
  change; otherwise the row stays `pending`, and once it is 30 seconds old the next change under the same lock, or
  `authz-reconcile`, settles it from an OpenFGA read. A grant or
  revoke that changes nothing writes no row. This was chosen over changing OpenFGA first and undoing it, and over a
  worker that applies history, so a crash can't leave an unrecorded change.
- **Guards check derived relations** (`can_access`) on `user:<principalId>`, never an email or IDIR name.
- **Store setup** runs in core-api's `authz-setup` initContainer, which keeps the store and model ids in
  `core.openfga_store` and contacts OpenFGA only when the bundled model changes, so an ordinary restart doesn't depend
  on OpenFGA.
- Revisit if OpenFGA's availability becomes a problem for the portal, or if a cache becomes necessary for load; both
  were rejected for this release in favour of refusing when unsure.
