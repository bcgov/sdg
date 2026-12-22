---
title: Console Workspaces - Plan
type: feat
date: 2026-12-22
topic: console-workspaces
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Console Workspaces - Plan

## Goal Capsule

- **Objective:** Government staff can sign in to the console and work inside the workspaces they belong to, with an admin, editor or viewer role in each, so that services can later be owned by the team that runs them. Platform admins create and oversee every workspace from a separate Platform mode.
- **Means:** SDG's own tables become the source of truth for every role and membership, and each change is pushed to OpenFGA, which keeps answering access checks. The console adopts the workspace switcher and Platform mode from the design canvas "Console workspace switcher explorations".
- **Product authority:** This Product Contract. Services, submissions and suspension are not active scope. On product behavior the R-IDs win.
- **Stop conditions:** Stop and ask before changing a Product Contract requirement, before any production deploy, and before touching repository or organization settings (setup scripts run only without `--apply`). Stop if the cutover would change who holds console admin or portal user in any environment (R6).
- **Execution profile:** Deep, high-risk (authorization source of truth moves, a data migration of live roles, a new console role that widens who can sign in). Four phases (Planning Contract › Sequencing): the roles move (U1–U5) lands and is cut over before workspaces depend on it.
- **Who finishes:** `ce-work` or a developer implements and opens PRs. A person runs the cutover copy in each environment and decides when to turn `self_service` on.
- **Open blockers:** None.

---

## Product Contract

### Summary

Workspaces come to the console with admin, editor and viewer roles. Every IDIR user who signs in gets a console staff role, and the `self_service` flag decides whether staff get past the not-authorized page. To make that work on one pattern, every role SDG grants moves into SDG's own tables and is synced to OpenFGA, which still answers every access check.

### Problem Frame

The next object SDG manages is the service, today a fixed array in `apps/portal-web/src/api/services.json`. Services will be run by different ministry teams, so the console needs to know which staff work on which team's services and what each of them may do. Today it can't. The console has one role, console admin, and anyone without it is refused at sign-in, so the only people in the console are the few who run the whole platform.

OpenFGA became the authority for roles in the previous release (`docs/plans/2026-12-21-1507-feat-openfga-authorization-plan.md`, ADR 0002). Under that design the current holders of a role exist only as OpenFGA tuples. The console can't list, sort, page or join them like other data, and it can't keep workspace membership next to the workspace it belongs to. Membership of objects is about to become the bulk of SDG's authorization data, so where that data lives needs to change before it grows.

### Actors

- A1. Platform admin: an IDIR user holding console admin. Runs the platform and creates and oversees workspaces.
- A2. Staff member: any IDIR user who has signed in to the console. Holds console staff and, once added, a role in one or more workspaces.
- A3. Workspace admin: a staff member holding admin on a workspace. Manages that workspace's members and details.
- A4. Resident: a portal user. Affected only by the move of the portal user role (R6).
- A5. System: core-api acting on its own (the staff and portal user grants at sign-in, the OpenFGA sync).

### Key Decisions

- **SDG's tables are the source of truth for roles, and OpenFGA is kept in sync from them.** This reverses ADR 0002's rule that OpenFGA is the authority. Membership has to be listed, paged and joined in the console like other data. Governs R1, R2, R4, R5, R7. (session-settled: user-directed — chosen over OpenFGA holding membership with the app reading tuples, and over deriving current membership from role history: the application should be the source of truth, with relationships synced to OpenFGA.)
- **Every role moves in this release, not only workspace membership.** Governs R1, R6, R7. (session-settled: user-directed — chosen over keeping global roles OpenFGA-held with a documented boundary, and over moving them in a later release: one pattern from the start.)
- **Workspace roles are admin, editor and viewer, with no separate owner.** A workspace can have several admins. Governs R17, R18, R21. (session-settled: user-approved — chosen over a single transferable owner alongside the roles, as in the bcgov `workspaces.ts` schema: no transfer flow, and the last-admin rule covers the same need.)
- **Every IDIR sign-in gets console staff, and the `self_service` flag decides whether staff get in.** Governs R9, R10, R12. (session-settled: user-directed — chosen over letting in only admins and workspace members, and over keeping the console admin-only: a runtime flag can pilot with named staff and close the console to staff without a deploy.)
- **Turning `self_service` off locks out every staff member, workspace members included.** The flag's off state is already a kill switch that beats overrides. Governs R10. (session-settled: user-approved — chosen over letting workspace members in regardless of the flag: the flag stays the console's single switch for non-admins.)
- **Console admin counts as admin on every workspace.** Governs R19. (session-settled: user-approved — chosen over managing workspaces from Platform mode only, and over implicit read-only access: admins can open any workspace and rescue one.)
- **Only platform admins create workspaces.** Governs R14. (session-settled: user-approved — chosen over self-service creation by staff and over a request-and-approve queue: every workspace is approved by an admin.)
- **Workspaces are active or archived, with no hard delete.** Archiving never deletes rows, so future services and submissions are never cascade-deleted. Governs R15. (session-settled: user-approved — chosen over adding a permanent delete and over having no archive in this release.)
- **Members see Overview and Members, and workspace admins also see Settings. Services and Submissions wait for services.** Governs R27. (session-settled: user-approved — chosen over showing all five pages with placeholders and over a Members-only workspace.)
- **Editor grants nothing beyond viewer until services exist.** The role can be granted now, and services will inherit its edit permission. Governs R18. (session-settled: user-approved — chosen over letting editors change the workspace's details and over hiding the member list from viewers.)
- **Every workspace keeps at least one admin of its own.** Governs R21. (session-settled: user-approved — chosen over allowing zero admins and relying on platform admins: each active workspace has someone of its own in charge.)
- **The bcgov schema is the starting point, trimmed.** Drop `owner_user_id`, the nanoid `slug` and the `settings` jsonb. Add a description, an active/archived status, who created it, and a workspace events history. Keep roles out of the workspace row. Governs R13, R16. (session-settled: user-approved — chosen over copying `workspaces.ts` as is: no owner by R17, no public URL needing a short slug, and no settings to store yet.)
- **The design canvas sets layout, and the design system sets components and colours.** Governs R30. (session-settled: user-directed — chosen over reproducing the canvas's hand-built tables, cards and hex colours: use design system components and colours, keeping the sidebar as designed.)
- **A saved role change stands even if OpenFGA hasn't taken it yet, and the console is honest about which way it fails.** A pending grant fails closed and a pending removal fails open, so the console never shows a removal as done before it is. Governs R4. (session-settled: user-approved — chosen over showing every unsynced change as a generic "access pending": a removal that hasn't landed leaves access live.)

```mermaid
flowchart TB
  subgraph SDG["core schema (source of truth)"]
    G[Global roles: console admin, console staff, portal user]
    W[Workspace memberships: admin, editor, viewer]
    H[Role history]
    E[Workspace events]
  end
  C[Console and sign-in] -->|change + history row, together| SDG
  SDG -->|push on each change| F[(OpenFGA)]
  S[Sync job] -->|repairs drift from tables| F
  Guards[core-api guards] -->|check| F
```

### Requirements

**Roles held by SDG, synced to OpenFGA**

- R1. SDG's tables in the `core` schema are the source of truth for console admin, console staff, portal user, and workspace admin, editor and viewer.
- R2. Each role change saves the new state and its role-history row together, then pushes the change to OpenFGA. Nothing changes in OpenFGA that isn't saved first.
- R3. Guards keep deciding access by checking OpenFGA, and refuse when OpenFGA can't answer.
- R4. When the push to OpenFGA fails, the saved change stands and the console says so until OpenFGA matches: a grant shows as access pending, and a removal or demotion shows as removal pending with the person still holding their old access. A removed role stays as a revoked record until OpenFGA confirms, the sync job retries removals before grants, and planning sets an upper bound on how long a pending removal can last. Every role or membership change also requires the person making it to hold the needed role in SDG's tables, so someone whose removal is pending keeps their old read access but can't change roles.
- R5. A sync job brings OpenFGA in line with SDG's tables, adding and removing relationships as needed, and records what it changed.
- R6. At cutover, each environment's existing console admin and portal user holders are carried into SDG's tables, so nobody gains or loses access. Until that environment's copy is recorded as complete, with holder counts per role matching OpenFGA, the sync job (R5) removes nothing. After that it refuses a run that would remove more than a small threshold unless an operator forces it. Until the copy is recorded complete, sign-in grants (R9 and portal user), the console admin rules (R8) and the admin list keep reading who holds console admin and portal user from OpenFGA, as today. The copy can be re-run safely after the new code is live until it matches.
- R7. ADR 0002, `docs/access-control.md` and `docs/privileged-access.md` are amended to say SDG holds roles and OpenFGA answers checks. `docs/privileged-access.md` lists the core database login as a path that can grant console admin, adds console staff and workspace admin to its roles, and replaces "refused at sign-in" with the `self_service` rule (R10).
- R8. The console admin rules carry over unchanged: no self-revoke, no revoking the last console admin, and a reason on every console admin grant or revoke.

**Console entry**

- R9. Each IDIR sign-in to the console grants console staff, with actor `system`, unless the person already holds it.
- R10. A staff member who isn't a console admin is let in, at sign-in and on every console request, only while `self_service` is enabled for them, and is otherwise refused and sent to not-authorized. While the flag is on but not enabled for them, the page asks them to contact a console admin, who can add a per-person override. While the flag is off, it says the console isn't open to staff right now. Neither message names the flag. Console admins aren't affected by the flag.
- R11. Staff without console admin never see Platform mode and are refused by the admin-only pages and routes (Users, people, admins, feature flags, role history, service accounts).
- R12. A signed-in staff member with no active workspace sees a page asking them to have a workspace admin add them.

**Workspaces**

- R13. A workspace has a name (unique, ignoring case), a description, a status of active or archived, and who created it and when.
- R14. Only platform admins create a workspace, and they name its first workspace admin: anyone who has signed in to the console, themselves included. A name already taken (ignoring case) is a field error on Create and on Settings.
- R15. Platform admins archive and restore workspaces. An archived workspace keeps its members' roles, but no member can open it and it leaves their switcher. Archiving is pushed to OpenFGA like a role change, so guards refuse members without their roles being removed, and restoring lifts it. A platform admin can open an archived workspace read-only, with Restore as the only action.
- R16. Workspace events are recorded with who made them and when: created, renamed, description changed, archived, restored.

**Workspace roles**

- R17. A person holds at most one role in a workspace: admin, editor or viewer.
- R18. A viewer can open the workspace and see Overview and Members. An editor can do the same, and will edit services once they exist. A workspace admin can also add, change and remove members and edit the name and description. Every workspace action checks the caller's role on the workspace named in the request and reads or changes only that workspace, so an admin of one workspace can do nothing in another. The route authorization matrix adds caller kinds for staff with no role in the workspace, its viewer, editor and admin, and an admin of a different workspace, and `docs/access-control.md`'s object-level authorization paragraph is rewritten to match.
- R19. A console admin acts as admin on every workspace without appearing in its member list.
- R20. Workspace admins add only people who have signed in to the console, found by searching name or email. A search with no match says the person must sign in to the console once first; existing members are shown as members and can't be picked; the role is chosen in the add dialog and defaults to viewer.
- R21. The last admin of a workspace can't be removed or demoted and can't leave. Implicit platform admin doesn't count toward this.
- R32. Any member can leave a workspace with a "Leave workspace" action on the Members page, after a confirmation. Leaving is recorded in role history like a removal, and R21 refuses it for the last admin.
- R22. Workspace role changes appear in the console's Role History page and on each person's page.

**Console shell and pages**

- R23. The sidebar's top-left switcher shows the current workspace with the caller's effective role in it ("Admin (platform)" when a console admin acts through R19, even if they also hold a lower role there), lists their active workspaces under a search field, and still works when the sidebar is collapsed to the icon rail.
- R24. Platform admins see a Platform entry above the workspace list. In Platform mode the sidebar turns navy with a gold shield, and they leave it by picking a workspace.
- R25. Platform mode holds Dashboard, Users, Workspaces and the Settings group (Feature flags, Role history, Service accounts), which are today's admin pages under the new shell.
- R26. Platform › Workspaces lists every workspace with its admins, member count and status. Each workspace's detail page has Overview, Members and Activity tabs, plus Open workspace, Edit details and Archive or Restore.
- R27. Inside a workspace, members see Overview (name, description, member count, and an empty state saying services are coming) and Members. Workspace admins also see Settings, where they edit the name and description.
- R28. Activity on the platform detail page combines the workspace's events and its role changes. Members don't see Activity.
- R29. A platform admin with no workspaces lands in Platform › Dashboard, and an empty Workspaces page offers Create workspace.
- R33. Platform › Dashboard shows counts of active and archived workspaces and of console users, the most recent role changes from role history, and a Create workspace button.
- R30. New pages are built from `@repo/design-system` components wherever one fits (DataTable for every list, Card, Tabs, Button, Dialog, form fields). Text, button and surface colours come from BC design tokens, never hard-coded values. The sidebar keeps the design canvas's layout and states, including Platform mode's navy and gold, expressed through those tokens.
- R31. When a workspace page is refused because the workspace was archived, the person was removed, or their role no longer allows it, the console shows a "no access to this workspace" page naming which of those applies, with a link to their next workspace or the R12 page. A role change shows in the navigation on the next request.

### Key Flows

- F1. A staff member's first day
  - **Trigger:** An IDIR user signs in to the console for the first time.
  - **Actors:** A2, A3, A5
  - **Steps:** core-api records them and grants console staff. If `self_service` is enabled for them, they get in and, with no workspace yet, see the "ask to be added" page (R12). Otherwise they see the matching R10 refusal: contact a console admin while the flag is on, or the console isn't open to staff while it is off. A workspace admin finds them by name and adds them as an editor. On their next page load the workspace appears in their switcher.
  - **Covered by:** R9, R10, R12, R20, R23
- F2. A platform admin sets up a workspace
  - **Trigger:** A platform admin chooses Create workspace.
  - **Actors:** A1, A3
  - **Steps:** The admin enters a name and description and names the first workspace admin. The workspace is created as active, and a created event is recorded. The named admin sees it in their switcher and adds the rest of the team.
  - **Covered by:** R13, R14, R16, R18
- F3. A role change that OpenFGA doesn't take at once
  - **Trigger:** A workspace admin changes a member's role while OpenFGA is failing.
  - **Actors:** A3, A5
  - **Steps:** The change and its history row are saved. The push to OpenFGA fails, and the member shows as access pending. The sync job later applies the change and the pending state clears.
  - **Covered by:** R2, R4, R5

### Acceptance Examples

- AE1. **Covers R10.** Given `self_service` is off, when an editor of a workspace signs in, they are refused at not-authorized. When a console admin signs in, they get in. Given a staff member is signed in when `self_service` is turned off, their next console request sends them to not-authorized.
- AE2. **Covers R10.** Given `self_service` is on with a 0% rollout and an override for Jordan, when Jordan signs in they get in, and other staff are refused.
- AE3. **Covers R21.** Given Housing Supports has one admin, Priya, when Priya tries to change her role to editor or leave, she is refused. When a platform admin tries to remove her, they are refused too.
- AE4. **Covers R15.** Given Parks Permits is archived, when its viewer opens the switcher, it isn't listed, and a direct link to it is refused. A platform admin still sees it in Platform › Workspaces, can open it read-only, and can restore it, but can't edit its details or members until it is restored.
- AE5. **Covers R19, R11.** Given a console admin who isn't a member of Small Business Grants, when they choose Open workspace, they act as its admin and aren't added to its member list. A staff member who visits Platform › Users by URL is refused.
- AE6. **Covers R4, R3.** Given OpenFGA is down when Alex is added as viewer, the Members list shows Alex as access pending. Alex is refused until the sync applies the change.
- AE8. **Covers R4.** Given OpenFGA is down when a workspace admin removes Taylor, the Members list shows Taylor as removal pending and Taylor can still open the workspace. Once the sync applies the removal, Taylor is refused and the pending state clears.
- AE7. **Covers R6.** Given TEST has two console admins and 40 portal users before cutover, after cutover the same people hold the same roles and every guard decision is unchanged.

### Scope Boundaries

- Services, submissions and the Services and Submissions pages: the next release.
- Suspension of a person, globally or in one workspace.
- Ownership transfer, and any role above workspace admin.
- Inviting people by IDIR name or email before they have signed in.
- Self-service workspace creation, and creation requests.
- Hard delete of a workspace.
- Service and submission counts on the Dashboard (live services, submissions to review) shown in the design. R33 covers what the Dashboard shows now.
- A "Setting up" status: once services exist it can be worked out from "no live services" instead of stored.
- Letting members see the Activity tab.

### Dependencies / Assumptions

- `self_service` is a console-audience flag in the existing feature flags, evaluated per principal on the server (`apps/core-api/src/feature-flags/flag-evaluation.service.ts`). Its key fits the flag key format.
- core-api already saves an IDIR user as a principal before checking console admin, so refused users exist and can be found and added (`apps/core-api/src/principals/principals.controller.ts`).
- Workspace member changes don't need a reason. Console admin changes keep needing one (R8).
- Workspace member lists stay small (tens of people), so each fits on one page.

### Sources / Research

- Design canvas "Console workspace switcher explorations" (claude.ai artifact `Dpsy5wWJPvmAfJaVPAiwN2`): the switcher states, Platform mode, the workspace detail page and the empty states.
- bcgov/csbc-single-digital-gateway `packages/database/src/schema/workspaces.ts`: the reference schema reviewed in Key Decisions.
- `docs/plans/2026-12-21-1507-feat-openfga-authorization-plan.md` and `docs/adr/0002-openfga-authorization.md`: the decisions this plan reverses (KTD "OpenFGA is the authority for roles") or carries over (fail closed, history first, last-admin rule, grant only to signed-in people).
- `apps/core-api/src/authz/roles.ts`, `role-assignments.service.ts`, `openfga.client.ts`: today's roles are each fixed to a single object, and the client has only `check`, `read` and `write`.
- `packages/database/src/schema/role-assignment-events.ts` and `feature-flag-events.ts`: the existing history-table patterns.
- `apps/core-api/src/auth/audience.guards.ts`: every console route today requires console admin.
- `apps/console-web/src/components/app-shell/`: the sidebar, collapse, command palette and account menu the switcher builds on.

---

## Planning Contract

**Product Contract preservation:** Product Contract unchanged. Its five planning questions, deferred from the brainstorm, are answered by KTD3, KTD4, KTD5, KTD7 and KTD13 and have been removed from the Product Contract.

### Key Technical Decisions

**Roles in tables, pushed to OpenFGA**

- KTD1. **Two tables hold current roles: `core.principal_roles` for global roles and `core.workspace_members` for workspace roles.** `principal_roles` has one row per principal and role (console-admin, console-staff, portal-user). `workspace_members` has one row per workspace and principal, carrying its `role` (admin, editor or viewer), so R17's one-role rule is a primary key and not a check. Both carry a `state` (active or revoked) and a `sync` column (synced or pending). History stays in `core.role_assignment_events`, whose existing `object_type`/`object_id` columns already fit `workspace:<uuid>`. Governs R1, R17.
- KTD2. **A change writes the row and its history row in one transaction, then pushes the person's current saved roles on that object, not the change itself.** The push carries everything the tables say about one principal on one object (for a workspace: the role tuple, or deletes for the other two relations). A retried or late push therefore can't replay a stale change. The history row settles `applied` when the push lands. `failed` now means "saved, not yet in OpenFGA", and the row's `sync` stays `pending` for the sync job. This redefines today's `failed` ("nothing changed"), and `reconcile.ts` changes with it. Governs R2, R4.
- KTD3. **Pending state is the row's `sync` column, not the latest history row.** An active row with `sync = pending` is "access pending". A revoked row with `sync = pending` is "removal pending", and its holder keeps their old access, per R4. A revoked row is deleted once OpenFGA confirms the removal, because role history keeps the record. The console shows pending as a text badge, never colour alone.
- KTD4. **Authority checks for changing roles read the tables.** Last-admin (R8, R21), self-revoke and "does the actor hold the role needed to make this change" (R4) are counted from `principal_roles` and `workspace_members` under the advisory lock. Rows in `state = active` count, and pending removals don't. Before the cutover gate (KTD9) opens, console admin and portal user are read from OpenFGA as today.
- KTD5. **Locks.** Global roles keep today's key scheme (`role-locks.ts`). Every membership change in a workspace takes one lock, `core-api:workspace:<id>`, covering all three relations, so two concurrent demotions can't both pass the last-admin count.
- KTD6. **OpenFGA writes go out in chunks of at most 100 tuples, removals first.** `openfga.client.ts` gains chunked writing. OpenFGA v1.23.1 refuses a larger write. The cutover copy and the sync job's drift fixes need it, and a single change or a pending-row push never does.

**Sync job and cutover**

- KTD7. **The sync job is a Kubernetes CronJob in `charts/core-api` running `dist/authz-reconcile.js --repair` every 5 minutes, with `concurrencyPolicy: Forbid`.** It settles stale pending rows, pushes every `sync = pending` row (removals before grants), then compares OpenFGA with the tables and fixes drift. Each push and each drift fix takes the same advisory lock a change takes (KTD5), re-reads that principal's rows (or the workspace row) under it, and pushes that current state. Rows changed within the existing 30 s fresh window are skipped. The `platform` and `archived` tuples are derived from `workspaces.status` and pushed and compared the same way. It records each role tuple it changed as a `system` role-history row, and each workspace tuple as a `workspace_events` row. Every run ends with one structured summary log line: pending found, pushed, skipped, refused, oldest pending age. The 5-minute schedule is R4's bound on a pending removal while OpenFGA is up. A failed push doesn't trigger a run early. Without `--repair` the command stays read-only, as today, for operators. (session-settled: user-directed — chosen over a timer inside core-api guarded by an advisory lock: the repair runs as its own Kubernetes job.)
- KTD8. **The CronJob's pod has its own name label (`core-api-authz-sync`), its own NetworkPolicy and the Vault agent annotations.** If it carried core-api's selector labels, the core-api Service, PodDisruptionBudget and NetworkPolicy would select it. The pod's egress is DNS, Postgres, OpenFGA on 8080 and `common.externalEgressRule` (HTTPS out, which its Vault agent needs to reach Vault, as core-api's policy allows). The OpenFGA chart's ingress (which today admits only `core-api`) and `networkPolicy.clients` in `charts/postgres/values.yaml` add it. It reads the OpenFGA preshared key from the same Vault path as core-api.
- KTD9. **The cutover is a command, `dist/authz-copy.js`, that copies OpenFGA's console admin and portal user holders into `principal_roles` and records completion in `core.authz_cutover`, one row per role.** It is idempotent: it inserts missing rows as `synced` and never deletes. It records completion only when the principal-id sets in the table and in OpenFGA are equal. That is stricter than R6's matching counts and implies them. The gate covers only these two roles. Until a role is recorded complete, the sync job makes no drift removals for it, and the reads in KTD4 stay on OpenFGA. Console staff, workspace roles and the workspace `platform`/`archived` tuples sync fully from the first run in every environment. Pushing a revoked `sync = pending` row is never gated, because it is a removal someone saved. After cutover, a run whose drift removals (OpenFGA tuples with no matching active row) exceed 10 skips those removals unless given `--force`. It still pushes pending rows, logs the refused count at error level and exits 1. It follows `grant-admin.ts`'s entrypoint shape and reads OpenFGA in pages of 100, so PROD's resident count only changes how long it runs. Governs R6.
- KTD10. **The sync job adds a console admin tuple only when the principal's latest console-admin role-history row (by id) is an `applied` or `failed` grant.** A row inserted directly through the core database login (R7) without history is reported and not pushed, so the job can't quietly grant the platform's top role.

**OpenFGA model and guards**

- KTD11. **The model gains `console#staff` and a `workspace` type, and `self_service` stays in core-api.** OpenFGA holds no flag data, so the flag check runs in the guard after OpenFGA (KTD12). The model is additive, so old pods keep working on the old model id until the rollout. See High-Level Technical Design for the shape.
- KTD12. **The console guard splits into two.** The console gate admits console admins, plus staff for whom `self_service` is enabled. `ConsoleGuard` applies it and guards `console/me/workspaces`. `SharedGuard` and `OptionalSharedGuard` stay on `/shared/*`, because those routes also serve portal and anonymous callers. Only their console-token branch changes, from requiring console admin to applying the console gate. `WorkspaceGuard` runs the console gate before its workspace check. `PlatformGuard` admits console admins only and guards every existing `/console/*` admin route. Refusal reasons:
  - `console-admin-required`, which ejects as today and now means "no console role at all".
  - `self-service-not-enabled` and `console-closed`, which both eject and map to R10's two messages.
  - `platform-admin-required`, which keeps a staff member on the page with an in-place refusal (R11).
- KTD13. **Workspace routes take the workspace id from the path, and `WorkspaceGuard` checks `can_view` or `can_manage` on exactly that object.** When OpenFGA refuses, the guard reads the tables once to pick R31's reason: `workspace-archived`, `workspace-not-member` or `workspace-role-insufficient`. All three are 403s that console-web shows in place. A platform admin opening an archived workspace passes `can_view_archived` and gets a read-only response flag, on every read route (detail, members list, activity). On `can_manage` routes the guard also requires the caller's own `workspace_members` row to be an active admin, or the caller to be a console admin. An admin whose removal is pending therefore keeps read access only (R4). Governs R15, R18, R31.
- KTD14. **`self_service` is seeded by a migration (console audience, off, 0% rollout).** A deleted flag reads as off, so deleting it closes the console to staff, which fails safe. Re-creating it with the same key restores the gate, and the runbook says so. The seed writes no flag event, because `feature_flag_events` requires an actor and the flag predates any admin. The cutover runbook says so. Turning the flag off reaches every replica within the flag cache's 30 s, which is the real bound on AE1's "next request".
- KTD15. **Sign-in grants console staff through `RoleAssignmentsService` with actor `system` and the same one-retry-on-`in-progress` as the portal user grant, then evaluates the gate.** `@repo/bff-core`'s core-api login passes core-api's 403 `reason` to the app's refusal hook. console-api's hook maps it to `/not-authorized?reason=…`. portal-api's hook ignores the reason and behaves as today.
- KTD16. **Fake authz client.** `src/authz/testing/fake-authz.client.ts` learns the model's derived relations: staff and admin on console, workspace roles with inheritance, `admin from platform`, and `but not archived`. Most route tests can then stay on PGlite. `test/openfga/` proves the real model against the same cases. (session-settled: user-approved — chosen over moving every workspace access test to the real-OpenFGA suite: keeps the default test run fast.)

**API and console-web**

- KTD17. **New core-api routes** (all `version: '1'`, console client only):
  - `console/workspaces`: list (numbered), create, detail, edit, archive, restore, activity (cursor). `PlatformGuard` on all except edit, which uses `WorkspaceGuard` with `can_manage`.
  - `console/workspaces/:id/members`: list (numbered), add, change role, remove, `leave`, and `people` search. `WorkspaceGuard`: `can_view` (or `can_view_archived` for console admins) for list, `can_manage` for the rest, except `leave`, which uses `can_view`.
  - `console/me/workspaces` (`ConsoleGuard`): the caller's active workspaces with effective role, and whether they're a platform admin.
  - `console/dashboard` (`PlatformGuard`): R33's counts and recent role changes.

  console-api forwards them unchanged.

- KTD18. **The workspace people search returns console principals only (`consoleSignedInAt` not null), never residents.** Each result says whether the person is already a member. It reuses `people-search.service.ts` with the console audience fixed. Governs R20.
- KTD19. **URLs:**
  - Workspace pages live under `/w/$workspaceId/` (`overview`, `members`, `settings`).
  - Platform pages keep today's paths (`/users`, `/people/$principalId`, `/settings/*`) and add `/workspaces`, `/workspaces/$workspaceId` and `/dashboard`.
  - `/` resolves the landing: the last-used workspace (kept in `localStorage`), else Platform › Dashboard for admins, else the first workspace, else the R12 page.
  - No shipped URL moves, so `moved-pages.ts` is unchanged.
- KTD20. **The shell is driven by `console/me/workspaces`.** Mode, switcher contents, nav items and command palette entries all come from one query, refetched on every navigation, so R31's "role change shows on the next request" holds. `nav-items.ts` becomes role- and mode-aware, and Platform items are never listed for staff. Query states:
  - Loading: a skeleton switcher and no nav items.
  - Error: an in-place retry message, never the R12 page.
  - Refetch: the previous result stays until the new one lands.
  - Landing waits for the query to settle.

  The switcher lists the caller's own active workspaces (R23). When a console admin is in a workspace they don't belong to, the trigger shows its name from the workspace read with "Admin (platform)", and the list pins it as the current row, marked "Not a member".

- KTD21. **The platform workspace detail is read-only apart from Edit details, Archive and Restore.** Members are managed in one place, inside the workspace. (session-settled: user-approved — chosen over member management on both pages: one code path for member changes.)
- KTD22. **The switcher, Platform-mode sidebar and workspace pages are console-web components, not design-system additions.** They compose existing design-system parts (Menu, SearchField, DataTable, Card, Tabs, Dialog, Tag), so no `/dev` page is needed. Navy and gold come from `--theme-primary-blue` / `--surface-color-background-dark-blue` and `--theme-primary-gold`.

### High-Level Technical Design

The OpenFGA model, as an outline of the new modules:

```text
console.fga   type console
                staff: [user]
                admin: [user]
                can_access: admin                 # unchanged; PlatformGuard
                can_enter: staff or admin         # ConsoleGuard, then self_service in core-api

workspace.fga type workspace
                platform: [console]               # workspace:<id>#platform@console:sdg
                archived: [user:*]                # present only while archived
                admin: [user] or admin from platform
                editor: [user] or admin
                viewer: [user] or editor
                can_view: viewer but not archived
                can_manage: admin but not archived
                can_view_archived: admin from platform
```

A role change, from the console to OpenFGA:

```mermaid
sequenceDiagram
  participant C as Console (actor)
  participant API as core-api
  participant DB as core schema
  participant F as OpenFGA
  participant J as Sync CronJob
  C->>API: add / change / remove member
  API->>F: check actor can_manage
  API->>DB: lock workspace, check actor row + last admin
  API->>DB: write member row (sync=pending) + history row (pending)
  API->>F: write principal's current tuples on workspace
  alt write lands
    API->>DB: row sync=synced, history applied (revoked row deleted)
  else write fails
    API->>DB: history failed, row stays pending
    J->>DB: every 5 min: read pending rows (removals first)
    J->>F: lock, re-read, write current tuples
    J->>DB: settle rows, record system history
  end
```

A membership row's state:

```mermaid
stateDiagram-v2
  [*] --> ActivePending: grant saved
  ActivePending --> Active: OpenFGA confirms
  Active --> ActivePending: role changed
  Active --> RevokedPending: removed / left
  ActivePending --> RevokedPending: removed before sync
  RevokedPending --> [*]: OpenFGA confirms (row deleted)
```

The console request gate:

```mermaid
flowchart TD
  R[Console request] --> A{can_access console admin?}
  A -->|yes| OK[Admit]
  A -->|no| P{PlatformGuard route?}
  P -->|yes| X1[403 platform-admin-required, in place]
  P -->|no| S{can_enter console?}
  S -->|no| X2[403 console-admin-required, eject]
  S -->|yes| F{self_service flag on?}
  F -->|off| X3[403 console-closed, eject]
  F -->|on, not for them| X4[403 self-service-not-enabled, eject]
  F -->|enabled| W{Workspace route?}
  W -->|no| OK
  W -->|yes| V{can_view / can_manage on :id?}
  V -->|yes| OK
  V -->|no| X5[403 workspace-* reason, in place]
```

### Assumptions

- Five minutes between sync runs is acceptable as R4's bound on a pending removal. While OpenFGA is down, guards refuse everyone (R3), so a pending removal grants nothing during an outage. The bound runs from when OpenFGA can be written again.
- One drift compare of PROD's portal user tuples fits inside the CronJob's deadline. Measure it in TEST before PROD's cutover. If it doesn't fit, the drift step moves to a slower schedule than the pending-row push.
- 10 removals per run is the mass-removal threshold (KTD9). It is a flag default, not stored config.
- The last-used workspace is per browser (`localStorage`), not stored on the server.

### Sequencing

Phase 1 (U1–U5) moves roles into tables behind the cutover gate and changes nothing anyone sees. It can ship and be cut over in each environment before Phase 2. Phase 2 (U6–U7) opens the console to staff behind `self_service`, which ships off. Phase 3 (U8–U9) adds the workspace API. Phase 4 (U10–U12) builds the console. U13 lands the docs with the phase that changes them.

```mermaid
flowchart LR
  U1 --> U2 --> U3 --> U4 --> U5
  U3 --> U6 --> U7
  U2 --> U8
  U3 --> U8 --> U9
  U6 --> U10
  U9 --> U10 --> U11
  U10 --> U12
  U9 --> U12
  U3 --> U13
```

---

## Implementation Units

| U-ID | Title                                               | Key files                                                                                   | Depends on |
| ---- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| U1   | Role and workspace tables, `self_service` seed      | `packages/database/src/schema/*`, `migrations/0004_*`                                       | —          |
| U2   | OpenFGA model and fake client                       | `apps/core-api/authz/*.fga`, `fake-authz.client.ts`                                         | U1         |
| U3   | Role changes from tables, pushed to OpenFGA         | `apps/core-api/src/authz/role-assignments.service.ts`, `openfga.client.ts`                  | U2         |
| U4   | Cutover copy and sync repair commands               | `src/authz-copy.ts`, `src/authz/reconcile.ts`                                               | U3         |
| U5   | Sync CronJob in the charts                          | `charts/core-api/templates/authz-sync-*.yaml`, `charts/openfga`                             | U4         |
| U6   | Console staff, guard split and `self_service` gate  | `src/auth/audience.guards.ts`, `principals.controller.ts`                                   | U3         |
| U7   | Refusal reasons through sign-in and not-authorized  | `packages/bff-core`, `apps/console-api`, `apps/console-web/src/routes/not-authorized.tsx`   | U6         |
| U8   | Workspaces API                                      | `apps/core-api/src/workspaces/*`                                                            | U2, U3     |
| U9   | Workspace members API                               | `apps/core-api/src/workspaces/members/*`                                                    | U8         |
| U10  | console-web shell: switcher, Platform mode, landing | `apps/console-web/src/components/app-shell/*`                                               | U6, U9     |
| U11  | Workspace pages                                     | `apps/console-web/src/routes/_app/w.*`, `components/workspace/*`                            | U10        |
| U12  | Platform pages                                      | `apps/console-web/src/routes/_app/{dashboard,workspaces}*`                                  | U9, U10    |
| U13  | Docs and runbooks                                   | `docs/adr/0002-*`, `docs/access-control.md`, `docs/privileged-access.md`, `docs/runbooks/*` | U3         |

### U1. Role and workspace tables, `self_service` seed

**Goal:** Add the tables that hold roles and workspaces (KTD1), the cutover record (KTD9) and the `self_service` seed (KTD14).

**Requirements:** R1, R13, R16, R17, R6, R10.

**Dependencies:** None.

**Files:**

- Create: `packages/database/src/schema/principal-roles.ts`, `workspaces.ts`, `workspace-members.ts`, `workspace-events.ts`, `authz-cutover.ts`
- Modify: `packages/database/src/schema/index.ts`, `src/package-exports.test.ts`, `src/schema/schema.test.ts`
- Create: `packages/database/migrations/0004_roles_and_workspaces.sql` (generated) plus a hand-added seed statement, and `meta/_journal.json`
- Test: `packages/database/src/workspaces-migrations.test.ts`

**Approach:**

1. `workspaces`:
   - Columns: uuid id, `name`, `description` (nullable), `status` (active or archived, a text check from an exported array), `sync` (synced or pending, for the `platform` and `archived` tuples), `created_by_principal_id`, `created_at`, `updated_at`.
   - Unique index on `lower(name)`.
2. `workspace_members` and `principal_roles`: the shapes in KTD1.
   - `workspace_members` has a foreign key to `workspaces` (no cascade, since archive never deletes) and to `principals`.
   - `principal_roles` has a check on its role values.
3. `workspace_events`:
   - Follows `role-assignment-events.ts`: identity id, `workspace_id`, a `kind` check (created, renamed, description-changed, archived, restored, sync-repaired), actor kind/id/name snapshot, `before`/`after` text, `created_at`.
   - No foreign keys, so history outlives rows.
4. `authz_cutover`: `role` primary key, `completed_at`, `holder_count`.
5. The seed inserts `self_service` into `feature_flags` with `ON CONFLICT DO NOTHING`.

**Patterns to follow:** `packages/database/src/schema/role-assignment-events.ts` (PgTableOf types, check arrays, no FK history). `feature-flags-migrations.test.ts` (PGlite migration test).

**Test scenarios:**

- Migrations apply on PGlite from 0000, and `self_service` exists as console audience, off, 0%.
- Re-running the seed against an existing `self_service` row leaves it unchanged.
- Inserting a workspace named "Parks" when "parks" exists violates the unique index.
- A second `workspace_members` row for the same workspace and principal is refused by the primary key.
- An invalid `status`, `role` or event `kind` is refused by its check.
- New exports appear in `package-exports.test.ts`.

**Verification:** `pnpm --filter @repo/database test` passes, and `db:generate` reports no drift.

### U2. OpenFGA model and fake client

**Goal:** Add `console#staff`, `can_enter` and the `workspace` type (KTD11), and teach the fake client the derived rules (KTD16).

**Requirements:** R3, R15, R18, R19.

**Dependencies:** U1 (role names shared with U3).

**Files:**

- Modify: `apps/core-api/authz/console.fga`, `apps/core-api/authz/fga.mod`, `apps/core-api/authz/model.fga.yaml`
- Create: `apps/core-api/authz/workspace.fga`
- Modify: `apps/core-api/src/authz/roles.ts` (role kinds with a per-call object id), `apps/core-api/src/authz/testing/fake-authz.client.ts`
- Test: `apps/core-api/src/authz/testing/fake-authz.client.test.ts`, `apps/core-api/test/openfga/workspace-model.openfga.test.ts`

**Approach:**

1. `roles.ts`:
   - `RoleDefinition` gains an object-id source: fixed `sdg` for global roles, the caller-supplied workspace id for workspace roles.
   - `ROLE_NAMES` adds `console-staff`, `workspace-admin`, `workspace-editor` and `workspace-viewer`.
2. Creating a workspace writes `workspace:<id>#platform@console:sdg`.
3. Archive writes `workspace:<id>#archived@user:*`.
4. The fake evaluates the same rules from stored tuples, so the two can't drift silently. The shared case table runs against both.

**Patterns to follow:** existing `model.fga.yaml` tests; `test/openfga/*.openfga.test.ts`.

**Test scenarios:**

- Covers AE5. A console admin with no tuple on a workspace has `admin`, `can_view` and `can_manage` on it.
- A viewer has `can_view` but not `can_manage`. An editor likewise. An admin has both.
- Covers AE4. With `archived` set, the viewer and admin lose `can_view` and `can_manage`, and the console admin keeps only `can_view_archived`.
- An admin of workspace A has nothing on workspace B.
- `can_enter` holds for staff and for admin. `can_access` holds for admin only.
- The fake and real OpenFGA return the same answer for every case above.

**Verification:** `fga model test --tests apps/core-api/authz/model.fga.yaml` and `pnpm --filter core-api test:openfga` pass.

### U3. Role changes from tables, pushed to OpenFGA

**Goal:** Rebuild `RoleAssignmentsService` so tables decide and OpenFGA follows (KTD2–KTD6), behind the cutover read switch (KTD9).

**Requirements:** R1, R2, R3, R4, R6, R8, R21.

**Dependencies:** U2.

**Files:**

- Modify: `apps/core-api/src/authz/role-assignments.service.ts`, `role-assignment-records.ts`, `role-locks.ts`, `openfga.client.ts`, `settle-pending.ts`
- Create: `apps/core-api/src/authz/role-store.ts` (table reads and writes, cutover switch), `apps/core-api/src/authz/role-push.ts` (current-state tuple builder and chunked write)
- Test: `role-assignments.service.test.ts`, `role-store.test.ts`, `role-push.test.ts`, `openfga.client.test.ts`, `apps/core-api/test/openfga/role-sync.openfga.test.ts`

**Approach:**

1. `prepare()` replaces the OpenFGA read (`:138-147`) with `role-store` reads under the lock.
2. `RoleChange` gains `objectId`.
3. Outcomes keep the `RoleChangeResult` union and add `pending` for "saved, OpenFGA not yet".
4. `holders()` and `rolesOf()` read tables once the cutover record is complete and OpenFGA before then. The switch lives in `role-store`, so callers don't branch.
5. The actor check (R4) reads the actor's own rows.

Split helpers to keep files under 300 lines.

**Execution note:** Add characterization tests of today's console admin outcomes (self-revoke, last admin, reason required, in-progress) before changing `prepare()`.

**Patterns to follow:** today's `role-assignments.service.ts` flow and tests; `role-locks.ts`.

**Test scenarios:**

- Granting console admin with OpenFGA up saves an active synced row, writes the tuple, and settles history as `applied`.
- Covers AE6. Granting a workspace viewer with OpenFGA failing saves an active pending row with `failed` history. The caller gets `pending`, and a `check` still refuses.
- Covers AE8. Removing a member with OpenFGA failing leaves a revoked pending row, and `check` still admits them.
- Covers AE3. Demoting, removing or leaving as the sole active admin returns `last-admin`. A pending removal of a second admin doesn't count toward the admin total.
- An actor whose own admin row is revoked-pending can't change roles, even though OpenFGA still admits them.
- Pushing after a change pushes all of the principal's tuples on the object: changing editor to viewer deletes `editor` and writes `viewer` in one call.
- A write of 250 tuples is sent as three calls, deletes first.
- Before the cutover is complete, `holders('console-admin')` returns OpenFGA's holders even when the table is empty. After it, the table's holders.
- Two concurrent demotions of a workspace's two admins: one succeeds, one gets `last-admin`.
- The console admin rules from R8 are unchanged.

**Verification:** core-api unit and `test:openfga` suites pass, and the existing admins console tests pass unchanged.

### U4. Cutover copy and sync repair commands

**Goal:** Add `dist/authz-copy.js` (KTD9) and a `--repair` mode on `dist/authz-reconcile.js` (KTD7, KTD10).

**Requirements:** R5, R6, R4.

**Dependencies:** U3.

**Files:**

- Create: `apps/core-api/src/authz-copy.ts`, `apps/core-api/src/commands/authz-copy.command.ts`
- Modify: `apps/core-api/src/authz-reconcile.ts`, `apps/core-api/src/authz/reconcile.ts`, `apps/core-api/package.json` / nest build entries if commands are listed there
- Test: `apps/core-api/src/authz/reconcile.test.ts`, `apps/core-api/src/authz-copy.test.ts`, `apps/core-api/test/openfga/cutover.openfga.test.ts`

**Approach:**

1. Copy:
   - Pages through OpenFGA holders of each role and inserts missing `principal_roles` rows as `synced`.
   - Compares the two principal-id sets and records `authz_cutover` only when they are equal. Otherwise it prints the difference and exits 1.
2. Repair:
   - Runs the steps in KTD7's order, under KTD7's locks.
   - Makes no drift removals for an uncut-over role (KTD9). Pending pushes always run.
   - Applies `--max-removals` (default 10) to drift removals only, overridden by `--force`.
   - Skips console admin rows that fail KTD10 and reports them.
3. Exit codes:
   - Without `--repair`, as today: 0 clean, 1 drift or refused, 2 usage.
   - With `--repair`: 0 when the run completed, including drift it repaired and items it skipped and reported. 1 when OpenFGA or the database was unreachable or the removal threshold tripped. 2 usage.

**Patterns to follow:** `src/grant-admin.ts` / `grant-admin.command.ts` entrypoint; `reconcile.ts` output.

**Test scenarios:**

- Covers AE7. Given 2 console admins and 40 portal users in OpenFGA and empty tables, copying fills both tables and records cutover, and every `check` is unchanged.
- Re-running the copy is a no-op.
- A holder added to OpenFGA between the copy and the compare leaves the cutover unrecorded and exits 1.
- Before cutover, repair with a stray console admin tuple reports it and removes nothing, and a stray workspace viewer tuple is removed.
- Before cutover, a revoked pending console admin row is pushed and settled.
- Repair pushes pending rows, removals first, and settles their history.
- After cutover, 11 drift removals are skipped, pending rows are still pushed, and the run exits 1. With `--force` the removals are applied.
- 15 revoked pending rows are pushed without `--force`, and the run exits 0.
- A removal committed between repair's read and its write stays removed, because repair re-reads under the lock.
- A console admin row with no history is reported and not pushed. So is a re-inserted row for a former admin whose latest history row is a revoke.
- A failed archive push is repaired from `workspaces.status` and recorded as a `sync-repaired` workspace event.
- Without `--repair`, OpenFGA is never written.

**Verification:** both commands run locally against the compose stack (`pnpm stack:*`) and against `test:openfga`.

### U5. Sync CronJob in the charts

**Goal:** Run the repair every 5 minutes in each environment (KTD7, KTD8).

**Requirements:** R5, R4.

**Dependencies:** U4.

**Files:**

- Create: `charts/core-api/templates/authz-sync-cronjob.yaml`, `charts/core-api/templates/authz-sync-networkpolicy.yaml`, `charts/core-api/tests/authz-sync_test.yaml`
- Modify: `charts/core-api/values.yaml` (`authzSync.enabled`, `schedule`, `resources`), `charts/openfga/templates/networkpolicy.yaml` (admit `core-api-authz-sync`), `charts/postgres/values.yaml` (`networkPolicy.clients`), chart snapshots
- Modify: `scripts/charts-test.sh` only if it lists templates

**Approach:**

1. The CronJob runs the core-api image with `dist/authz-reconcile.js --repair`, `concurrencyPolicy: Forbid`, `backoffLimit: 0` (the next schedule is the retry), a short `activeDeadlineSeconds` and kept-history limits.
2. Pod labels use `common.peerSelectorLabels` with name `core-api-authz-sync`, so nothing of core-api's selects it.
3. Its NetworkPolicy has Ingress (none) and the egress from KTD8, with `policyTypes: [Ingress, Egress]`.
4. It mounts the Vault agent for the preshared key and the Postgres CA.
5. It is enabled by default, and PRs keep it on so the path is exercised.

**Patterns to follow:** the `authz-setup` initContainer in `charts/core-api/templates/deployment.yaml` (env, Vault, CA); `charts/common/templates/_egress.tpl`.

**Test scenarios:**

- The rendered CronJob runs `dist/authz-reconcile.js --repair` every 5 minutes with `concurrencyPolicy: Forbid` and `backoffLimit: 0`.
- Its pod labels don't match `common.selectorLabels` for core-api.
- Its NetworkPolicy allows egress only to DNS, the release's Postgres, OpenFGA on 8080 and the external HTTPS rule.
- The OpenFGA NetworkPolicy admits the sync pod. The Postgres one does through `clients`.
- `authzSync.enabled: false` renders neither resource.

**Verification:** `pnpm test:charts` passes, including kubeconform.

### U6. Console staff, guard split and `self_service` gate

**Goal:** Grant staff at sign-in (KTD15) and split the guards (KTD12).

**Requirements:** R9, R10, R11, AE1, AE2, AE5.

**Dependencies:** U3.

**Files:**

- Modify: `apps/core-api/src/auth/audience.guards.ts`, `apps/core-api/src/auth/role-access.ts`, `apps/core-api/src/principals/principals.controller.ts`, every existing `*.console.controller.ts` (ConsoleGuard → PlatformGuard), `apps/core-api/src/me/me.controller.ts`
- Create: `apps/core-api/src/auth/console-gate.ts` (staff check plus flag evaluation)
- Modify: `apps/core-api/test/e2e/route-matrix.ts` (caller kinds `staff`, `staffOff`), `docs/access-control.md` core-api table
- Test: `audience.guards.test.ts`, `console-gate.test.ts`, `principals.controller.test.ts`, `route-matrix.e2e.test.ts`

**Approach:**

1. `ConsoleGuard` checks `can_enter`, then admin, then `FlagEvaluationService` for `self_service` for this caller, and maps the outcome to KTD12's reasons.
2. Sign-in runs the same gate after granting staff and answers 403 with the reason.
3. Before cutover, "already holds staff" reads OpenFGA (KTD4).
4. Route-matrix columns:
   - `staff`: staff with the flag enabled for them.
   - `staffOff`: staff with the flag off or not enabled.
   - The existing `console` kind stays: a console token with no role.
5. The portal and anonymous branches of `SharedGuard` and `OptionalSharedGuard` are unchanged.

**Patterns to follow:** today's `AudienceGuard`; `grantPortalUser` retry in `principals.controller.ts`.

**Test scenarios:**

- Covers F1. A first IDIR sign-in creates a staff row with a `system` history row.
- Covers AE1. With the flag off, an editor's sign-in gets 403 `console-closed`, and a console admin's sign-in succeeds.
- Covers AE1. A signed-in staff member's next `/shared/me` after the flag turns off gets 403 `console-closed` once the cache expires.
- Covers AE2. With the flag on at 0% and an override for Jordan, Jordan gets in and another staff member gets `self-service-not-enabled`.
- Covers AE5. Staff calling `GET /console/admins` get 403 `platform-admin-required`.
- Staff with the flag enabled get 200 from `/shared/me` and `/shared/flags`, and residents and anonymous callers still get what they do today.
- A second sign-in by an existing staff member writes no new history row.
- The route matrix fails if any existing admin route admits `staff`.

**Verification:** `pnpm --filter core-api test` passes, with the route matrix and access-control table in step.

### U7. Refusal reasons through sign-in and not-authorized

**Goal:** Carry core-api's refusal reason to console-web's not-authorized page (KTD15) and show R10's two messages, and show `platform-admin-required` in place.

**Requirements:** R10, R11.

**Dependencies:** U6.

**Files:**

- Modify: `packages/bff-core/src/auth/core-api-login.ts`, `packages/bff-core/src/nestjs/bff.options.ts` (`LoginRefusal` receives the reason), `apps/console-api/src/not-authorized/not-authorized.ts`, `apps/portal-api` refusal hook (signature only)
- Modify: `apps/console-web/src/api/http.ts` (eject on the three ejecting reasons), `apps/console-web/src/api/use-refusal-redirects.ts`, `apps/console-web/src/routes/not-authorized.tsx`
- Test: `core-api-login.test.ts`, `not-authorized.test.ts` (console-api), `apps/console-web/src/routes/not-authorized.test.tsx`, `apps/console-web/src/api/http.test.ts`

**Approach:**

1. The reason travels as a search param.
2. not-authorized picks one of three messages: no access, contact a console admin, or console not open to staff. An unknown reason falls back to today's text.
3. Neither message names the flag.

**Patterns to follow:** existing refusal kinds in `api/http.ts`.

**Test scenarios:**

- A 403 with `self-service-not-enabled` at sign-in lands on `/not-authorized?reason=self-service-not-enabled`, which says to contact a console admin.
- `console-closed` says the console isn't open to staff right now, and neither page contains "self_service".
- A 403 `console-closed` from an API call mid-session redirects to not-authorized with that reason.
- A 403 `platform-admin-required` shows an in-place refusal and doesn't navigate.
- portal-api's sign-in refusal still lands where it does today.

**Verification:** bff-core, console-api and console-web tests pass.

### U8. Workspaces API

**Goal:** Create, list, view, edit, archive and restore workspaces, with their events and the Activity feed (KTD13, KTD17).

**Requirements:** R13, R14, R15, R16, R19, R26, R28, R33.

**Dependencies:** U2, U3.

**Files:**

- Create: `apps/core-api/src/workspaces/workspaces.module.ts`, `workspaces.service.ts`, `workspaces.console.controller.ts`, `workspaces.schemas.ts`, `workspace-events.ts`, `workspace.guard.ts`, `dashboard.console.controller.ts`, `me-workspaces.console.controller.ts`
- Modify: `apps/core-api/src/app.module.ts`, `test/e2e/route-matrix.ts` (+ caller kinds `wsNone`, `wsViewer`, `wsEditor`, `wsAdmin`, `wsOtherAdmin`, `wsAdminOff`), `docs/access-control.md`
- Test: `workspaces.console.controller.test.ts`, `workspace.guard.test.ts`, `dashboard.console.controller.test.ts`, `me-workspaces.console.controller.test.ts`, `test/e2e/object-access.e2e.test.ts`

**Approach:**

1. Create, in one transaction:
   - Insert the workspace and its `created` event.
   - Grant the named first admin through `RoleAssignmentsService` with workspace scope. The named admin must have signed in to the console, as `subjectOf` checks today.
2. After the transaction, push the `platform` tuple and the admin tuple.
3. Archive and restore write or delete the `archived` tuple through the same pending/sync path as roles. The workspace row's `sync` column, mirroring KTD1, keeps the tuple in step.
4. Activity merges `workspace_events` with `role_assignment_events` for `workspace:<id>` as one cursor list.
5. A duplicate name is 409 with a field error.

**Patterns to follow:** `admins.console.controller.ts` (answer mapping, `actorOf`); `role-history.console.controller.ts` (cursor list); `list-query.ts`.

**Test scenarios:**

- Covers F2. A platform admin creates "Housing Supports" naming Priya. Priya then holds admin, a `created` event exists, and the workspace is active.
- Creating with "housing supports" in use answers 409 with a `name` field error, as does renaming to it.
- Naming a first admin who has never signed in to the console answers 409 `not-console-principal`.
- Staff calling create get 403 `platform-admin-required`.
- Covers AE4. Archive records an event and refuses the viewer with `workspace-archived`. The platform admin's detail read says read-only. Edit details answers 403 `workspace-archived` while archived, and Restore lifts it. The platform admin can still read the members list and activity.
- `console/me/workspaces` lists only active workspaces where the caller holds a role, with effective role. A console admin gets "admin (platform)" and `isPlatformAdmin`.
- The admin of workspace A editing workspace B gets 403 `workspace-not-member`.
- Covers AE1. A workspace admin with `self_service` off gets 403 `console-closed` on every workspace route (route-matrix caller kind `wsAdminOff`).
- An admin whose own removal is pending gets 403 `workspace-role-insufficient` on Edit details and people search.
- With OpenFGA failing, archive leaves the workspace `sync = pending`, and the detail and list responses carry that state.
- Covers R33. The Dashboard returns active and archived counts, console user count and the latest 10 role changes.
- The Activity feed interleaves a rename and a role grant in time order and pages with `before`.

**Verification:** core-api tests, the route matrix and the object-access e2e tests pass.

### U9. Workspace members API

**Goal:** List, add, change, remove and leave, plus the workspace people search (KTD17, KTD18).

**Requirements:** R17, R18, R20, R21, R22, R32, R4.

**Dependencies:** U8.

**Files:**

- Create: `apps/core-api/src/workspaces/members/members.console.controller.ts`, `members.service.ts`, `members.schemas.ts`
- Modify: `apps/core-api/src/principals/people-search.service.ts` (console-only mode), `apps/core-api/src/authz/role-history.*` (resolve workspace names for display), `test/e2e/route-matrix.ts`, `docs/access-control.md`
- Test: `members.console.controller.test.ts`, `people-search.service.test.ts`, `role-history.console.controller.test.ts`, `test/e2e/object-access.e2e.test.ts`

**Approach:**

1. Every write goes through `RoleAssignmentsService` with the workspace lock (KTD5).
2. The list carries each row's role and pending state (KTD3), and excludes implicit platform admins (R19).
3. Leave is a removal with the caller as subject. R21 applies to it.
4. Role History rows for workspaces carry the workspace name, looked up at read time.

**Patterns to follow:** `people.console.controller.ts` search; `admins.console.controller.ts` answer mapping.

**Test scenarios:**

- Adding Alex as viewer lists Alex as viewer, synced.
- Adding Alex again answers 409 `already-member`.
- Changing Alex to editor writes one history row.
- Covers AE3. Priya, the sole admin, demoting herself, leaving, or being removed by a platform admin answers 409 `last-admin`.
- With two admins, one leaves. The history shows a revoke by that person.
- A viewer calling add answers 403 `workspace-role-insufficient`.
- An admin of another workspace answers 403 `workspace-not-member`.
- People search for "pat" returns console principals named Pat, marks existing members, and never returns a resident named Pat.
- People search with no match returns an empty list (the page says to sign in first).
- Covers AE6 and AE8. With OpenFGA failing, an added member lists as access pending and a removed member as removal pending.
- Covers R22. Workspace role changes appear in `console/role-history` with the workspace name, and on the person's page.

**Verification:** core-api tests, the route matrix and the object-access e2e tests pass.

### U10. console-web shell: switcher, Platform mode, landing

**Goal:** The switcher, navy Platform-mode sidebar, role-aware nav and palette, and landing logic (KTD19, KTD20, KTD22).

**Requirements:** R11, R12, R23, R24, R25, R29, R30, R31.

**Dependencies:** U6, U9.

**Files:**

- Create: `apps/console-web/src/components/app-shell/workspace-switcher.tsx`, `apps/console-web/src/api/workspaces.ts`, `apps/console-web/src/routes/_app/w.$workspaceId.tsx` (layout + guard), `apps/console-web/src/routes/_app/no-workspace.tsx`, `apps/console-web/src/components/workspace/no-access.tsx`, `apps/console-web/src/landing.ts`
- Modify: `apps/console-web/src/components/app-shell/{sidebar,sidebar-nav,sidebar-context,nav-items,command-palette,mobile-panel}.tsx`, `apps/console-web/src/routes/_app.tsx`, `apps/console-web/src/routes/_app/index.tsx`, `test-support/fake-console-api.ts`
- Test: `workspace-switcher.test.tsx`, `nav-items.test.ts`, `command-palette.test.tsx`, `landing.test.ts`, `w.$workspaceId.test.tsx`, `apps/console-web/e2e/workspaces.e2e.ts`

**Approach:**

1. The mode comes from the route: anything under `/w/` is workspace mode, and everything else is Platform for admins.
2. Staff outside `/w/` are sent to landing.
3. The switcher is a react-aria Popover holding a SearchField and a ListBox (not a Menu, which can't host a text input).
   - Focus moves to the search on open and back to the trigger on close. Arrows move, Enter selects, Escape closes.
   - It shows the current workspace and effective role (also in the trigger's accessible name), lists active workspaces, offers Platform for admins, and says "No workspaces match" for an empty search.
4. In the collapsed rail it opens from the icon.
5. When the workspace read carries the read-only flag (KTD13), `/w/` pages render read-only: an "Archived, read only" banner with Restore, no member or settings controls, and no Settings item.
6. The Platform styles are CSS Modules that use the tokens.

**Patterns to follow:** `command-palette.tsx` (react-aria composition); `sidebar-context.tsx`; `test-support/shell.ts`.

**Test scenarios:**

- Staff with two workspaces see both in the switcher with their roles, no Platform entry, and no Platform nav items or palette entries.
- An admin who also holds editor in a workspace sees "Admin (platform)" there.
- Choosing Platform turns the sidebar to Platform mode, and choosing a workspace returns to workspace mode.
- The switcher works in the collapsed rail (the icon trigger has an accessible name) and the mobile panel, and is fully usable by keyboard.
- While `console/me/workspaces` is loading, the shell shows a skeleton switcher. On a 503 it shows a retry message and doesn't redirect.
- A console admin who opens a workspace they don't belong to sees it pinned in the switcher as "Not a member", with "Admin (platform)".
- Covers AE4. An archived workspace opened by a platform admin shows an "Archived, read only" banner with Restore, Overview and Members without controls, and no Settings.
- Covers R12. Landing: staff with no workspace get the "ask a workspace admin" page.
- Landing: an admin with none gets `/dashboard`.
- Landing: a last-used workspace that is still active is chosen, and an archived one falls back to the next.
- Covers R31. A 403 `workspace-archived` on a `/w/` page shows the no-access page naming archive, with a link to the next workspace.
- A test reads the switcher and Platform-mode CSS Modules and finds no hex or rgb colour values.

**Verification:** console-web unit tests and `test:e2e` pass, and `csp-hashes.test.ts` still passes.

### U11. Workspace pages

**Goal:** Overview, Members (add dialog, role change, remove, leave, pending badges) and Settings inside a workspace.

**Requirements:** R18, R20, R21, R27, R32, R4, R30.

**Dependencies:** U10.

**Files:**

- Create: `apps/console-web/src/routes/_app/w.$workspaceId.{overview,members,settings}.tsx`, `apps/console-web/src/components/workspace/{overview-page,members-page,add-member-dialog,leave-dialog,settings-page}.tsx`
- Test: each page's `*.test.tsx`

**Approach:**

1. Members:
   - Members is a DataTable with Name, Email, Role and a state Tag ("Access pending" or "Removal pending").
   - The role Select and Remove show only for admins.
   - The last admin's controls are disabled, with a visible explanation.
2. Add dialog:
   - Searches the workspace people route, marks existing members as unpickable, and defaults the role to viewer.
   - With no match, it says the person must sign in to the console once.
3. Mutation feedback:
   - A role Select change commits at once, shows an inline result, and reverts on failure.
   - Remove asks for confirmation.
   - A `pending` result shows its badge at once.
   - Errors map to an inline message: `last-admin` shows the explanation, and `change-in-progress` offers retry.
   - While any row is pending, the list refetches every 30 s and on window focus, so the badge clears when the sync lands.
   - After a self-demotion the shell query refetches, and Settings disappears.
4. Settings and Overview:
   - Settings appears only for admins and maps a 409 name to a field error.
   - Overview shows name, description, member count and the "services are coming" empty state.

**Patterns to follow:** `users-page.tsx` (DataTable with search); existing console-web dialogs.

**Test scenarios:**

- A viewer sees Overview and Members, no Settings and no edit controls, and has a Leave action.
- An admin adds Pat as editor through the dialog, and Pat appears in the list.
- An existing member shows as "Member" in the dialog and can't be picked.
- A search with no match shows the sign-in-first message.
- Covers AE3. As sole admin, Priya's role Select and Leave are disabled with the explanation.
- Covers AE6 and AE8. Rows with pending state show the text badge, and it clears on the next refetch after the row is synced.
- A role change that answers `last-admin` reverts the Select and shows the explanation.
- Settings renaming to a taken name shows the field error and keeps the input.
- Leave asks for confirmation, then lands on the next workspace or the R12 page.

**Verification:** console-web tests pass.

### U12. Platform pages

**Goal:** Dashboard, Workspaces list, Create dialog, and the read-only workspace detail with Overview, Members and Activity tabs and Archive/Restore (KTD21).

**Requirements:** R14, R15, R25, R26, R28, R29, R33, R30.

**Dependencies:** U9, U10.

**Files:**

- Create: `apps/console-web/src/routes/_app/dashboard.tsx`, `apps/console-web/src/routes/_app/workspaces.tsx`, `apps/console-web/src/routes/_app/workspaces.$workspaceId.tsx`, `apps/console-web/src/components/platform/{dashboard-page,workspaces-page,create-workspace-dialog,workspace-detail-page,activity-tab}.tsx`
- Modify: `apps/console-web/src/routes/_app/index.tsx` (landing only), `nav-items.ts`
- Test: matching `*.test.tsx`

**Approach:**

1. Workspaces is a DataTable with name, admins, member count and status, with search and a status filter.
2. Create is a Dialog with name, description and first admin (people search across console principals). A 409 name maps to the field error.
3. Detail uses Tabs. In it:
   - Members is read-only.
   - Activity is a cursor list.
   - Edit details opens a dialog.
   - Archive and Restore are confirmed actions.
   - Open workspace links to `/w/$id/overview`.
   - Archived workspaces hide Edit details and Archive, and show Restore. Open workspace stays and opens the read-only mode (U10).
   - While the workspace row is `sync = pending`, list and detail show an "Archive pending" or "Restore pending" text badge.

**Patterns to follow:** `users-page.tsx`; `settings.role-history.tsx` (cursor list).

**Test scenarios:**

- Covers R33. The Dashboard shows the counts and latest changes from the fake API, plus Create workspace.
- Covers R29. An empty Workspaces list offers Create workspace.
- Covers F2. Creating with a name and first admin closes the dialog and lists the new workspace.
- A duplicate name shows a field error.
- Covers AE4. An archived workspace's detail shows Restore and Open workspace, not Edit details or Archive. After restoring, they return.
- An archive whose push failed shows "Archive pending" until the workspace is synced.
- The Members tab has no edit controls.
- Activity shows a rename and a role change in order.
- Covers AE5. Open workspace on a workspace the admin isn't a member of opens it in admin mode.

**Verification:** console-web unit tests and `test:e2e` pass.

### U13. Docs and runbooks

**Goal:** Amend the authorization docs (R7) and give operators the cutover and sync runbooks.

**Requirements:** R7, R6, R5.

**Dependencies:** U3. Each doc change lands with the unit whose behavior it describes.

**Files:**

- Modify: `docs/adr/0002-openfga-authorization.md` (amendment section), `docs/access-control.md` (roles tables, object-level authorization paragraph, route table rows), `docs/privileged-access.md`, `docs/runbooks/openfga-cutover.md` (table cutover with `authz-copy`, gate, force), `docs/runbooks/access-review.md` (read holders from tables), `AGENTS.md` (the roles bullet: tables are the source, CronJob sync, new guards)
- Create: none

**Approach:**

- The privileged-access changes are those listed in R7.
- The runbook covers running `authz-copy` per environment after deploy, reading its difference output, and when `--force` is acceptable. Deploys still go through GitHub Actions.
- The sync section names the one health check: the last sync Job failed, or the summary line's oldest pending age is over 15 minutes. It makes that check part of the post-deploy routine. The CronJob's failed Jobs and that log line are its only failure signals this release.
- It notes that deleting `self_service` closes the console to staff, and that re-creating it with the same key restores the gate.

**Test expectation:** none, because this unit is documentation only. `route-matrix.e2e.test.ts` already checks the access-control table.

**Verification:** a reviewer can perform the TEST cutover from the runbook alone.

---

## Verification Contract

| Gate                                                | Command                                                                                                | Applies to        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------- |
| Database schema and migrations                      | `pnpm --filter @repo/database test`                                                                    | U1                |
| OpenFGA model                                       | `fga model test --tests apps/core-api/authz/model.fga.yaml`                                            | U2                |
| core-api unit and e2e (route matrix, object access) | `pnpm --filter core-api test`                                                                          | U2–U4, U6, U8, U9 |
| Real OpenFGA                                        | `pnpm --filter core-api test:openfga`                                                                  | U2–U4             |
| Charts                                              | `pnpm test:charts`                                                                                     | U5                |
| BFFs                                                | `pnpm --filter @repo/bff-core test`, `pnpm --filter console-api test`, `pnpm --filter portal-api test` | U7                |
| console-web                                         | `pnpm --filter console-web test`, `pnpm --filter console-web test:e2e`                                 | U7, U10–U12       |
| Repo-wide                                           | `pnpm typecheck`, `pnpm lint`, `pnpm format:check`                                                     | all               |

On the local stack (`compose.yaml`), run `authz-copy`, then `authz-reconcile` without `--repair`. It must report no drift before Phase 2 work is called done.

---

## Definition of Done

- Every unit's test scenarios exist and pass, and every gate in the Verification Contract is green.
- Every new core-api route has a route-matrix entry and an access-control table row in the same order, with the workspace caller kinds.
- After `authz-copy` on the local stack, each console admin and portal user holder decides every guard the same way as before (AE7).
- `self_service` ships off. With it off, only console admins reach the console.
- No file over 300 lines and no function over 50 lines in the changed code. No hard-coded colours in console-web CSS.
- Abandoned or experimental code from approaches that didn't pan out is removed from the diff.
- Docs named in U13 match the shipped behavior.
- No deploy to TEST or PROD and no cutover run without the user's explicit go-ahead.

---

## Scope Boundaries (planning)

### Deferred to Follow-Up Work

- Retiring the OpenFGA read path behind the cutover switch (KTD4, KTD9) once every environment has been cut over.
- Showing sync job runs (what each changed) in the console. They are recorded in role history, and Role History shows them.

### Considered and not built

- Refusing to delete `self_service`. Deleting it fails safe (the console closes to staff), only console admins can do it, and the runbook covers re-creating it. Revisit if it happens by accident.
- A Prometheus alert on a failed sync Job. The observability chart carries no alert rules today. The runbook's health check is the signal. Revisit when alerting exists.

- Triggering a sync run as soon as a push fails. The 5-minute schedule bounds the delay, and an early run would need core-api to start jobs, which the deploy account's permissions don't allow. Revisit if 5 minutes proves too long.
- A server-side "last used workspace". A browser-local value is enough for R23's landing. Revisit if people sign in from several machines and complain.
- Listing workspaces through OpenFGA `ListObjects`. The tables answer the switcher directly (R1).
