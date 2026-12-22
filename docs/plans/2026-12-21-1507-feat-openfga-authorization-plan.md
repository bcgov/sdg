---
title: OpenFGA Authorization - Plan
type: feat
date: 2026-12-21
topic: openfga-authorization
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# OpenFGA Authorization - Plan

## Goal Capsule

- **Objective:** SDG decides who may use the console and the portal itself, and can show who granted or revoked each role, when and why. Console admin no longer depends on a Keycloak client role, and the authorization model can take object-scoped roles later (a staff role over workspaces) without rework.
- **Means:** OpenFGA becomes the only authority for roles, checked by core-api (KTD4, KTD9). The history of grants and revokes lives in the `core` schema, written before each OpenFGA change (KTD7). This release has two roles: console admin (moved out of Keycloak) and portal user (new).
- **Product authority:** This Product Contract. Additional roles, the staff role and workspaces are a follow-up and not active scope. On product behavior the R-IDs win; on mechanism the KTDs win.
- **Stop conditions:** Stop and ask before changing a Product Contract requirement, before any production deploy, and before touching repository or organization settings (setup scripts run only without `--apply`). Stop when an `UNVERIFIED` item in the Planning Contract proves false and the KTD that rests on it has no stated fallback.
- **Execution profile:** Deep, high-risk (authorization, a data migration, a new external service, a cutover). Units land in dependency order on one branch; a PR is opened by a person.
- **Open blockers:** None.

---

## Product Contract

### Summary

OpenFGA runs in every environment and decides every role, and core-api checks it on each guarded request, refusing when OpenFGA can't answer. Console admin moves to OpenFGA in a hard cutover: a runbook script grants the first admin, and admins manage the rest from a console page. Every resident gets the portal user role when they sign in, and every grant or revoke is recorded in a history that admins read in the console. Each change writes its history row first and then applies it to OpenFGA in the same request, and OpenFGA keeps its data in its own database in the existing Postgres cluster.

### Problem Frame

Today the only role in SDG is the console's `admin` client role, held in BC Gov SSO's role management and read from the access token (`apps/core-api/src/auth/principal.resolver.ts`). SDG can't grant or revoke it. The record of who holds it, and who gave it to them, lives in another team's tool (`docs/privileged-access.md`, `docs/runbooks/access-review.md`). A revoke waits for the access token to expire. Residents have no role at all: any BCSC sign-in can use the portal, and nothing in SDG can say otherwise for one person.

The next roles are scoped to objects. For example, a staff role manages a workspaces object that doesn't exist yet. Global client roles in Keycloak can't express "staff on this workspace", and a flat roles table would have to be reworked to do so.

### Actors

- A1. Resident: signs in to the portal with BC Services Card.
- A2. Console admin: an IDIR user holding console admin in OpenFGA.
- A3. IDIR user without admin: can reach the console (VPN) and sign in to the Keycloak client, but is refused.
- A4. Operator: a person on the team who runs the bootstrap script and the runbooks.
- A5. System: core-api acting on its own (the portal user grant at sign-in).

### Key Decisions

- **OpenFGA is the authority for roles, not a roles table in Postgres.** Later roles are scoped to objects (staff on workspaces), and the user wants the most extensible design from the start. Governs R1, R2. (session-settled: user-directed — chosen over a role-assignments table in the `core` schema: later roles need object-scoped relationships such as staff over workspaces.)
- **Hard cutover for console admin, with no import or backfill.** From the release on, core-api ignores the Keycloak `admin` role. No role holders and no residents are copied into OpenFGA. Governs R5, R11, R12, R19. (session-settled: user-directed — chosen over a one-release window that accepted either source and migrated holders at sign-in, and over backfilling existing residents: keep the cutover simple.)
- **Fail closed everywhere.** When OpenFGA can't answer, portal and console requests are refused. Governs R4. (session-settled: user-directed — chosen over a lenient portal fallback and over a short-lived decision cache: refusing access is safer than guessing.)
- **Write the history row first, then change OpenFGA, in the same request.** The row starts pending and is marked applied or failed once OpenFGA answers, so no change in OpenFGA is ever made without its row. Governs R13, R14, R15, R16. (session-settled: user-directed — chosen over changing OpenFGA first and undoing it when the history write fails, and over applying history to OpenFGA from a worker: a crash can't leave an unrecorded change, and no worker is needed.)
- **Console page for admin management, script for the first admin.** Governs R7, R10, R21. (session-settled: user-directed — chosen over runbook-only management and over seeding the first admin from a deploy variable.)
- **Admins grant only to people who have already signed in.** There are no pre-grants by IDIR identifier. Governs R6, R7. (session-settled: user-directed — chosen over pre-granting by IDIR identifier: simpler, and core-api reads no IDIR-specific claim today.)
- **Portal user is granted at sign-in, once.** Every resident holds it, and it gives later portal roles and a future suspension something to build on. Governs R11, R12. (session-settled: user-directed — chosen over explicit grants and over a placeholder role that isn't enforced.)
- **History is read in the console, on a history page and on each person's page.** Governs R17, R18. (session-settled: user-directed — chosen over writing history to the database without showing it.)
- **The console always keeps an admin, and every console grant or revoke needs a reason.** An admin can't revoke their own admin, nobody can revoke the last one, and the access review gets a reason for each change. Governs R8, R7. (session-settled: user-approved — the last-admin refusal was added over relying on the self-revoke rule alone: two admins revoking each other at once could otherwise leave none.)
- **A 403 means "not authorized for this action", not "not an admin".** Only a refusal for lacking console admin sends a person to `/not-authorized`; other refusals stay on the page. Governs R9. (session-settled: user-directed — chosen over answering business refusals with 409 or 400 to avoid console-web's redirect on any 403: the status code should say what happened.)
- **OpenFGA stores its data in its own database in the existing Postgres cluster, under its own login.** This puts it under the existing encrypted backups and follows the one-login-per-service rule, while keeping OpenFGA's unqualified tables out of the application database. Governs R1. (session-settled: user-approved — chosen over a schema in the application database: OpenFGA has no schema setting and its docs advise against sharing a database.)

### Requirements

**Authorization service and model**

- R1. OpenFGA runs in every environment (local compose, PRs, test, prod) with its data in its own database and login in the existing Postgres cluster. PROD runs it highly available.
- R2. The authorization model is versioned in the repo, has tests, and is deployed with releases. Adding an object type with its own roles (such as workspaces with staff) extends it without changing the two roles defined here.
- R3. core-api is the only service that can reach OpenFGA. OpenFGA requires a credential only core-api holds (from Vault), its NetworkPolicy admits ingress only from core-api, and its playground is off. portal-api, console-api, gateway-api and operators never call it directly.
- R4. When OpenFGA doesn't answer, a request that needs a check is refused with a 503 on both the portal and the console.

**Console admin**

- R5. Console routes, console sign-in and shared routes called with a console token (`/api/v1/shared/*`) admit only console users who hold console admin in OpenFGA. The Keycloak `admin` client role is no longer read.
- R6. An IDIR user without admin who signs in is refused and sent to `/not-authorized` as today, and is now recorded as a principal so an admin can find them.
- R7. A console admin page lists the current admins. From it, an admin can grant admin to any console principal who has signed in at least once, or revoke it. Each grant or revoke needs a reason.
- R8. An admin can't revoke their own admin, and the last admin can't be revoked.
- R9. A grant or revoke takes effect on the person's next request, with no wait for token expiry. In console-web, a request refused because the person doesn't hold console admin sends them to `/not-authorized`; any other refusal shows a "not authorized" message in place, and a 503 from a failed check shows a retryable "authorization unavailable" error in place; both keep the session. At console sign-in, a 503 creates no session, doesn't end the Keycloak session and shows the same retryable state; only a definite "not an admin" answer goes to `/not-authorized`.
- R10. A runbook script grants admin to a named principal who has signed in to the console in that environment, with a reason and the operator's IDIR username, both required. It runs core-api's own grant and history code in-process, as a command in the core-api image run inside the core-api pod (R3). core-api exposes no route that grants a role without an authenticated console admin.

**Portal user**

- R11. When a resident signs in and doesn't hold portal user, core-api grants it, with "system" as the actor. A resident who already holds it gets no new history row. When the check or grant can't complete, sign-in answers 503 and no session is created (the BFF's existing "unavailable" sign-in outcome).
- R12. Portal routes, and shared routes called with a portal token, require portal user. A session without it (one that started before this release) is sent back through sign-in, which grants it (R11), at most once; a session that has just signed in and still lacks it gets a "service unavailable, try again later" page, not another redirect.

**History**

- R13. Every grant and revoke writes a history row in `core` recording who received or lost the role, the role, the object it applies to, grant or revoke, the actor (a principal with a snapshot of their name, system, or the bootstrap script with the operator's IDIR username), the reason and the time. Like the existing `*_events` tables, rows outlive deleted principals.
- R14. The history row is written before the OpenFGA change. When it can't be written, nothing changes in OpenFGA and the request fails; when the OpenFGA outcome is unknown, the row stays marked as unconfirmed until it is settled from OpenFGA.
- R15. Granting a role the person already holds, or revoking one they don't hold, changes nothing, writes no history row and is not an error, whether it comes from the console, the bootstrap script or concurrent sign-ins.
- R16. A one-off reconciliation check compares the roles held in OpenFGA with the history and reports any difference.
- R17. A console history page lists every grant and revoke, newest first, as a cursor list. It follows the console's feature-flag history.
- R18. A new console page for each person shows their details, the roles they hold now and their grant history. It can be reached from the admin page and the history page.

**Cutover and documentation**

- R19. A cutover runbook covers each environment in order: deploy, bootstrap the first admin (R10), re-grant the other admins from the console, then remove the `admin` role from the Keycloak console client.
- R20. `docs/access-control.md`, `docs/privileged-access.md`, `docs/runbooks/access-review.md`, `docs/architecture.md` and `DEVELOPER.md` describe the new source of admin, revocation timing and the access review; the access review lists every grant the bootstrap script made. Every new core-api route has its route-matrix entry and access-control row.
- R21. Locally, after a developer's first (refused) console sign-in, a compose command runs the bootstrap script (R10) for them. PR environments, TEST and PROD get their first admin the same way, by hand; nothing grants a principal before it has signed in.

### Key Flows

- F1. First admin in an environment
  - **Trigger:** The release is deployed, and nobody can use the console.
  - **Actors:** A4, A3
  - **Steps:** The future admin signs in to the console and is refused (R6), which records them as a principal. The operator runs the bootstrap script naming that principal, with a reason (R10). The person signs in again and is admitted.
  - **Covered by:** R5, R6, R10, R13
- F2. Granting admin to a colleague
  - **Trigger:** A colleague needs console access.
  - **Actors:** A3, A2
  - **Steps:** The colleague signs in and is refused (R6). An admin finds them on the admin page, grants admin with a reason, and sees the row on the history page and on the person's page. The colleague signs in again and is admitted.
  - **Covered by:** R6, R7, R9, R13, R17, R18
- F3. Resident sign-in
  - **Trigger:** A resident signs in to the portal.
  - **Actors:** A1, A5
  - **Steps:** core-api upserts the principal. If the resident doesn't hold portal user, core-api grants it and writes history (R11). Portal routes then pass the check (R12).
  - **Covered by:** R11, R12, R13

### Acceptance Examples

- AE1. **Covers R5, R6.** Given an IDIR user whose token carries the Keycloak `admin` role but who doesn't hold admin in OpenFGA, when they sign in to the console, they land on `/not-authorized` and appear as a console principal.
- AE2. **Covers R12, R11.** Given a resident signed in before the release, when their next portal call is checked, they are sent through sign-in, get portal user, and continue. The history shows one system grant for them.
- AE3. **Covers R4, R9.** Given OpenFGA is unreachable, when an admin opens a console page or a resident calls a portal route, the call answers 503 and nothing is allowed. An admin signing in to the console then sees the retryable "authorization unavailable" state, not `/not-authorized`, and their Keycloak session isn't ended.
- AE4. **Covers R8, R9.** Given an admin on the admin page, when they try to revoke their own admin, it is refused with a "not authorized" message on the page, and nothing changes in OpenFGA or the history.
- AE5. **Covers R14.** Given the history write fails during a grant, then the grant isn't held in OpenFGA afterwards and the admin sees an error.
- AE6. **Covers R9, R5.** Given an admin's admin is revoked while they are signed in, their next console request, including `GET /api/v1/shared/me`, is refused, and console-web sends them to `/not-authorized`.
- AE7. **Covers R11, R12.** Given OpenFGA is unreachable when a resident signs in, sign-in fails as unavailable and no session is created; the resident is not redirected again.
- AE8. **Covers R8.** Given two admins and no others, when each revokes the other at the same moment, exactly one revoke succeeds and the other is refused as revoking the last admin.

### Scope Boundaries

- Deferred: the staff role, workspaces and any role beyond console admin and portal user.
- Deferred: revoking or suspending portal user, with no UI in this release. A future suspension is its own relation in the model, so the grant at sign-in (R11) never undoes it.
- Deferred: pre-granting admin by IDIR identifier.
- Deferred: a view where residents see their own roles.
- Deferred: a scheduled reconciliation job (R16 is a one-off check).
- Deferred: caching OpenFGA decisions.
- Not in scope: gateway-api's service accounts, which keep their audience and registry checks.
- Not in scope: BFFs calling OpenFGA (R3), and any change to bff-core or portal-web's session handling.
- Not in scope: importing current Keycloak role holders, or backfilling residents.

### Dependencies / Assumptions

- PROD is the only environment that needs OpenFGA highly available. Namespace quotas are small (`<plate>-tools` has 1Gi of PVC), so OpenFGA keeps its data in Postgres and uses no volume of its own.
- The existing pgBackRest backups cover the whole Postgres cluster (`charts/postgres/templates/postgrescluster.yaml`), so OpenFGA's database is backed up in TEST and PROD with no extra setup. PRs have no backups.
- TEST's and PROD's Postgres volumes already fill the 1Gi PVC quota (`charts/sdg/values-prod.yaml`). OpenFGA's tables grow inside that volume, so the volume may need resizing before cutover (R19).
- Anyone who should be an admin can reach the console (VPN, `CONSOLE_ALLOWED_RANGES`) and can sign in to the Keycloak console client without the `admin` client role.

### Sources / Research

- Current admin check: `apps/core-api/src/auth/caller.ts` (`ADMIN_ROLE`), `apps/core-api/src/auth/principal.resolver.ts`, `apps/core-api/src/auth/audience.guards.ts`, `packages/auth/src/tokens.ts` (`clientRoles`).
- Sign-in refusal: `apps/core-api/src/principals/principals.controller.ts` (403 before `upsertFromLogin`), `apps/console-api/src/not-authorized/not-authorized.ts`.
- History pattern: `packages/database/src/schema/feature-flag-events.ts`, `packages/database/src/schema/service-client-events.ts`. Cursor list to follow: `apps/core-api/src/feature-flags/feature-flags.console.controller.ts` (feature-flag history).
- People search: `apps/core-api/src/principals/people.console.controller.ts`, used only by `apps/console-web/src/components/feature-flags/people-search`.
- core-api egress today: `charts/core-api/templates/networkpolicy.yaml` (DNS, Postgres, external, collector; no in-cluster peer).
- Docs to update: `docs/access-control.md`, `docs/privileged-access.md`, `docs/runbooks/access-review.md`, `docs/architecture.md`, `DEVELOPER.md`, `apps/core-api/test/e2e/route-matrix.ts`.
- OpenFGA: server 1.23.x (`https://github.com/openfga/openfga/blob/main/CHANGELOG.md`), `@openfga/sdk` 0.9.x (`https://github.com/openfga/js-sdk`), modular models (`https://openfga.dev/docs/modeling/modular-models`), model tests (`https://openfga.dev/docs/modeling/testing`), consistency and caches (`https://openfga.dev/docs/interacting/consistency`), upstream chart (`https://github.com/openfga/helm-charts`). NestJS inspiration only: `https://github.com/rxap-mirror/packages/tree/development/packages/nest/openfga`.

---

## Planning Contract

### Key Technical Decisions

**Running OpenFGA**

- KTD1. **OpenFGA runs from our own chart, `charts/openfga`, built on `common`.** The upstream chart renders a Role and RoleBinding the deploy account can't create, has no NetworkPolicy, and leaves migrations to a Job. Our chart pins `openfga/openfga` by tag and digest, runs `openfga migrate` as an initContainer (the repo's migration pattern), and sets playground off and both check caches off explicitly. (session-settled: user-approved — chosen over the upstream chart as a subchart: it needs RBAC and has no NetworkPolicy.)
- KTD2. **OpenFGA's data lives in an `openfga` database in the existing PGO cluster, owned through an `openfga` login, in a schema named `openfga`.** `postgres.users` gains `openfga` with its own `databases:` entry, which PGO applies to a live cluster. The default `search_path` (`"$user", public`) resolves OpenFGA's unqualified tables to that schema. The openfga chart's initContainer creates the schema when it is missing, before `openfga migrate`. Implements the R1 Key Decision.
- KTD3. **core-api sets up the store and model in its own initContainer, `dist/authz-setup.js`, and persists the ids in `core`.** The step takes a Postgres advisory lock, reuses the store id from a one-row `core.openfga_store` table or creates the store, and writes the model only when its JSON differs from the latest. When the row exists and its model hash matches the bundled model, the step exits without contacting OpenFGA, so an OpenFGA outage blocks only a deploy that changes the model, never an ordinary restart. The main container reads the store and model ids from that table at start. OpenFGA stays out of readiness and liveness; until the ids exist, a check answers 503. OpenFGA allows duplicate store names, so finding a store by name could split grants and checks across two stores. (session-settled: user-approved — chosen over a Helm hook Job, which has no precedent here, and over each replica finding the store by name, which can create two stores.)
- KTD4. **The model is a modular DSL model in `apps/core-api/authz/`, with singleton objects and derived checks.** Files: `fga.mod`, `core.fga` (`type user`), `console.fga`, `portal.fga`, plus `model.fga.yaml` tests. Grants write role relations (`console:sdg#admin`, `portal:sdg#user`); guards check derived relations (`can_access`), so a later suspension or staff role changes the model, not the code. OpenFGA user ids are principal UUIDs (`user:<principalId>`), never emails or IDIR names.
- KTD5. **core-api reaches OpenFGA through one injectable client wrapper that answers allowed, denied or unavailable.** Any SDK error, timeout or unexpected answer is unavailable, never denied or allowed. Each call has its own deadline of about 1 s and at most one retry, so OpenFGA adds a few seconds at most to sign-in. When Keycloak and OpenFGA are both slow, the BFF's 10 s login timeout can still fire first; that is harmless because the grant is idempotent. Checks are single `check` calls; the SDK's batch helper turns errors into `allowed: false` and is not used. Never fall back to a wildcard user when there is no principal (the rxap package does).
- KTD6. **The preshared key lives in Vault at `<role>/openfga` and is read by both core-api and OpenFGA.** core-api gets Vault for the first time, following portal-api's chart (service account `<plate>-vault`, pre-populate-only agent, `node --env-file=/vault/secrets/core-api.env`). OpenFGA reads the same secret through a Vault agent template. `OPENFGA_VAULT_SECRET_PATH` overrides the path, like `CONSOLE_VAULT_SECRET_PATH`, so TEST can differ from PRs. Rotation lists two keys during a change, which OpenFGA's preshared mode accepts. (session-settled: user-approved — chosen over OIDC client credentials against Keycloak: one caller, no new Keycloak client.)

**Writing roles and history**

- KTD7. **Every grant and revoke follows one protocol in a `RoleAssignments` service: lock, read, record pending, apply, settle.** This is the how-level form of the history-first Key Decision (R13, R14, R15).
  1. In a short transaction, take an advisory lock (KTD8), read the tuple from OpenFGA, and return "no change" when it already matches (R15). Otherwise insert the history row as `pending`, then commit.
  2. Write or delete the tuple in OpenFGA with duplicate and missing conflicts ignored.
  3. Mark the row `applied`, or `failed` when OpenFGA definitely refused. When the outcome is unknown, read the tuple again to decide; if that read fails too, the row stays `pending`, the error is logged with subject, role and object, and the request answers 503.
- KTD8. **A fresh pending row means a change is in flight; a stale one is settled before anything else.** The lock key is the tuple for portal user (frequent, independent) and the whole role on its object for console admin (rare, and needed for the last-admin rule). Under the lock, a pending row younger than 30 s for the same key means a change is in flight: the request releases the lock, waits up to about 2 s for that row to settle, then starts again from step 1, and answers "in progress" only if the row is still pending. An older pending row is settled from an OpenFGA read first. Step 1 holds one pool connection and the transaction-scoped lock across a single OpenFGA read with the KTD5 deadline and no retry; the write, the settle and any re-read happen after commit, outside any transaction. Size core-api's pool for concurrent sign-ins accordingly. The 30 s threshold is well above the KTD5 deadline and retry.
- KTD9. **Guards check roles after resolving the principal, and the answer decides the status.** `AudienceGuard` gains an async check that looks up the principal (`PrincipalsService.findByIdentity`) and asks the KTD5 wrapper. Console caller without console admin: 403 with reason `console-admin-required`. Portal caller without portal user: 401 only when the principal has no `applied` portal-user grant in the history (it never signed in since the release); otherwise 503, so a resident is asked to sign in again at most once (R12). OpenFGA unavailable: 503. A token whose identity has no principal is treated as lacking the role. (session-settled: user-approved — chosen over a client-side "already redirected" marker in portal-web: the server holds the facts, and bff-core and portal-web need no change.)
- KTD10. **The admin API answers refusals by what happened, and console-web reads the 403 reason.** These statuses are this API's contract (R7, R8, R9):

  | Case                                         | Answer                                      |
  | -------------------------------------------- | ------------------------------------------- |
  | Caller lacks console admin                   | 403, reason `console-admin-required`        |
  | Revoking your own admin                      | 403, reason `self-revoke`                   |
  | Revoking the last admin                      | 403, reason `last-admin`                    |
  | Grantee has never signed in to the console   | 409, reason `not-console-principal`         |
  | Another change to console admin is in flight | 409, reason `change-in-progress`            |
  | Unknown principal                            | 404                                         |
  | Missing or blank reason                      | 400                                         |
  | Already held / not held                      | 200, `changed: false`                       |
  | Change made                                  | 200, `changed: true` with the history event |

  console-web's `apps/console-web/src/api/http.ts` maps a 403 to `not-authorized` only when its reason is `console-admin-required`; any other 403 becomes a new `forbidden` kind shown in place. (session-settled: user-directed — chosen over keeping console-web's "any 403 leaves the page" rule: 403 means not authorized for this action.)

- KTD11. **Under the console-admin lock, a revoke that would leave no admins is refused.** The count comes from an OpenFGA read of `console:sdg#admin`. A revoke that meets another in-flight console-admin change waits for it to settle and is then evaluated again (KTD8), so of two simultaneous cross-revokes the second is refused as revoking the last admin (AE8). (session-settled: user-approved — added beyond the self-revoke rule.)

**Sign-in, routes and commands**

- KTD12. **Sign-in upserts the principal first, then checks or grants.** A console sign-in always upserts before checking console admin, so a refused person is recorded (R6). A portal sign-in upserts, then asks `RoleAssignments` to grant portal user with actor `system` (R11). When the grant is in progress (a second tab), sign-in waits about 500 ms once and re-reads; if it still can't confirm the role, it answers 503.
- KTD13. **The admin and history routes follow the console's existing shapes.** New routes (each with a route-matrix entry and access-control row):
  - `GET /api/v1/console/admins`: numbered list per `apps/core-api/src/common/list-query.ts`, from an OpenFGA read joined to principals.
  - `PUT /api/v1/console/admins/:principalId` with body `{ reason }`: grant.
  - `DELETE /api/v1/console/admins/:principalId` with body `{ reason }`: revoke. This follows the overrides routes' `PUT`/`DELETE` pair.
  - `GET /api/v1/console/role-history`: cursor list (`before`/`after`), filterable by `principalId`, like `feature-flags/flag-history.query.ts`.
  - `GET /api/v1/console/people/:principalId`: details and current roles. When OpenFGA is down the details still answer, with roles marked unavailable.

  Admin search reuses `POST /api/v1/console/people/search` with `audience: 'console'`, which after R6 also lists refused IDIR users.

- KTD14. **The bootstrap and reconciliation scripts are extra entry points in the core-api image.** `dist/grant-admin.js` and `dist/authz-reconcile.js` follow `apps/console-api/src/migrate.ts`: top-level await, `unhandledRejection` handler, exit codes, and no secrets in output. They boot a slim Nest application context (database, config, authz, principals; no HTTP) and call the same `RoleAssignments` service. `grant-admin` names its target with `--email`, refuses when it matches more or fewer than one console principal, and has a `--list` mode. It requires `--operator <IDIR username>` and `--reason`, and records actor kind `bootstrap`. Operators run it with `oc exec` and `node --env-file=/vault/secrets/core-api.env`. (session-settled: user-approved — chosen over targeting by principal UUID: operators know an email, and core-api stores no IDIR username.)
- KTD15. **Default test suites use an in-memory fake of the KTD5 wrapper; a separate suite runs against a real OpenFGA.** The fake sits in core-api's test kit (`apps/core-api/src/testing/app.ts`) behind the wrapper's injection token. `apps/core-api/vitest.openfga.config.ts` runs the wrapper, setup and `RoleAssignments` against a real OpenFGA (`OPENFGA_TEST_URL`), and is not matched by the root `apps/*/vitest.config.ts` projects glob. Every real-OpenFGA test lives under `apps/core-api/test/openfga/`, which core-api's own `vitest.config.ts` excludes, so `pnpm test` and `pnpm test:all` never need OpenFGA. A new CI job runs the suite against a throwaway OpenFGA, plus `fga model test` from the `openfga/cli` image.

### High-Level Technical Design

These sketches show shape, not code; the KTDs own the mechanism.

Who talks to whom after this change:

```mermaid
flowchart TB
  PW[portal-web] --> PA[portal-api BFF]
  CW[console-web] --> CA[console-api BFF]
  GW[gateway-api] --> CORE[core-api]
  PA --> CORE
  CA --> CORE
  CORE -->|check, read, write; preshared key| FGA[OpenFGA]
  CORE -->|core schema: principals, role history, store ids| PG[(Postgres cluster)]
  FGA -->|openfga database| PG
  VAULT[Vault] -.->|openfga key| CORE
  VAULT -.->|openfga key| FGA
```

Grant protocol (KTD7, KTD8), for both a console grant and the sign-in grant:

```mermaid
sequenceDiagram
  participant C as Caller
  participant RA as RoleAssignments
  participant DB as core schema
  participant F as OpenFGA
  C->>RA: grant(subject, role, actor, reason)
  RA->>DB: begin; advisory lock; pending row for key?
  alt fresh pending row still unsettled after a short wait
    RA-->>C: in progress
  else
    RA->>F: read tuple
    alt already held
      RA->>DB: commit
      RA-->>C: changed false
    else
      RA->>DB: insert row pending; commit
      RA->>F: write tuple, ignore duplicate
      RA->>DB: mark applied or failed
      RA-->>C: changed true, or error
    end
  end
```

History row states (KTD7):

```mermaid
stateDiagram-v2
  [*] --> pending: row inserted before OpenFGA call
  pending --> applied: OpenFGA confirmed, or a later read shows the tuple matches
  pending --> failed: OpenFGA refused, or a later read shows it does not match
  applied --> [*]
  failed --> [*]
```

Guard decision (KTD9):

```mermaid
flowchart TB
  A[Token verified] --> B{Principal exists?}
  B -->|no| R[treat as lacking role]
  B -->|yes| C{OpenFGA check}
  C -->|unavailable| U[503]
  C -->|allowed| OK[admit]
  C -->|denied| R
  R --> D{Audience}
  D -->|console| F[403 console-admin-required]
  D -->|portal| E{Applied portal-user grant in history?}
  E -->|no| S[401: sign in again]
  E -->|yes| U
```

### Implementation Constraints

- Follow the repo rules in `AGENTS.md`: `.js` relative imports and explicit `@Inject(...)` in core-api, inline zod schemas, `logger.<level>({ msg, error: describeError(error) })`, every chart NetworkPolicy with both policy types and egress from `charts/common/templates/_egress.tpl`, no RBAC in charts, map values `{}` with template fallbacks.
- History tables have no foreign keys, so rows outlive principals (R13). Any future principal deletion must revoke the principal's tuples through `RoleAssignments` in the same flow.
- After R6, `consoleSignedInAt` records refused sign-ins too. Nothing may read it as "admitted admin".
- New source files stay under 300 lines and functions under 50 lines.

### Open Questions

**Deferred to implementation**

- UNVERIFIED: how the `openfga/openfga` image reads its preshared key from a Vault-rendered file (a config file on its search path versus another route). Fallback if no route works: a Secret created by a person from Vault, the way `<release>-postgres-pgbackrest` is (U3).
- UNVERIFIED: the SDK option that sets a per-request deadline (KTD5). Check the installed `@openfga/sdk` typings; if there is none, enforce the deadline with an abort signal or a race in the wrapper (U6).
- UNVERIFIED: whether the platform's PGO version already creates a schema named after each user (`AutoCreateUserSchema`). If it does, KTD2's schema step is a no-op, not a conflict (U3).
- UNVERIFIED: the `openfga/openfga` image runs under OpenShift's random UID with all capabilities dropped (U3).
- Which DSL-to-JSON transformer API `authz-setup` uses (`@openfga/syntax-transformer` is the expected package) (U6).

### Sequencing

```mermaid
flowchart TB
  U1[U1 model] --> U6[U6 client and setup]
  U5[U5 database] --> U6
  U2[U2 compose] --> U14[U14 CI and real-OpenFGA suite]
  U3[U3 openfga chart] --> U4[U4 core-api chart]
  U6 --> U4
  U6 --> U7[U7 RoleAssignments]
  U7 --> U8[U8 guards]
  U7 --> U9[U9 sign-in]
  U8 --> U10[U10 console API]
  U7 --> U11[U11 bootstrap]
  U7 --> U13[U13 reconcile]
  U10 --> U12[U12 console-web]
  U6 --> U14
  U7 --> U14
  U10 --> U15[U15 docs and runbook]
  U11 --> U15
```

### System-Wide Impact

- **Auth boundary:** every portal, console and shared route gains an OpenFGA check and a principal lookup. Route-matrix expectations change for console tokens without admin on shared routes (now 403), and a new caller kind covers a portal token without portal user.
- **Availability:** OpenFGA joins Postgres and Keycloak as a hard per-request dependency for guarded routes. gateway-api's routes, health checks and anonymous optional-session calls don't depend on it. A slow OpenFGA can hold one core-api pool connection per in-flight grant for up to the KTD5 deadline (KTD8).
- **Data:** a new `openfga` database, two new `core` tables, and growth inside the existing Postgres volume.
- **Operations:** a new Vault secret per environment, a new chart in the umbrella, a new CI job, and a cutover that briefly leaves the console without admins in each environment.

### Risks and Mitigations

| Risk                                                                             | Mitigation                                                                                                         |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| A guard says "not held" right after a grant, causing a redirect loop             | KTD9 answers 401 only to a principal with no applied grant; one store only (KTD3); caches off (KTD1)               |
| OpenFGA slow at sign-in pushes past the BFF's 10 s login timeout                 | KTD5's ~1 s deadline and one retry; the grant is idempotent, so a late success is harmless                         |
| PVC quota full in TEST and PROD                                                  | Runbook step checks free space and resizes before deploy (U15)                                                     |
| Duplicate stores on a fresh environment                                          | Single writer under an advisory lock with the id persisted (KTD3)                                                  |
| Cutover log noise: bff-core logs a forwarded 401 at error, and console 403s rise | Runbook notes the expected burst (U15); PROD is behind maintenance mode, so it has no resident sessions to re-sign |
| Rollback after the Keycloak role is removed                                      | Runbook removes the Keycloak role only after the release is accepted in that environment (U15)                     |
| Existing local Postgres volumes lack the `openfga` login and database            | A one-off `psql` step in `DEVELOPER.md` (U2); a volume reset is the user's choice                                  |

---

## Implementation Units

| U-ID | Title                                                     | Key files                                                                                   | Depends on |
| ---- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| U1   | Authorization model and model tests                       | `apps/core-api/authz/`                                                                      | —          |
| U2   | Local OpenFGA in compose                                  | `compose.yaml`, `packages/database/dev-postgres/init-roles.sql`, `scripts/compose-smoke.sh` | —          |
| U3   | OpenFGA chart and Postgres database                       | `charts/openfga/`, `charts/postgres/`, `charts/sdg/`, `scripts/charts-test.sh`              | —          |
| U4   | core-api chart: Vault, egress, setup initContainer        | `charts/core-api/`, `scripts/deploy-values.sh`                                              | U3, U6     |
| U5   | History and store tables                                  | `packages/database/src/schema/`, `packages/database/migrations/`                            | —          |
| U6   | OpenFGA client wrapper and store/model setup              | `apps/core-api/src/authz/`, `apps/core-api/src/authz-setup.ts`                              | U1, U5     |
| U7   | RoleAssignments service and history queries               | `apps/core-api/src/authz/role-assignments*.ts`                                              | U6         |
| U8   | Guards on OpenFGA and test harness                        | `apps/core-api/src/auth/`, `apps/core-api/src/testing/`, `apps/core-api/test/e2e/`          | U7         |
| U9   | Sign-in: record refused, grant portal user                | `apps/core-api/src/principals/`                                                             | U7         |
| U10  | Console API: admins, history, person                      | `apps/core-api/src/authz/*.console.controller.ts`, `docs/access-control.md`                 | U8         |
| U11  | Bootstrap command and local compose command               | `apps/core-api/src/grant-admin.ts`, `scripts/dev-grant-admin.sh`                            | U7         |
| U12  | console-web: 403 reasons, admin, history and person pages | `apps/console-web/src/`                                                                     | U10        |
| U13  | Reconciliation command                                    | `apps/core-api/src/authz-reconcile.ts`                                                      | U7         |
| U14  | CI: model tests and real-OpenFGA suite                    | `.github/workflows/analysis.yml`, `apps/core-api/vitest.openfga.config.ts`                  | U2, U6, U7 |
| U15  | Docs, ADR and cutover runbook                             | `docs/`, `DEVELOPER.md`, `AGENTS.md`                                                        | U10, U11   |

### U1. Authorization model and model tests

- **Goal:** The model for console admin and portal user exists in the repo, is modular, and has passing tests.
- **Requirements:** R2; KTD4.
- **Dependencies:** None.
- **Files:** `apps/core-api/authz/fga.mod`, `apps/core-api/authz/core.fga`, `apps/core-api/authz/console.fga`, `apps/core-api/authz/portal.fga`, `apps/core-api/authz/model.fga.yaml`.
- **Approach:** `schema 1.1` modules. `console` has `admin: [user]` and `can_access: admin`; `portal` has `user: [user]` and `can_access: user`. Comment where a later `suspended` relation would subtract from `can_access`. Make sure the Nest build copies or the image includes `authz/` so `authz-setup` can read it (U6).
- **Test scenarios:**
  - `user:a` with `console:sdg#admin` → `can_access` true on `console:sdg`; without it → false.
  - `user:a` with `portal:sdg#user` → `can_access` true on `portal:sdg`; console admin alone gives no portal access, and the reverse.
  - A tuple on another console object id doesn't grant access to `console:sdg`.
- **Verification:** `fga model test --tests apps/core-api/authz/model.fga.yaml` passes (run through the `openfga/cli` image, U14).

### U2. Local OpenFGA in compose

- **Goal:** `docker compose up` runs OpenFGA on Postgres with a preshared key, and core-api can reach it.
- **Requirements:** R1, R3, R21; KTD2, KTD6.
- **Dependencies:** None.
- **Files:** `compose.yaml`, `packages/database/dev-postgres/init-roles.sql`, `packages/database/src/init-roles.test.ts`, `scripts/compose-smoke.sh`, `apps/core-api/.env.example`, `DEVELOPER.md`.
- **Approach:** `init-roles.sql` adds an `openfga` login and database with an `openfga` schema it owns. Compose adds `openfga-migrate` (init pattern with `x-init-healthcheck`) and `openfga` (`run`, playground off, `OPENFGA_AUTHN_METHOD=preshared`, a fixed dev-only key, `/healthz` healthcheck, no published port). An `authz-setup` init service (same pattern, depending on `migrate` and `openfga`) runs core-api's setup entry from source, and core-api depends on it being healthy, since core-api reads the store ids only at start (KTD3). core-api gets `OPENFGA_API_URL` and `OPENFGA_PRESHARED_KEY`. Update the compose header comment. `DEVELOPER.md` gets the one-off `psql` commands for an existing `portal-pgdata` volume.
- **Test scenarios:**
  - `init-roles.test.ts` asserts `openfga` is a non-superuser login that owns database `openfga`, with no grant on the `core` schema.
  - `compose-smoke.sh` asserts OpenFGA answers `/healthz` SERVING, refuses a request without the key (401), and is not reachable from the host.
- **Verification:** `pnpm --filter @repo/database test` and `scripts/compose-smoke.sh` pass.

### U3. OpenFGA chart and Postgres database

- **Goal:** Every environment deploys OpenFGA from our chart, reachable only from core-api, with its data in its own database.
- **Requirements:** R1, R3; KTD1, KTD2, KTD6.
- **Dependencies:** None.
- **Files:** `charts/openfga/` (Chart, values, `deployment.yaml`, `service.yaml`, `networkpolicy.yaml`, `pdb.yaml`, `configmap.yaml`, `tests/`), `charts/postgres/values.yaml`, `charts/postgres/templates/postgrescluster.yaml`, `charts/postgres/templates/init-sql.yaml`, `charts/sdg/Chart.yaml`, `charts/sdg/values*.yaml`, `charts/sdg/tests/umbrella_test.yaml`, `scripts/charts-test.sh`, `.github/workflows/reusable-deploy.yml`, `charts/README.md`.
- **Approach:**
  - Copy the shape of `charts/gateway-api`.
  - Datastore URI from the PGO Secret `<release>-postgres-pguser-openfga` with `sslmode=verify-full` against the CA mount (`common.postgresCaVolume`).
  - initContainers: create schema if missing (a pinned Postgres client image, or skip if PGO already does it), then `openfga migrate`.
  - NetworkPolicy: ingress on 8080 only from core-api pods, plus `common.scraperIngressRule` for 2112; egress DNS, `common.postgresEgressRule`, `common.externalEgressRule` (Vault, for the Vault Agent init container, as portal-api has) and `common.collectorEgressRule`.
  - `postgres.users` gains `openfga` with its own `databases: [openfga]`; the template takes a per-user list, defaulting to `database`. `networkPolicy.clients` gains `openfga`.
  - PROD: 2 replicas and a PDB. Set an explicit pool size per replica that fits `max_connections`.
  - The Vault agent renders the key for the openfga container; see Open Questions for the fallback.
  - Add the chart to `LEAF_CHARTS`, the umbrella lint values and the deploy dependency loop.
- **Test scenarios:**
  - helm-unittest: the NetworkPolicy has both policy types, admits only core-api on 8080, and adds the scraper rule only with `global.observability`; egress includes the external rule the Vault Agent needs.
  - helm-unittest: the deployment sets `OPENFGA_PLAYGROUND_ENABLED=false`, both cache flags false, `OPENFGA_AUTHN_METHOD=preshared`, and no service account token beyond the Vault agent's needs.
  - helm-unittest: the postgres cluster renders `openfga` with `databases: [openfga]` while the other users keep the app database.
  - Umbrella: `openfga.enabled` toggles the subchart; PROD values render 2 replicas and a PDB.
- **Verification:** `pnpm test:charts` passes, with kubeconform clean.

### U4. core-api chart: Vault, egress, setup initContainer

- **Goal:** core-api pods hold the OpenFGA key, can reach OpenFGA, and set up the store and model before serving.
- **Requirements:** R2, R3; KTD3, KTD6.
- **Dependencies:** U3, U6.
- **Files:** `charts/core-api/templates/deployment.yaml`, `charts/core-api/templates/_helpers.tpl`, `charts/core-api/templates/networkpolicy.yaml`, `charts/core-api/values.yaml`, `charts/core-api/tests/`, `scripts/deploy-values.sh`, `scripts/setup-environments.sh`, `scripts/charts-test.sh`.
- **Approach:** Follow portal-api's Vault wiring (`charts/portal-api/templates/_helpers.tpl`). Change `automountServiceAccountToken` and its "holds no secrets" comment. Add `authz-setup` as an initContainer after `migrate`, with `--env-file`. Egress gains `common.peerEgressRule` to openfga on 8080. `deploy-values.sh` passes the Vault role and `OPENFGA_VAULT_SECRET_PATH` (default `<role>/openfga`) to both charts and validates it like `CONSOLE_VAULT_SECRET_PATH`.
- **Test scenarios:**
  - helm-unittest: the deployment uses the Vault service account and annotations, the main and init commands pass `--env-file=/vault/secrets/core-api.env`, and init order is `migrate` then `authz-setup`.
  - helm-unittest: egress allows openfga:8080 and nothing new outside.
  - `deploy-values.sh` rejects a malformed `OPENFGA_VAULT_SECRET_PATH`.
- **Verification:** `pnpm test:charts` passes.

### U5. History and store tables

- **Goal:** `core` holds the role history with status and the OpenFGA store and model ids.
- **Requirements:** R13, R14; KTD3, KTD7.
- **Dependencies:** None.
- **Files:** `packages/database/src/schema/role-assignment-events.ts`, `packages/database/src/schema/openfga-store.ts`, `packages/database/src/schema/index.ts`, `packages/database/migrations/0003_role_assignments.sql` and journal/snapshot, `packages/database/src/migrations.test.ts`, `packages/database/src/schema/schema.test.ts`.
- **Approach:** Follow `feature-flag-events.ts`, including explicit `PgTableOf<...>` types and CHECKs built from const tuples. Columns: subject principal id; relation, object type and object id; action (`grant`, `revoke`); status (`pending`, `applied`, `failed`); actor kind (`principal`, `system`, `bootstrap`); nullable actor principal id; actor name (name snapshot or operator IDIR username); nullable reason; created and settled times. No foreign keys. Index for the per-person cursor list and for pending rows per key. `openfga_store` is a single row (store id, model id, model hash, updated time). Generate the migration with `pnpm --filter @repo/database db:generate`.
- **Test scenarios:**
  - Migrations test lists both tables and the new journal tag, with no drift.
  - A CHECK rejects an unknown status, action or actor kind.
  - A `principal` actor without an actor principal id is rejected; `system` with one is rejected.
  - A row survives deleting its subject principal.
- **Verification:** `pnpm --filter @repo/database test` passes.

### U6. OpenFGA client wrapper and store/model setup

- **Goal:** core-api has one tri-state client for OpenFGA and a setup command that leaves exactly one store with the current model.
- **Requirements:** R2, R3, R4; KTD3, KTD4, KTD5.
- **Dependencies:** U1, U5.
- **Files:** `apps/core-api/src/authz/openfga.client.ts`, `apps/core-api/src/authz/authz.module.ts`, `apps/core-api/src/authz/store-ids.ts`, `apps/core-api/src/authz-setup.ts`, `apps/core-api/src/config/env.ts`, `apps/core-api/package.json`, `pnpm-workspace.yaml` (catalog), tests beside each.
- **Approach:**
  - Env: `OPENFGA_API_URL` and `OPENFGA_PRESHARED_KEY`, both required, validated in `env.ts`.
  - The wrapper exposes check, read and write/delete, maps everything per KTD5, and is provided under an injection token as `auth.module.ts` does for `AUTH_FETCH`.
  - Store and model ids load from `openfga_store` at start; when missing, every call is unavailable.
  - `authz-setup.ts` follows `apps/console-api/src/migrate.ts`. It exits 0 without contacting OpenFGA when the stored model hash matches (KTD3); otherwise it bounds its wait for OpenFGA at about 2 minutes, then exits non-zero.
  - Add `@openfga/sdk` and the transformer to the catalog.
- **Test scenarios:**
  - Wrapper: allowed and denied pass through; a 5xx, a timeout, a network error and a malformed body each give unavailable; it retries at most once.
  - Wrapper: with no store ids loaded, every call is unavailable and none reaches OpenFGA.
  - Setup (real OpenFGA, U14): first run creates one store and one model and records both; a second run with the same model writes nothing; a changed model writes one new model and updates the row; two concurrent runs leave one store.
  - Setup: OpenFGA unreachable past the bound with no row or a changed model → exit code 1 with a message that holds no key.
  - Setup: OpenFGA unreachable with an up-to-date row → exit 0.
- **Verification:** `pnpm --filter core-api test` and `pnpm --filter core-api test:openfga` pass.

### U7. RoleAssignments service and history queries

- **Goal:** One service grants and revokes roles with history-first semantics, and history can be read as cursor lists.
- **Requirements:** R8, R13, R14, R15, R17, R18; KTD7, KTD8, KTD11.
- **Dependencies:** U6.
- **Files:** `apps/core-api/src/authz/role-assignments.service.ts`, `apps/core-api/src/authz/role-locks.ts`, `apps/core-api/src/authz/role-history.query.ts`, `apps/core-api/src/authz/roles.ts` (role and object constants), tests beside each.
- **Approach:** Implement the KTD7 steps and KTD8 lock keys. Results are `changed`, `unchanged`, `in-progress`, or a typed refusal (`self-revoke`, `last-admin`, `not-console-principal`); controllers map them to KTD10's statuses. The history query follows `flag-history.query.ts`, lists `applied` and `pending` rows (pending shown as unconfirmed), and joins the subject's current name. Log every row left pending at error, with subject, role, object and request id.
- **Test scenarios:**
  - Grant to a non-holder: one `applied` row, the tuple is held.
  - Grant to a holder, or revoke from a non-holder: `unchanged`, no row (R15).
  - Inserting the pending row fails: no OpenFGA write, error returned (AE5).
  - OpenFGA write refused: row `failed`, tuple not held, error returned.
  - Write times out but a re-read shows the tuple: row `applied`.
  - Write and re-read both fail: row stays `pending`, error logged, unavailable returned.
  - A fresh pending row for the key answers `in-progress`; a pending row older than 30 s is settled from OpenFGA first.
  - Self-revoke and revoking the last admin are refused with no row and no OpenFGA call.
  - Real OpenFGA and Postgres (U14): two concurrent cross-revokes between the only two admins: one succeeds, the other answers 403 `last-admin`, and one admin remains (AE8); two concurrent portal grants write one row.
  - History query: newest first, `before`/`after` paging, `principalId` filter, failed rows excluded.
- **Verification:** `pnpm --filter core-api test` and `pnpm --filter core-api test:openfga` pass.

### U8. Guards on OpenFGA and test harness

- **Goal:** Console, portal and shared routes admit only role holders, with KTD9's statuses, and the Keycloak `admin` role is no longer read.
- **Requirements:** R4, R5, R9, R12; KTD9, KTD15.
- **Dependencies:** U7.
- **Files:** `apps/core-api/src/auth/audience.guards.ts`, `apps/core-api/src/auth/caller.ts`, `apps/core-api/src/auth/principal.resolver.ts`, `apps/core-api/src/auth/auth.module.ts`, `apps/core-api/src/testing/app.ts`, `apps/core-api/src/testing/fake-openfga.ts`, `apps/core-api/src/testing/idp.ts`, `apps/core-api/test/e2e/support/callers.ts`, `apps/core-api/test/e2e/route-matrix.ts`, the 16 test files that use `consoleToken(['admin'])`.
- **Approach:**
  - Remove `ADMIN_ROLE` and `isAdmin`.
  - Make the guard check async, as in the KTD9 diagram.
  - Shared and OptionalShared guards check by the token's audience. An anonymous optional call never reaches OpenFGA.
  - Test kit: the fake wrapper is in-memory, and a helper signs a console user in and grants admin through `RoleAssignments`.
  - `prepareCallers`: the admin is granted, the portal caller signs in first, and a new `portalNoRole` caller kind is added.
  - Expectations: a console token without admin is 403 on shared routes; `portalNoRole` is 401 on portal and shared routes.
- **Test scenarios:**
  - Covers AE1. A console token carrying Keycloak `admin` but no OpenFGA tuple is 403 `console-admin-required` on a console route and on `GET /api/v1/shared/me`.
  - Covers AE6. Revoking admin through `RoleAssignments` makes the very next console request 403.
  - Covers AE2. A portal principal with no history row is 401 on `GET /api/v1/portal/profile`. After a portal sign-in it is admitted.
  - A portal principal with an applied grant whose tuple is gone gets 503, not 401.
  - Covers AE3. With the fake set to unavailable, guarded routes are 503 for console and portal tokens. Anonymous `GET /api/v1/shared/flags` still answers.
  - A verified token whose identity has no principal is 403 (console) or 401 (portal).
  - The route matrix passes with the new caller kind. A refused route writes no history row (`snapshotCore`).
- **Verification:** `pnpm --filter core-api test` passes, including `route-matrix.e2e.test.ts`.

### U9. Sign-in: record refused, grant portal user

- **Goal:** Refused console sign-ins create a principal, and portal sign-ins grant portal user or fail as unavailable.
- **Requirements:** R6, R9, R11, F3; KTD12.
- **Dependencies:** U7.
- **Files:** `apps/core-api/src/principals/principals.controller.ts`, `apps/core-api/src/principals/principals.service.ts`, tests beside them, `apps/core-api/test/e2e/auth.e2e.test.ts`.
- **Approach:** Move the console refusal after userinfo and `upsertFromLogin`. Then check console admin: 200, 403 or 503. For portal, after the upsert call `RoleAssignments.grant` with actor `system`, apply KTD12's single retry, and answer 503 when the role can't be confirmed. bff-core already maps these to accepted, refused and unavailable.
- **Test scenarios:**
  - Covers AE1. A console sign-in without admin is 403, and the principal exists afterwards with `consoleSignedInAt` set.
  - A console sign-in with admin is 200.
  - With OpenFGA unavailable, a console sign-in is 503 and the principal is still upserted.
  - First portal sign-in: 200, one `system` grant row.
  - Second portal sign-in: 200, no new row.
  - Covers AE7. With OpenFGA unavailable, a portal sign-in is 503.
  - Two concurrent first portal sign-ins: both 200 and exactly one row.
- **Verification:** `pnpm --filter core-api test` passes.

### U10. Console API: admins, history, person

- **Goal:** Admins can list, grant and revoke console admin, and read role history and a person's roles, through core-api.
- **Requirements:** R7, R8, R17, R18, R20, F2; KTD10, KTD13.
- **Dependencies:** U8.
- **Files:** `apps/core-api/src/authz/admins.console.controller.ts`, `apps/core-api/src/authz/role-history.console.controller.ts`, `apps/core-api/src/authz/authz.schemas.ts`, `apps/core-api/src/principals/people.console.controller.ts`, `apps/core-api/src/principals/principals.schemas.ts`, `apps/core-api/src/app.module.ts`, `apps/core-api/test/e2e/route-matrix.ts`, `docs/access-control.md`.
- **Approach:** Follow `feature-flags.console.controller.ts` for decorators, inline zod, OpenAPI response schemas and `ConsoleGuard`. The actor comes from the caller's principal with a name snapshot (`feature-flag-records.ts` `actorOf`). Refusals throw Nest exceptions whose body carries `reason`. Add each route to the matrix and `docs/access-control.md` in the same order. Every new route is Console-guarded, so `:principalId` stays within the BOLA note's console-admin category.
- **Test scenarios:**
  - `GET /admins` lists current admins with names, paged and sorted, with a unique tiebreak.
  - `PUT` with a reason grants and answers `changed: true` with the event. Repeating it answers `changed: false`.
  - `PUT` to a principal who never signed in to the console is 409 `not-console-principal`. An unknown id is 404. A blank reason is 400.
  - Covers AE4. `DELETE` on yourself is 403 `self-revoke`. On the last admin it is 403 `last-admin`. Neither writes a row.
  - `role-history`: cursor paging and the `principalId` filter. It includes system and bootstrap actors.
  - `people/:principalId` returns details and roles. With OpenFGA unavailable it returns details with roles marked unavailable.
- **Verification:** `pnpm --filter core-api test` passes, including the route matrix and its access-control table check.

### U11. Bootstrap command and local compose command

- **Goal:** An operator can grant the first admin from inside the core-api pod, and a developer can do the same locally with one command.
- **Requirements:** R10, R13, R21, F1; KTD14.
- **Dependencies:** U7.
- **Files:** `apps/core-api/src/grant-admin.ts`, `apps/core-api/src/commands/command.module.ts`, `apps/core-api/src/grant-admin.test.ts`, `scripts/dev-grant-admin.sh`, `package.json` (root script).
- **Approach:** Parse arguments with `node:util` `parseArgs`. `--list` prints console principals with name, email, last console sign-in and whether they hold admin. A grant needs `--email`, `--operator` and `--reason`. It prints "no change" when the person is already an admin and warns when other admins exist. The dev script runs it through `docker compose exec core-api`. It defaults `--operator` to `local` and `--reason` to "local development", and with no `--email` it picks the only console principal, refusing when there are several.
- **Test scenarios:**
  - Missing `--operator`, `--reason` or `--email` → exit 2 with usage, nothing written.
  - An email matching no console principal, or several → exit 1, nothing written.
  - Valid run → one `applied` row with actor kind `bootstrap`, actor name the operator's username, and the reason; exit 0.
  - Already admin → exit 0, "no change", no row.
  - OpenFGA unavailable → exit 1, and no row left `applied`.
- **Verification:** `pnpm --filter core-api test` passes. Locally, `scripts/dev-grant-admin.sh` after a refused console sign-in admits the developer on the next sign-in.

### U12. console-web: 403 reasons, admin, history and person pages

- **Goal:** Admins manage admins and read history in the console, and refusals behave as R9 says.
- **Requirements:** R7, R8, R9, R17, R18, F2; KTD10.
- **Dependencies:** U10.
- **Files:** `apps/console-web/src/api/http.ts`, `apps/console-web/src/api/use-refusal-redirects.ts`, `apps/console-web/src/api/admins.ts`, `apps/console-web/src/api/role-history.ts`, `apps/console-web/src/api/people.ts`, `apps/console-web/src/routes/_app/admins.tsx`, `apps/console-web/src/routes/_app/role-history.tsx`, `apps/console-web/src/routes/_app/people.$principalId.tsx`, `apps/console-web/src/components/admins/`, `apps/console-web/src/components/role-history/`, `apps/console-web/src/components/app-shell/nav-items.ts`, `apps/console-web/src/routes/not-authorized.tsx`, `apps/console-web/src/test-support/`.
- **Approach:**
  - `http.ts` reads `reason` from a Nest-shaped 403 per KTD10, and the new `forbidden` kind carries its reason.
  - The admin page is a numbered `DataTable` with grant (people search from `components/feature-flags/people-search.tsx`, reason dialog) and revoke (reason dialog). Rows link to the person page through `getRowHref`.
  - Dialog outcomes: the form requires a non-blank reason before submit and disables submit while pending. `change-in-progress` says another change is in progress and keeps the dialog open with the reason; `not-console-principal`, `self-revoke` and `last-admin` show their message in place; a revoke with `changed: false` says the person isn't an admin.
  - The history page is a cursor `DataTable` like `components/feature-flags/history-table.tsx`, with pending rows marked unconfirmed.
  - The person page shows details, roles (or "roles unavailable") and the history filtered to them.
  - Widen the `NavItem.to` union and add both pages to the nav and palette.
  - Rewrite the `/not-authorized` copy for both arrivals, a refused sign-in and an admin revoked mid-session: the account doesn't currently have console access, a refused sign-in was recorded, and a console admin can grant access. Sign out works with or without a live session.
- **Test scenarios:**
  - `http.ts`: 403 `console-admin-required` → `not-authorized`; 403 `self-revoke` → `forbidden` with its reason; 403 with no reason → `forbidden`.
  - Covers AE6. A `not-authorized` answer from any data call navigates to `/not-authorized`.
  - Covers AE4. Revoking yourself shows an inline "not authorized" message and stays on the page.
  - A 409 `change-in-progress` keeps the dialog open with the reason and shows the retry message.
  - `/not-authorized` renders correctly for a revoked admin who still has a session, and Sign out works there.
  - A grant with a reason adds the admin to the list and shows a success notice. `changed: false` shows "already an admin", not success.
  - A 503 shows the retryable "authorization unavailable" state, and the session stays.
  - History: older/newer paging writes the URL search with the prefix; a pending row shows "unconfirmed".
  - Person page renders details when roles are unavailable.
  - Nav and palette list both new pages.
- **Verification:** `pnpm --filter console-web test` and `pnpm --filter console-web typecheck` pass.

### U13. Reconciliation command

- **Goal:** An operator can compare OpenFGA's tuples with the history and see every difference.
- **Requirements:** R16; KTD14.
- **Dependencies:** U7.
- **Files:** `apps/core-api/src/authz-reconcile.ts`, `apps/core-api/src/authz/reconcile.ts`, `apps/core-api/src/authz/reconcile.test.ts`.
- **Approach:** For each role object, page through OpenFGA's tuples and compare them with the latest applied row per subject. Report tuples with no applied grant, applied grants whose tuple is missing, and pending rows. The command is read-only. Exit 0 when clean and 1 when there are differences.
- **Test scenarios:**
  - Matching tuples and history → exit 0, empty report.
  - A tuple with no row, a granted row with no tuple, and a pending row → each listed once, exit 1.
  - A grant followed by a revoke with no tuple counts as clean.
  - More than one page of tuples is read in full.
- **Verification:** `pnpm --filter core-api test` passes.

### U14. CI: model tests and real-OpenFGA suite

- **Goal:** Every PR runs the model tests and core-api's OpenFGA suite against a real OpenFGA.
- **Requirements:** R2; KTD15.
- **Dependencies:** U2, U6, U7.
- **Files:** `.github/workflows/analysis.yml`, `apps/core-api/vitest.openfga.config.ts`, `apps/core-api/test/openfga/`, `apps/core-api/package.json` (`test:openfga`).
- **Approach:** Add an `authz` job with a Postgres service for the lock tests. A job step starts OpenFGA with `docker run -d` and the `run` command (memory engine, preshared test key), since a service container can't set a command, and waits for `/healthz`. The job runs `fga model test` from the `openfga/cli` image, then `pnpm --filter core-api test:openfga`. Pin both images by tag and digest. Locally, `test:openfga` starts the same kind of throwaway OpenFGA bound to `127.0.0.1` and sets `OPENFGA_TEST_URL`, so it never touches compose's development store. Add `test/openfga/**` to the `exclude` of core-api's `vitest.config.ts`.
- **Test scenarios:** Test expectation: none -- this unit wires CI and a config; its suites are specified in U6 and U7.
- **Verification:** The `authz` job passes on the PR. Breaking a model test or the wrapper fails it.

### U15. Docs, ADR and cutover runbook

- **Goal:** The docs describe OpenFGA as the source of roles, and each environment can be cut over by following one runbook.
- **Requirements:** R19, R20.
- **Dependencies:** U10, U11.
- **Files:**
  - Docs: `docs/access-control.md`, `docs/privileged-access.md`, `docs/runbooks/access-review.md`, `docs/architecture.md`, `docs/asset-register.md`, `DEVELOPER.md`, `AGENTS.md`, `charts/README.md`, `charts/sdg/values.yaml` (comment).
  - Runbooks: `docs/runbooks/secrets-rotation.md`, `docs/runbooks/openfga-cutover.md`.
  - ADR: `docs/adr/0002-openfga-authorization.md`.
- **Approach:**
  - Replace every "`admin` client role" statement, and document `consoleSignedInAt`'s new meaning.
  - The access review lists bootstrap grants from the history (actor kind `bootstrap`); holder names stay in Jira, never in the repo. Each review also runs `authz-reconcile` in TEST and PROD, and a tuple with no applied history row is handled as an incident.
  - `docs/privileged-access.md` names the paths that can grant console admin outside the console: namespace edit or `OC_TOKEN` holders (the bootstrap via `oc exec`, with a self-declared operator), readers of the `<role>/openfga` Vault secret (port-forward with the key), and the Postgres superuser (the `openfga` database).
  - Secrets rotation covers the `openfga` key with two-key rotation.
  - The cutover runbook covers each environment in order (PR, TEST, PROD):
    - Create the Vault secret.
    - Check Postgres free space and resize if needed.
    - Deploy.
    - Bootstrap with `--list`, then `--email`; in TEST, existing admins already have principals.
    - Re-grant admins from the console.
    - Run `authz-reconcile`.
    - Accept the release, then remove the Keycloak role.
    - Notes: the expected 401 and 403 log burst; PROD's portal half is a no-op while maintenance mode is on; rollback holds only until the Keycloak role is removed.
  - `AGENTS.md` gains one OpenFGA bullet (KTD4, KTD7, KTD9 in a sentence each) and updates the console-api line.
- **Test scenarios:** Test expectation: none -- documentation; the access-control table is checked by U10's route matrix.
- **Verification:** `pnpm format:check` passes. A search for `admin` client role across `docs/`, `AGENTS.md`, `DEVELOPER.md` and `apps/console-web/src` finds no stale claim.

---

## Verification Contract

| Gate            | Command                                                                         | Proves                                                                                                         |
| --------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Lint and format | `pnpm lint`, `pnpm format:check`                                                | No oxlint warnings; oxfmt clean                                                                                |
| Types           | `pnpm typecheck`                                                                | Every workspace compiles under strict mode                                                                     |
| Unit and e2e    | `pnpm test:all` (or `pnpm test` through turbo)                                  | Guards, sign-in, admin API, route matrix with the access-control table, console-web pages, database migrations |
| Real OpenFGA    | `pnpm --filter core-api test:openfga` (starts a throwaway OpenFGA)              | Wrapper, setup, history protocol and concurrency against real OpenFGA and Postgres                             |
| Model           | `fga model test --tests apps/core-api/authz/model.fga.yaml` (via `openfga/cli`) | The model grants exactly what the tests assert                                                                 |
| Charts          | `pnpm test:charts`                                                              | helm-unittest, lint and kubeconform, including NetworkPolicy policy types                                      |
| Local stack     | `scripts/compose-smoke.sh`                                                      | OpenFGA healthy, key required, not exposed; core-api starts after setup                                        |
| Images          | `scripts/images-smoke.sh`                                                       | core-api image still drops all capabilities and holds no `.env`                                                |
| Manual, local   | Refused console sign-in → `scripts/dev-grant-admin.sh` → sign in again          | F1 end to end                                                                                                  |
| Manual, PR env  | Follow `docs/runbooks/openfga-cutover.md` on the PR environment                 | R19 runbook works before TEST                                                                                  |

Deploying to TEST or PROD is a person's decision and is not part of verification.

---

## Definition of Done

- Every unit's Verification holds, and every gate in the Verification Contract passes.
- AE1 through AE8 are each asserted by at least one named test.
- No code reads the Keycloak `admin` client role. `ADMIN_ROLE` and `isAdmin` are gone.
- No route grants a role without a console admin caller. The only other grant paths are sign-in (portal user, actor `system`) and the bootstrap command.
- Every new core-api route has a route-matrix entry and an access-control row, in the same order.
- No secret, key or holder name is committed. The compose dev key is marked local-only.
- New source files are at most 300 lines and functions at most 50 lines.
- Code from abandoned approaches, temporary logging and stray fixtures are removed from the diff.
- Every `UNVERIFIED` item in Open Questions is resolved, with its finding recorded in the unit or doc it affected.
