---
title: Console VPN-Only Access - Plan
type: feat
date: 2026-12-10
topic: console-vpn-only
artifact_contract: ce-unified-plan/v1
execution: code
---

# Console VPN-Only Access - Plan

## Goal Capsule

- **Objective:** In PROD the console (console-web and console-api on `CONSOLE_HOST`) answers only callers on the government VPN; everyone else gets a 403 from the edge. This plan covers SDG-786 (parent SDG-757, Technical Go-Live Criteria; follows SDG-785, which kept the console host open during maintenance).
- **Means:** One edge input, `CONSOLE_ALLOWED_RANGES`, read by Caddy as a `client_ip` matcher on the console site. Its value is a GitHub variable of the same name per environment, never committed. The portal and gateway hosts are untouched.
- **Stop Conditions:** Stop and ask if a step would change a GitHub, OpenShift or repository setting (including setting the variable itself), the loader bytes, `SHARED_UI_MAJOR`, or the production CSP's allowances.
- **Execution Profile:** One pull request, four units (U1–U4).
- **Scope note (widened):** SDG-786 asked for VPN-only access. The team chose to allow the whole B.C. government network instead (VPN included, but also offices and data centres), because the VPN's own egress ranges aren't known yet. Narrowing to the VPN later is a change to the `prod` environment's `CONSOLE_ALLOWED_RANGES` variable and a redeploy, no code change.
- **Ownership:** A person sets `CONSOLE_ALLOWED_RANGES` on the `prod` GitHub environment before the first PROD deploy that includes this change; until then PROD's deploy fails. PRs and test are open unless the variable is set there (set it on a PR to verify on and off the VPN).

---

## Product Contract

### Requirements

- R1. One input, `CONSOLE_ALLOWED_RANGES`: IPv4/IPv6 addresses or CIDRs, separated by spaces or commas. Unset means every address is allowed (today's behaviour) everywhere but PROD.
- R2. With ranges set, a console-host request whose client address is outside them answers `403` from the edge and never reaches console-web or console-api: `/api*` with a JSON body in the Nest error shape (`{"message":…,"error":"Forbidden","statusCode":403}`), every other path with a short plain-text message naming the VPN. The usual security headers apply (`no-store`).
- R3. The client address cannot be forged: it is the address the OpenShift router saw, not the caller's own `X-Forwarded-For` entries.
- R4. The portal and gateway hosts, `/shared-ui/*`, metrics and the TCP probes are unaffected.
- R5. PROD fails closed at deploy time (user-directed: a failed deploy rather than a console that refuses everyone, which would lock admins out of PROD setup): `scripts/deploy-values.sh` exits with an error naming `CONSOLE_ALLOWED_RANGES` for `ENVIRONMENT=prod` when it is unset.
- R6. Local dev (`console.sdg.localhost`) stays open by default and can be restricted with the same variable.

### Scope Boundaries

- No route-level (`haproxy.router.openshift.io/ip_allowlist`) restriction: the edge already routes by Host, and the route form would need a separate Ingress for the console host and drops refused connections with no answer.
- No change to console-web or console-api; IDIR sign-in and the `admin` role still apply behind the check.
- Narrowing PROD from the whole government network to the VPN's own egress ranges is a follow-up once the OCIO network team or Platform Services supplies them: a change to the `prod` variable.

---

## Planning Contract

### Key Technical Decisions

- **KTD1. At the edge, by `client_ip`.** The console site handles `not client_ip {$CONSOLE_ALLOWED_RANGES:0.0.0.0/0 ::/0}` first, before `collect_*` and `api_proxy`. Caddy expands a space-separated `{$VAR}` into one range per token (checked with `caddy adapt` on 2.11.9); unset falls back to every address, so the off config allows exactly what it does today.
- **KTD2. `trusted_proxies_strict`.** The production edge already trusts `private_ranges` as proxies (the router). Caddy's default reads `X-Forwarded-For` left to right, so a caller could put a VPN address first and be let in (reproduced locally: an allowed address sent in front of the real one was let in). Strict mode reads right to left and takes the first untrusted address: the one the router appended. It changes only Caddy's own `client_ip` (logs, this matcher); what portal-api receives in `X-Forwarded-For` is unchanged.
- **KTD3. Never an empty value.** A variable that is set but empty yields a matcher with no ranges, which refuses everyone. The chart renders `CONSOLE_ALLOWED_RANGES` only from a non-empty list, compose defaults it to `0.0.0.0/0 ::/0`, and the deploy script validates every entry.
- **KTD4. 403, not 404.** The console hostname is public anyway (DNS, certificate logs); a 403 that names the VPN tells an admin what to do.
- **KTD5. A GitHub variable, required for PROD.** (session-settled, user-directed: the ranges are kept out of the repository and its history.) `scripts/deploy-values.sh` passes `CONSOLE_ALLOWED_RANGES` (spaces or commas) as `edge.consoleAllowedRanges` when set and fails a prod deploy without it; no values file sets ranges. `scripts/setup-environments.sh` reports it missing for the `prod` scope (check only). Tests use documentation addresses (RFC 5737, RFC 3849) only.
- **KTD6. Risk to verify on a PR.** This works only if the router sees the real client address. If an upstream load balancer (the F5 in front of the cluster) replaces it, every request would come from one address; the on/off VPN check on a PR deploy (set `CONSOLE_ALLOWED_RANGES` on the PR scope, e.g. your VPN address `/32`) settles it before PROD relies on it. While a PR has it set, that PR's console smoke and console-web e2e checks fail from GitHub's runners, as expected.

---

## Implementation Units

### U1. Edge

- `apps/portal-web/caddy/common.caddy`: `(console_allowed_ranges)` snippet (KTD1, R2).
- `Caddyfile`: `trusted_proxies_strict`; the console site imports the snippet first. `Caddyfile.dev`: the console site imports it too.
- `apps/portal-web/src/console-access.test.ts` (helpers shared with `maintenance-mode.test.ts` in `src/test-support/caddyfile.ts`): the console site of both Caddyfiles imports it first, the portal and gateway sites never do, the production server block is strict.
- `compose.yaml`: `CONSOLE_ALLOWED_RANGES: ${CONSOLE_ALLOWED_RANGES:-0.0.0.0/0 ::/0}`.

### U2. Helm

- `charts/edge/values.yaml`: `consoleAllowedRanges: []`; `templates/deployment.yaml` renders `CONSOLE_ALLOWED_RANGES` (space-joined) only when non-empty, failing on an entry that is not an address or CIDR.
- `charts/edge/tests/console_access_test.yaml`; `charts/sdg/values.yaml` documents it.

### U3. Deploy input

- `scripts/deploy-values.sh`, `scripts/deploy-values.test.sh`, `scripts/charts-test.sh` (PROD rendered with ranges, PR and test open), `.github/workflows/reusable-deploy.yml`, `scripts/setup-environments.sh` (KTD5).

### U4. Smoke test and docs

- `scripts/images-smoke.sh`: an edge with ranges set refuses an outside `X-Forwarded-For` on the console host (403 for `/` and JSON 403 for `/api`), allows one inside, refuses a forged leading entry, and leaves the portal and gateway hosts as they were.
- `AGENTS.md`, `charts/README.md`, `DEVELOPER.md` (variables table and setup note); the SDG-785 notes that called this separate work now point here.

---

## Verification Contract

- `pnpm test:charts`, `scripts/deploy-values.test.sh`
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`
- portal-web: `vitest run src/console-access.test.ts src/maintenance-mode.test.ts src/csp-hashes.test.ts`
- `caddy adapt` of both Caddyfiles with the variable unset and set; `scripts/images-smoke.sh` (edge section)
- After merge-ready: the on/off VPN check on a PR deploy (KTD6), done by a person.

## Definition of Done

All of the above pass (or are reported as not runnable), a PROD deploy without `CONSOLE_ALLOWED_RANGES` fails (tested), and the docs name the variable, its format and what it blocks.
