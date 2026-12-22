# ADR 0002: OpenFGA as the authority for SDG's roles

- **Status:** Proposed; amended by SDG-809 ([below](#amendment-sdg-809-sdgs-tables-are-the-source-of-truth)): SDG's
  tables now hold the roles and OpenFGA answers the checks
- **Date:** 2026-12-21 (amended 2026-12-22)
- **Deciders:** SDG portal team
- **Product team:** SDG portal
- **Related:** SDG-808, SDG-809, `apps/core-api/authz/`,
  `charts/openfga`, [cutover runbook](../runbooks/openfga-cutover.md), [access-control](../access-control.md#roles-in-sdg-and-openfga)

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

## Amendment (SDG-809): SDG's tables are the source of truth

- **Date:** 2026-12-22
- **Related:** SDG-809, [console workspaces plan](../plans/2026-12-22-1327-feat-console-workspaces-plan.md),
  [table cutover](../runbooks/openfga-cutover.md#table-cutover-sdg-809)

**Context.** Workspaces bring membership the console must list, page, search and join with other data, and roles per
workspace (admin, editor, viewer) with rules counted per workspace (its last admin). Reading tuples back from OpenFGA
for that, or deriving current roles from the history, would rebuild a table by hand.

**Decision.** SDG's tables in the `core` schema hold every role: `core.principal_roles` (console admin, console staff,
portal user) and `core.workspace_members` (one admin, editor or viewer role per person per workspace). OpenFGA is kept in
line with them and still answers every access check; this reverses "OpenFGA as the authority" above. Every role moved
in the same release, so there is one pattern. The model adds `console:sdg#staff` and a `workspace` type, whose
`platform` and `archived` tuples follow the workspace's status, so console admins are implicit admin of every workspace
and an archived workspace refuses its members.

**How.** `RoleAssignmentsService` decides each change from the tables under its advisory lock (one per workspace for
workspace roles), saves the row and its history row together, then pushes the person's current saved roles on that
object to OpenFGA. A failed push leaves the change saved: its history row is `failed`, meaning "saved in SDG, not yet in
OpenFGA" (the console shows it as unconfirmed), and the row stays pending until the sync job pushes it (removals first):
a core-api CronJob running `authz-reconcile --repair --pending-only` every 5 minutes. A second CronJob runs the full
`authz-reconcile --repair` hourly, which also reads every tuple from OpenFGA and fixes any drift. A push whose outcome is
unknown stays `pending` and is settled from OpenFGA after 30 seconds. Rows that were `failed` before this change, when
that meant nothing changed, become `abandoned` (migration 0005): kept as history, never shown or pushed. A removal stays a revoked row, and the person keeps
their old access, until OpenFGA confirms it. Each environment's existing console admin and portal user holders are copied
into the table once with `authz-copy`; until a role's copy is recorded, OpenFGA still decides that role and the sync job
removes none of its tuples, and after it a run with more than 10 drift removals makes none unless an operator forces it.

**Consequences.**

- **Positive:** membership is ordinary data (lists, counts, joins, one transaction with its history); a change is saved
  even when OpenFGA is down, and the console shows it as pending; guards and their fail-closed behavior are unchanged.
- **Negative:** two stores to keep in line, so the sync job is a new moving part, whose failed Jobs and summary log line
  are its only signals for now; a pending removal can last up to one sync interval while OpenFGA is up; the `core`
  database login can now change roles directly (for console admin, the sync job refuses to push a row with no grant in
  the history).
- **Unchanged:** the history-first rule (nothing changes in OpenFGA that isn't saved first), checks on `user:<principalId>`
  through derived relations, and 503 when OpenFGA can't answer.
