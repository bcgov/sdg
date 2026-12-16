---
title: Access Control Matrix, Privileged Access and Access Review - Plan
type: feat
date: 2026-12-14
topic: access-control-matrix
artifact_contract: ce-unified-plan/v1
execution: code
---

# Access Control Matrix, Privileged Access and Access Review - Plan

## Goal Capsule

- **Objective:** Resolve ISRA PR.AC-1 and PR.AC-4 (SDG-761) with a route authorization matrix, tests driven by it
  (SDG-766, negative authorization; SDG-767, BOLA/IDOR) and a quarterly access review, and document privileged access
  (SDG-764). Parent SDG-757 (Technical Go-Live Criteria); both block SDG-765 (Update STRA).
- **Means:** Three docs (`docs/access-control.md`, `docs/privileged-access.md`, `docs/runbooks/access-review.md`) and
  core-api e2e tests that read one machine-readable matrix, enumerate the app's real routes and check every route
  against every kind of caller.
- **Stop Conditions:** Stop and ask before changing a GitHub, OpenShift, Keycloak or repository setting, before adding
  real test accounts or credentials anywhere, and before putting any person's name or contact details in the
  repository.
- **Execution Profile:** One pull request, four units (U1–U4). Plan, docs and code are committed together.
- **Ownership:** People, not this change, collect each system's privileged-access holders into Jira (SDG-764), run the
  first access review (SDG-761's "one completed review record"), and settle the review owner and sign-off.

---

## Product Contract

### Requirements

- R1. One documented matrix of every core-api route against six caller kinds: anonymous, portal user, console user
  without `admin`, console admin, registered and enabled service account, unregistered or disabled service account.
- R2. A test fails when the app registers a route the matrix doesn't cover, or the matrix lists a route the app doesn't
  register (SDG-761: "a new route can't ship without an entry").
- R3. Every route × caller kind answers as the matrix says: 401 or 403 where denied; neither (and no 5xx) where admitted.
- R4. A denial carries no data: its body is only Nest's error shape (`statusCode`, `message`, `error`). A denied write
  changes nothing in the database (SDG-766).
- R5. Variants are refused the same way (SDG-766): trailing slash, different casing, an unregistered method, and expired,
  not-yet-valid, wrong-issuer, tampered-signature, `alg: none` and HMAC-signed tokens.
- R6. Each route is reachable only through the front door the matrix names (portal BFF, console BFF, gateway or none),
  checked against the forwarders' own path classification.
- R7. Two residents each get only their own record from every resident-facing route, whatever id they send (SDG-767).
- R8. The docs' matrix stays in step with the test's matrix (a test compares them).
- R9. No names or contact details in the repository: holder lists live in Jira; the docs name roles and the system
  that grants each one.

### Scope Boundaries

- ZAP's Access Control add-on is out: it needs real BCSC and IDIR test accounts per role. The matrix tests cover the
  same checks; the docs say so for the STRA.
- The BFF, gateway-api and edge refusals stay covered by their existing tests (`packages/bff-core`,
  `apps/gateway-api/test/e2e`, portal-web's edge tests, `scripts/images-smoke.sh`); R6 ties core-api's routes to them.
- No change to any guard, route or setting: this change documents and tests what exists. A test that finds a gap stops
  the work for a decision (Stop Conditions).

---

## Planning Contract

### Key Technical Decisions

- **KTD1. The matrix is test data, not runtime code.** `apps/core-api/test/e2e/route-matrix.ts` holds one entry per
  method and path (`METHOD /path` with Nest's `:param` syntax), its guard, its front door and the expected answer per
  caller kind (`ok`, 401, 403). Guards stay the single source of enforcement.
- **KTD2. Routes are read from Express.** Express 5's `router.stack` lists every registered route with its path and
  method (checked in the test app). Controller routes register one method each; Nest's prefix-exclusion entries
  register every method and are skipped. Swagger (`/api/docs*`, non-production only) is excluded and named in the test.
- **KTD3. "Admitted" means the guard let it through.** Status not 401, 403 or 5xx; a 400 for an empty body or a 404 for a
  made-up id is the handler's answer after authorization, which is what the test needs. Path parameters use ids that
  don't exist, so the admin pass changes nothing either.
- **KTD4. Unchanged database by snapshot.** Every table in the `core` schema is read (ordered) before and after the
  denied writes and compared.
- **KTD5. Front doors from the forwarders.** `classifyPath` from `@repo/server-core/forwarding` with each front door's
  audiences (portal BFF `portal` + `shared`, console BFF `console` + `shared`, gateway `gateway`); a path no forwarder
  classifies (`/internal/*`, `/healthz/*`) has front door `none`.
- **KTD6. The docs' table is parsed.** `docs/access-control.md`'s core-api table has one row per method and path, in the
  matrix's notation, so a test can read it and compare.

---

## Implementation Units

### U1. Docs

- `docs/access-control.md` (SDG-761): identities, token checks, revocation, guards, the route matrix by layer, and how
  each part is tested. `docs/privileged-access.md` (SDG-764): roles and accounts per system, break-glass, process.
  `docs/runbooks/access-review.md`: the quarterly review, with Jira as the record.
- `docs/runbooks/secrets-rotation.md`: its backup-key review becomes a step of the access review.
  `docs/asset-register.md`, `docs/data-at-rest.md`: links.

### U2. Matrix and completeness (R1, R2, R8)

- `apps/core-api/test/e2e/route-matrix.ts`: the matrix and caller kinds.
- `apps/core-api/test/e2e/route-matrix.e2e.test.ts`: registered routes equal the matrix; the docs' table equals it.

### U3. Authorization by route and caller (R3–R6)

- Same test file family: every route × caller kind (R3), denial bodies and the database snapshot (R4), the variants
  (R5) and front doors (R6). Shared setup (callers, tokens, registry entries) in `test/e2e/support/callers.ts`.

### U4. Object-level access (R7)

- `apps/core-api/test/e2e/object-access.e2e.test.ts`: residents A and B, each signed in, get only their own
  `/api/v1/shared/me` and `/api/v1/portal/profile`, with the other's principal id sent as a query, a header and a body.

---

## Verification Contract

- `pnpm --filter @repo/core-api test`
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`
- After merge: a person runs the first access review and records it in Jira; the docs are linked from SDG-761 and
  SDG-764.

## Definition of Done

All of the above pass; removing a matrix entry, adding a route without one, or changing a guard fails a test; the
docs name no person.
