# Access control: identities, roles and the route authorization matrix

Who can call what in SDG, and how that is enforced and checked. Covers ISRA PR.AC-1 (identities and credentials are
issued, managed, verified, revoked and audited) and PR.AC-4 (access permissions are managed with least privilege and
separation of duties) (SDG-761). Who holds the privileged roles, and how that access is granted and revoked, is in
[`privileged-access.md`](./privileged-access.md); the quarterly review of it is the
[access review runbook](./runbooks/access-review.md).

This document describes roles, never people. The people who hold each role are listed in the system that grants the
role and recorded at each review in Jira, not in this repository.

## Identities and credentials (PR.AC-1)

Every identity comes from BC Gov SSO (Keycloak, `loginproxy.gov.bc.ca`, standard realm). SDG issues no passwords and
keeps no credential store of its own.

| Caller                           | Identity provider (through BC Gov SSO) | Keycloak client                                 | How it signs in                                                                                    |
| :------------------------------- | :------------------------------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| Resident (portal user)           | BC Services Card                       | `KEYCLOAK_CLIENT_ID` (confidential)             | portal-api's authorization-code flow with PKCE, state and nonce                                    |
| Government staff (console user)  | IDIR                                   | `KEYCLOAK_CONSOLE_CLIENT_ID` (confidential)     | console-api's authorization-code flow, as above                                                    |
| Console admin                    | IDIR                                   | as above, holding console admin                 | as above; a staff sign-in is refused (`/not-authorized`) unless `self_service` is enabled for them |
| Partner system (service account) | None: a Keycloak client of its own     | The partner's client, registered in the console | Client-credentials grant; calls the gateway with the token as `Bearer`                             |

### Token checks

core-api verifies every token it receives (`packages/auth/src/jwt-verifier.ts`, `apps/core-api/src/auth/principal.resolver.ts`):

- **Signature** against the issuer's JWKS, found through OIDC discovery of `KEYCLOAK_ISSUER_URL`. Asymmetric algorithms
  only (RS, PS and ES families); `none` and HMAC algorithms are refused.
- **`iss`** must be the configured issuer; **`exp`** and **`nbf`** are checked with 30 seconds of clock tolerance.
- **Audience:** the token must be classifiable. A token with a `client_id` claim, or a `service-account-` username, is a
  service account (checked first, so a service-account token from the portal client is never taken for a resident).
  Otherwise its `azp` must be the portal or the console client. Anything else is 401.
- **Roles are not in the token.** No Keycloak client role is read; [roles](#roles-in-sdg-and-openfga) are held in
  SDG's tables and checked in OpenFGA per request after the token passes.
- A missing or malformed `Authorization` header, or a token that fails any check, is 401. Keycloak's keys being out of
  reach is 503, never an accept.

### Sessions and tokens in the browser

The BFFs (portal-api, console-api, on `@repo/bff-core`) keep the tokens server side; the browser holds only a signed
session id (`portal.sid` or `console.sid`: `HttpOnly`, `Secure`, `SameSite=Lax`). Stored sessions are encrypted
([data-at-rest](./data-at-rest.md#session-tokens)). Keycloak's refresh-token lifespan (30 minutes on gold) is the idle
limit; a session lasts at most 8 hours. Sign-out ends the Keycloak session too. Every non-GET request to a BFF must carry
the BFF's own `Origin`, or it is 403 before any handler runs (`packages/bff-core/src/origin/origin.guard.ts`).

### Revoking access

- **Resident or staff member:** disabling the account at its identity provider or removing the client role in BC Gov
  SSO stops the next sign-in; an existing session ends at its next token refresh (within the refresh-token lifespan).
- **Console admin:** another console admin revokes it on the person's page (opened from the console's Users page),
  with a reason. core-api asks OpenFGA on every console call, so it takes effect on the person's next request once
  OpenFGA has it (at once, or from the sync job within 5 minutes; until then the console shows it as pending), without
  waiting for the token to expire. Nobody can revoke their own admin or the last one, so the console always keeps an
  admin.
- **Console staff:** a console admin turns `self_service` off for them (or for everyone); the next request is refused.
- **Workspace member:** a workspace admin removes them, or they leave; the last admin can't be removed or leave.
- **Partner system:** disabling or deleting it in the console's service-account registry. The gateway guard reads the
  registry, uncached, on every request, so the next call is refused even with an unexpired token.

## Roles in SDG and OpenFGA

SDG's own roles are held in SDG's tables in the `core` schema and pushed to OpenFGA, which only core-api (and its sync
job) reaches and which answers every access check ([ADR 0002 and its amendment](./adr/0002-openfga-authorization.md)).
`core.principal_roles` holds the global roles and `core.workspace_members` one role per person per workspace. The model
is `apps/core-api/authz/` (tested by `model.fga.yaml`); each person is `user:<principalId>`, never an email or IDIR
name.

| Role             | Tuple                   | Who holds it                                            | Granted by                                                                                                                                |
| :--------------- | :---------------------- | :------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------- |
| Console admin    | `console:sdg#admin`     | Government staff who run the console (platform admins)  | A console admin on the person's page (from Users), with a reason; an environment's first admin by `grant-admin`                           |
| Console staff    | `console:sdg#staff`     | Every IDIR user who has signed in to the console        | core-api at each console sign-in, unless already held, with actor `system`; it lets them in only while `self_service` is enabled for them |
| Portal user      | `portal:sdg#user`       | Every resident who has signed in since the role existed | core-api at the resident's first sign-in, with actor `system`                                                                             |
| Workspace admin  | `workspace:<id>#admin`  | Members who manage a workspace and publish its services | A console admin naming the first admin when creating the workspace; then the workspace's admins on its Members page                       |
| Workspace editor | `workspace:<id>#editor` | Members who write the workspace's services              | The workspace's admins on its Members page                                                                                                |
| Workspace viewer | `workspace:<id>#viewer` | Members who can open the workspace                      | As above (the default role when adding a member)                                                                                          |

A person holds at most one role per workspace; admin includes editor and editor includes viewer. Console admins act as
admin of every workspace (`workspace:<id>#platform@console:sdg`, `admin from platform`) without being in its member
list, and don't count toward its last admin. An archived workspace has an `archived` tuple: its members keep their
roles but can't open it, and console admins can read it (`can_view_archived`). It is read-only from
`workspaces.status`, read under the workspace's lock, even before OpenFGA has the tuple: an edit or any membership
change (leaving included) is 403 `workspace-archived`, and only Restore applies. Workspace roles go only to people who
have signed in to the console. A console admin needs no staff role, so when their console staff grant can't be
confirmed at sign-in they still sign in (the sync job pushes the saved grant); anyone else is 503.

- **Only these grant a role.** No route grants console admin without a console admin caller, or a workspace role without
  a console admin or that workspace's admin. `grant-admin` (`dist/grant-admin.js` in the core-api image) runs in a
  core-api pod through `oc exec`, records actor kind `bootstrap` with the operator's IDIR username and a reason, and
  grants only to someone who has signed in to the console at least once ([cutover runbook](./runbooks/openfga-cutover.md)).
  Nobody is granted before they have signed in. The sync job writes only what the tables already hold.
- **Saved first, then pushed.** Every grant and revoke is decided from the tables under an advisory lock (no
  self-revoke of console admin, no revoking the last console admin or a workspace's last admin, and the person making
  it must hold the needed role in the tables), then saves the role row and a row in `core.role_assignment_events` (who,
  which role, actor, reason, time) in one transaction, then pushes the person's current roles on that object to
  OpenFGA. A history row is `applied` once OpenFGA has it, and `failed` when the push didn't land: the change is saved in
  SDG but not yet in OpenFGA, and the console shows it as unconfirmed (access pending, or removal pending with the old
  access kept) until the sync job pushes it. A push whose outcome is unknown stays `pending` until it is settled from
  what OpenFGA holds once it is 30 seconds old. Rows that were `failed` before migration 0005, when `failed` meant the
  change never happened, are `abandoned`: kept, never shown or pushed. A change that can't be saved is not made. Granting a role already held,
  or revoking one not held, changes nothing and writes no row. The history rows have no foreign keys, so they outlive
  deleted principals. The console's Role History page, each person's page and a workspace's Activity show them.
- **Sync job.** Two core-api CronJobs run `dist/authz-reconcile.js --repair`. Every 5 minutes, with `--pending-only`,
  it pushes pending rows (removals first). Every hour it does that and then fixes drift between OpenFGA and the tables.
  Both record what they changed with actor `system`, and both take each change's lock, so they can overlap.
  Without `--repair` the command only compares and reports; the [access review](./runbooks/access-review.md) runs it in
  TEST and PROD.
- **Cutover.** Console admin and portal user were held in OpenFGA before the tables. Until an environment's
  `dist/authz-copy.js` has copied them and recorded the role in `core.authz_cutover`, OpenFGA still decides who holds
  them and the sync job removes none of their tuples ([table cutover](./runbooks/openfga-cutover.md#table-cutover-sdg-809)).
- **Fail closed.** When OpenFGA can't answer, a request that needs a role is 503, and a sign-in creates no session.
- **`consoleSignedInAt`** (on each identity) records every console sign-in, refused ones included, so a refused person
  can be found and granted. It does not mean the person is an admin.

## Roles

core-api classifies each verified caller (`apps/core-api/src/auth/caller.ts`) and authorizes by audience: every
controller has one guard, set on the class, so no route is left unguarded by omission.

| Caller kind (column below) | Who                                                                                   |
| :------------------------- | :------------------------------------------------------------------------------------ |
| **Anon**                   | No `Authorization` header                                                             |
| **Portal**                 | A portal-client person token                                                          |
| **Console**                | A console user holding no console role                                                |
| **Staff**                  | A console user holding console staff, with `self_service` enabled for them            |
| **Staff off**              | A console user holding console staff, with `self_service` off or not enabled for them |
| **Admin**                  | A console user holding console admin                                                  |
| **SA**                     | A service-account token whose client is registered and enabled                        |
| **SA off**                 | A service-account token whose client is unregistered or disabled                      |

| Guard                  | File                                                                                                            | Admits                                 |
| :--------------------- | :-------------------------------------------------------------------------------------------------------------- | :------------------------------------- |
| `PortalGuard`          | `apps/core-api/src/auth/audience.guards.ts`                                                                     | Portal                                 |
| `ConsoleGuard`         | as above (the console gate, `apps/core-api/src/auth/console-gate.ts`)                                           | Staff, Admin                           |
| `PlatformGuard`        | as above                                                                                                        | Admin                                  |
| `SharedGuard`          | as above                                                                                                        | Portal, Staff, Admin                   |
| `OptionalSharedGuard`  | as above                                                                                                        | Anon, and whoever `SharedGuard` admits |
| `InternalGuard`        | as above (sign-in grants portal user, or console staff and then applies the console gate, in the login handler) | Portal, Staff, Admin                   |
| `WorkspaceViewGuard`   | `apps/core-api/src/workspaces/workspace.guard.ts` (the console gate, then `can_view` on the path's workspace)   | Ws viewer, Ws editor, Ws admin, Admin  |
| `WorkspaceEditGuard`   | as above (the console gate, then `can_edit`, and the caller's own active editor or admin row)                   | Ws editor, Ws admin, Admin             |
| `WorkspaceManageGuard` | as above (the console gate, then `can_manage`, and the caller's own active admin row)                           | Ws admin, Admin                        |
| `GatewayGuard`         | `apps/core-api/src/registry/gateway.guard.ts`                                                                   | SA                                     |

After the audience check, a guard that needs a role looks up the caller's principal and asks OpenFGA. A portal token
needs portal user (`apps/core-api/src/auth/role-access.ts`). A console token goes through the console gate
(`apps/core-api/src/auth/console-gate.ts`): console admins pass; console staff pass only while the `self_service` flag
is enabled for them; `PlatformGuard`, on every admin route, passes console admins only. A token with no principal
lacks every role. The answer sets the status:

- **Console caller holding no console role:** 403 with reason `console-admin-required`.
- **Console staff while `self_service` is off:** 403 with reason `console-closed`; **on, but not enabled for them**
  (rollout and overrides): 403 with reason `self-service-not-enabled`. Console admins never reach the flag. A flag
  change reaches every replica within the flag cache's 30 seconds.
- **Console staff on an admin route:** 403 with reason `platform-admin-required`, whatever the flag says.
- These three console reasons send console-web to `/not-authorized`; `platform-admin-required`, and any other 403 (for
  example `self-revoke` or `last-admin` on a person's page), means "not authorized for this action" and is shown in
  place.
- **Portal caller without portal user:** 401 when the person has no applied portal-user grant in the history (their
  session predates the role), so portal-web sends them through sign-in, which grants it; 503 otherwise, so a resident is
  sent back at most once.
- **OpenFGA unavailable:** 503.

## Route authorization matrix (PR.AC-4)

### core-api

core-api is reachable only from portal-api, console-api and gateway-api (its NetworkPolicy,
`charts/core-api/templates/networkpolicy.yaml`); the edge never routes to it. "Reached through" is the forwarder that
passes the route on from the edge; `/internal/*` and `/healthz/*` are never forwarded. ✅: the guard admits the caller
and the handler answers. Any token that fails verification is 401, and Keycloak being unreachable is 503, on every row.
Portal holds portal user and Admin console admin in OpenFGA; "Portal, no role" is a resident who signed in before portal
user existed, Console a console user holding no console role, and Staff and Staff off console staff with `self_service`
enabled or not for them. The Ws columns are staff with `self_service` enabled, on the workspace in the path: Ws none
holds no role in it, Ws viewer, Ws editor and Ws admin hold that role, Ws other admin is admin of another workspace
only, and Ws admin off is its admin with `self_service` not enabled for them. OpenFGA being unreachable is 503 wherever
a role is checked.

This table is checked against the tests' matrix (`apps/core-api/test/e2e/route-matrix.ts`): keep one row per method
and path, in the same order.

| Route                                                                                 | Guard           | Reached through         | Anon | Portal | Portal, no role | Console | Staff | Staff off | Admin | SA  | SA off | Ws none | Ws viewer | Ws editor | Ws admin | Ws other admin | Ws admin off |
| :------------------------------------------------------------------------------------ | :-------------- | :---------------------- | :--: | :----: | :-------------: | :-----: | :---: | :-------: | :---: | :-: | :----: | :-----: | :-------: | :-------: | :------: | :------------: | :----------: |
| `GET /api/v1/shared/flags`                                                            | OptionalShared  | Portal BFF, Console BFF |  ✅  |   ✅   |       401       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/shared/hello-world`                                                      | OptionalShared  | Portal BFF, Console BFF |  ✅  |   ✅   |       401       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/shared/services`                                                         | OptionalShared  | Portal BFF, Console BFF |  ✅  |   ✅   |       401       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/shared/services/:serviceId`                                              | OptionalShared  | Portal BFF, Console BFF |  ✅  |   ✅   |       401       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/shared/me`                                                               | Shared          | Portal BFF, Console BFF | 401  |   ✅   |       401       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/portal/profile`                                                          | Portal          | Portal BFF              | 401  |   ✅   |       401       |   403   |  403  |    403    |  403  | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/feature-flags`                                                   | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/feature-flags`                                                  | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/feature-flags/:key`                                              | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `PATCH /api/v1/console/feature-flags/:key`                                            | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `DELETE /api/v1/console/feature-flags/:key`                                           | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/feature-flag-history`                                            | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `PUT /api/v1/console/feature-flags/:key/overrides/:principalId`                       | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `DELETE /api/v1/console/feature-flags/:key/overrides/:principalId`                    | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/people`                                                          | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/people/search`                                                  | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/people/:principalId`                                             | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/admins`                                                          | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `PUT /api/v1/console/admins/:principalId`                                             | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `DELETE /api/v1/console/admins/:principalId`                                          | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/role-history`                                                    | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/workspaces`                                                      | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/workspaces`                                                     | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId`                                         | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `PATCH /api/v1/console/workspaces/:workspaceId`                                       | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/archive`                                | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/restore`                                | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/activity`                                | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/members`                                 | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/members`                                | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/members/people`                         | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `PUT /api/v1/console/workspaces/:workspaceId/members/:principalId`                    | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `DELETE /api/v1/console/workspaces/:workspaceId/members/:principalId`                 | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/services`                                | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services`                               | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/services/:serviceId`                     | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `DELETE /api/v1/console/workspaces/:workspaceId/services/:serviceId`                  | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft`              | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `PUT /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft`               | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `DELETE /api/v1/console/workspaces/:workspaceId/services/:serviceId/draft`            | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/submit`             | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/withdraw`           | WorkspaceEdit   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/return`             | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/publish`            | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/republish`          | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/unpublish`          | WorkspaceManage | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/services/:serviceId/move`               | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/services/:serviceId/history`             | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `GET /api/v1/console/workspaces/:workspaceId/services/:serviceId/versions/:versionId` | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `POST /api/v1/console/workspaces/:workspaceId/members/leave`                          | WorkspaceView   | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    ✅     |    ✅     |    ✅    |      403       |     403      |
| `GET /api/v1/console/dashboard`                                                       | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/me/workspaces`                                                   | Console         | Console BFF             | 401  |  403   |       403       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/console/code-lists`                                                      | Console         | Console BFF             | 401  |  403   |       403       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/console/organizations`                                                   | Console         | Console BFF             | 401  |  403   |       403       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `POST /api/v1/console/organizations`                                                  | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/organizations/:organizationId`                                   | Console         | Console BFF             | 401  |  403   |       403       |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `PATCH /api/v1/console/organizations/:organizationId`                                 | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/organizations/:organizationId/retire`                           | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/organizations/:organizationId/restore`                          | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/service-clients`                                                 | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/service-clients`                                                | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /api/v1/console/service-clients/history`                                         | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/service-clients/:clientId/disable`                              | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /api/v1/console/service-clients/:clientId/enable`                               | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `DELETE /api/v1/console/service-clients/:clientId`                                    | Platform        | Console BFF             | 401  |  403   |       403       |   403   |  403  |    403    |  ✅   | 403 |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `POST /internal/principals/login`                                                     | Internal        | None                    | 401  |   ✅   |       ✅        |   403   |  ✅   |    403    |  ✅   | 403 |  403   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |     403      |
| `GET /api/v1/gateway/me`                                                              | Gateway         | Gateway                 | 401  |  403   |       403       |   403   |  403  |    403    |  403  | ✅  |  403   |   403   |    403    |    403    |   403    |      403       |     403      |
| `GET /healthz/live`                                                                   | None            | None                    |  ✅  |   ✅   |       ✅        |   ✅    |  ✅   |    ✅     |  ✅   | ✅  |   ✅   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |      ✅      |
| `GET /healthz/ready`                                                                  | None            | None                    |  ✅  |   ✅   |       ✅        |   ✅    |  ✅   |    ✅     |  ✅   | ✅  |   ✅   |   ✅    |    ✅     |    ✅     |    ✅    |       ✅       |      ✅      |

Health and `/metrics` (middleware, not a route) carry no data beyond liveness and counters and are reachable only
inside the namespace (probes, and Alloy when observability is on). Swagger UI (`/api/docs`) exists only outside production.

**Object-level authorization (BOLA/IDOR).** Routes that take a workspace id (`:workspaceId`) behind `WorkspaceView`,
`WorkspaceEdit` or `WorkspaceManage` run the console gate, then check `can_view`, `can_edit` or `can_manage` in
OpenFGA on exactly the workspace in the path, so a member or admin of one workspace can do nothing in another (403 `workspace-not-member`); an archived
workspace refuses its members (403 `workspace-archived`), and an editor or admin whose own removal is pending can
no longer edit or manage it (403 `workspace-role-insufficient`). The member routes read and change only the
memberships of the workspace in the path (`:principalId` names a member of it; leaving removes the caller's own), and their people
search returns only people who have signed in to the console, never residents. The service routes find `:serviceId` only
in the workspace of the path, and `:versionId` only on that service, so one from another workspace is a 404 like one
that doesn't exist; naming a never-published service as a related one gets the same refusal as an unknown id. Only
console admins move a service, and only out of the workspace in the path into another active one. Console admins act as admin on every
workspace, and read an archived one read-only. Workspace and principal ids are lowercased as they are parsed, so an
id in another case names the same lock, rows and tuples. The other routes that take an object id (`:key`, `:principalId`,
`:clientId`, and `:workspaceId` behind `Platform`) are console-admin routes, where console admins manage every object
by design. Organizations (`:organizationId`) are shared by every workspace: all console staff read them, to name them on
services, and only console admins change them. Resident-facing routes (`/api/v1/portal/*`, `/api/v1/shared/*`) take no
object id: each answers for the caller's own principal, found from the token. The exception is
`GET /api/v1/shared/services/:serviceId`, which answers everyone alike, signed in or not: it and the list of services
send only the current version of services that are published now, never drafts, review state, comments, history or
staff names, and a service that isn't published gets the same 404 as an id that doesn't exist.

### The BFFs (portal and console hosts)

portal-api and console-api forward `/api/v<N>/<audience>/…` to core-api with the session's access token, and only their
own audiences plus `shared` (`packages/bff-core/src/forward/bff-forward.controller.ts`, `packages/server-core/src/forwarding/`).

| Request                                                | portal-api (portal host)                                                                                             | console-api (console host)                                                      |
| :----------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| `/api/v1/portal/*`                                     | Forwarded; 401 without a session                                                                                     | 404                                                                             |
| `/api/v1/console/*`                                    | 404                                                                                                                  | Forwarded; 401 without a session                                                |
| `/api/v1/shared/*`                                     | Forwarded; `flags` and `hello-world` GETs also anonymously; `services` GETs always without a token, signed in or not | Forwarded; 401 without a session                                                |
| `/api/v1/gateway/*`, `/api/internal/*`, any other path | 404 (never forwarded)                                                                                                | 404                                                                             |
| `GET /api/auth/login`, `/callback`                     | Open (starts and finishes sign-in; 503 when portal user can't be confirmed)                                          | Open; a sign-in without console admin is refused, 503 when OpenFGA can't answer |
| `GET /api/auth/me`                                     | 401 without a session                                                                                                | as portal                                                                       |
| `POST /api/auth/logout`, `/keep-alive`                 | 403 without the app's `Origin`; keep-alive 401 without a session                                                     | as portal                                                                       |
| Any non-GET, non-HEAD request                          | 403 without the app's own `Origin`                                                                                   | as portal                                                                       |

A 401 from core-api to a forwarded call ends the BFF session, since the BFF sent a token it believed valid.

### gateway-api (gateway host)

gateway-api checks shape only and never calls core-api for a refusal
(`apps/gateway-api/src/forward/gateway-forward.controller.ts`): a path outside `/api/v<N>/gateway/*` is 404, any method
but GET is 405, and a missing or non-`Bearer` `Authorization` is 401. Everything else is forwarded with the caller's
token unchanged, and core-api's answer (the `GET /v1/gateway/me` row above) is relayed as is.

### The edge

The edge (`apps/portal-web/caddy`) routes by host and adds network-level refusals before any app sees the request:

| Host               | Refusal                                                                                        |
| :----------------- | :--------------------------------------------------------------------------------------------- |
| Console            | 403 to a caller outside `CONSOLE_ALLOWED_RANGES` (SDG-786), before console-web or console-api  |
| Portal and gateway | 503 to `/api*` while `MAINTENANCE_MODE=on` (SDG-785); the console host is never in maintenance |
| Gateway            | JSON 404 to anything outside `/api*`; health and metrics are never routed                      |
| Every host         | core-api, health and metrics endpoints are not routed                                          |

## How the matrix is checked

| Check                                                                                                                                                                                   | Where                                                                                               | Status                                                                                 |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| Each guard against each caller kind                                                                                                                                                     | `apps/core-api/src/auth/audience.guards.test.ts`                                                    | In place                                                                               |
| 401 and 403 through the real app, on probe routes                                                                                                                                       | `apps/core-api/test/e2e/auth.e2e.test.ts`                                                           | In place                                                                               |
| BFF audiences, Origin check, sessions                                                                                                                                                   | `packages/bff-core` tests                                                                           | In place                                                                               |
| gateway-api's 401, 404 and 405 without contacting core-api                                                                                                                              | `apps/gateway-api/test/e2e`                                                                         | In place                                                                               |
| Edge console ranges and maintenance mode                                                                                                                                                | `apps/portal-web/src/console-access.test.ts`, `maintenance-mode.test.ts`, `scripts/images-smoke.sh` | In place                                                                               |
| Every registered route (read from Express) is in the matrix, and every matrix entry is registered                                                                                       | `apps/core-api/test/e2e/route-matrix.e2e.test.ts` (SDG-761)                                         | In place                                                                               |
| Every route against every caller kind; refusals carry no data                                                                                                                           | as above (SDG-766)                                                                                  | In place                                                                               |
| Denied writes leave every `core` table unchanged                                                                                                                                        | as above (SDG-766)                                                                                  | In place                                                                               |
| Each route is forwarded only by the front door the matrix names                                                                                                                         | as above, with the forwarders' `classifyPath`                                                       | In place                                                                               |
| This document's core-api table equals the matrix                                                                                                                                        | as above                                                                                            | In place                                                                               |
| Trailing slash, casing, HEAD, unregistered methods; expired, not-yet-valid, wrong-issuer, tampered, `alg: none`, HMAC-signed and unknown-client tokens; an unregistered service account | `apps/core-api/test/e2e/route-variants.e2e.test.ts` (SDG-766)                                       | In place                                                                               |
| Two residents each get only their own `/shared/me` and `/portal/profile`, whatever id is sent in the query, headers, path or body                                                       | `apps/core-api/test/e2e/object-access.e2e.test.ts` (SDG-767)                                        | In place                                                                               |
| ZAP Access Control add-on with per-role authenticated contexts                                                                                                                          | Scheduled ZAP scan                                                                                  | Not planned: needs real BCSC and IDIR test accounts; covered by the matrix tests above |

The weekly ZAP full scan (`.github/workflows/scheduled.yml`) runs unauthenticated.

## Keeping it current

- **When a route is added or its guard changes:** add or change its entry in `apps/core-api/test/e2e/route-matrix.ts`
  and its row in the core-api table above, in the same PR. `route-matrix.e2e.test.ts` fails until both match the app.
- **When a role is added or changes:** change the model and its tests in `apps/core-api/authz/`, the
  [roles table](#roles-in-sdg-and-openfga) above and, for a privileged role, [`privileged-access.md`](./privileged-access.md).
- **Quarterly:** the [access review](./runbooks/access-review.md) checks who holds each privileged role.
