---
title: Maintenance Mode - Plan
type: feat
date: 2026-12-10
topic: maintenance-mode
artifact_contract: ce-unified-plan/v1
execution: code
---

# Maintenance Mode - Plan

## Goal Capsule

- **Objective:** PROD can be deployed, scanned and reported on (the STRA's production tasks) without showing residents or staff a working service. This plan covers SDG-785 (parent SDG-757, Technical Go-Live Criteria).
- **Means:** One edge (Caddy) switch, `MAINTENANCE_MODE`. On, the edge answers the portal and gateway hosts' `/api*` with a JSON 503 and serves a static placeholder page on the portal host. The console host is never affected. Off or missing, nothing changes.
- **Stop Conditions:** Stop and ask if a step would change a GitHub, OpenShift or repository setting, the loader bytes, `SHARED_UI_MAJOR`, or the production CSP's allowances.
- **Execution Profile:** One pull request, four units (U1–U4).
- **Ownership:** PROD starts in maintenance: with `MAINTENANCE_MODE` unset, `scripts/deploy-values.sh` turns it on for prod. Launch is a person setting `MAINTENANCE_MODE=false` on the `prod` GitHub environment and redeploying. PRs and test are off unless set to `true`.

---

## Product Contract

### Summary

An environment in maintenance mode answers every request the edge would send to a public app with a placeholder: browsers on the portal host get a plain "not available yet" page, and API callers on the portal and gateway hosts get a 503. The console host works as usual. The apps still deploy and run behind the edge, so the production pipeline (images, Helm, migrations, monitoring, scans) completes as usual.

### Requirements

- R1. One switch, `MAINTENANCE_MODE`, read by the edge. `on` turns maintenance on; unset (or `off`) leaves the edge exactly as before. Missing config is never an error.
- R2. In maintenance, `/api` and `/api/*` on the portal and gateway hosts answer `503` with a JSON body in the Nest error shape (`{"message":…,"error":"Service Unavailable","statusCode":503}`), `Retry-After: 3600` and the usual security headers. No request reaches portal-api or gateway-api.
- R3. In maintenance, every other path on the portal host answers `503` with one static HTML placeholder (plus its stylesheet, `200`), `Retry-After: 3600` and `X-Robots-Tag: noindex`. No request reaches portal-web.
- R4. The placeholder does not imply the service is launched: no sign-in, links into the app, header or footer; it says the site is not available yet. Layout (user-directed): one centred column with the SDG logo (portal-web's favicon mark, inline SVG), an `<h1>` "SDG", the statement and the gov.bc.ca link.
- R5. The placeholder meets the production CSP with no new allowance: no inline script or style, no `style` attributes, only same-origin assets. It is accessible: `lang`, a `<title>`, a `<main>` landmark with one `<h1>`, sufficient contrast, readable on narrow screens.
- R6. The gateway host keeps its non-API answer (the JSON 404); only its `/api*` changes.
- R6a. The console host (`CONSOLE_HOST`, locally `console.sdg.localhost`) is never affected: its UI and `/api*` work as usual with the flag on (KTD7). Tests prove it: portal-web's `src/maintenance-mode.test.ts` (no maintenance import in the console site of either Caddyfile), the edge chart's `maintenance_test.yaml` (console host and upstreams unchanged with the flag on) and `scripts/images-smoke.sh` (console-web's shell and console-api's 401 through an edge with the flag on).
- R7. What keeps working in maintenance (see KTD3): `/shared-ui/*` (other sites load the header and footer from the portal host, and the Shared UI Re-sign workflow reads the live manifest), the edge's `/shared-ui/v1/loader.json`, the metrics listener (`:3003`) and the TCP probes.
- R8. Deployable per environment without a code change: the `MAINTENANCE_MODE` GitHub variable (`true`/`false`, any scope) becomes `edge.maintenanceMode` in `scripts/deploy-values.sh`, which the edge chart renders as `MAINTENANCE_MODE=on`.

### Scope Boundaries

- No bypass (IP allow-list, secret header or cookie) to reach the real UI while in maintenance. If the STRA work needs the real UI in PROD, that is a follow-up.
- No change to the apps themselves; they keep running behind the edge.
- No change to the chart defaults: the per-environment default (on for prod) lives in `scripts/deploy-values.sh`, which always outputs `edge.maintenanceMode`.

---

## Planning Contract

### Key Technical Decisions

- **KTD1. At the edge, by snippet import.** Like telemetry (`import collect_{$TELEMETRY:off}`), the portal site imports `maintenance_{$MAINTENANCE_MODE:off}` and the gateway site `maintenance_api_{$MAINTENANCE_MODE:off}` (gateway). The `_off` snippets are empty, so the off config is the current config. A value other than `on`/`off` fails Caddy's start (as `TELEMETRY` does); the chart renders only `on`, and the deploy script validates its input.
- **KTD2. Handles, not rewrites.** The snippets add `handle` blocks: `handle /api*` responds 503 before `api_proxy`'s `reverse_proxy` runs (directive order: `handle` before `reverse_proxy`), and `handle @maintenance_page` (every path but `/api*` and `/shared-ui/*`) serves the placeholder with `file_server { status 503 }`. Both respond, so the proxies after them never run.
- **KTD3. `/shared-ui/*` stays open.** shared-ui is served to other sites through one SRI-pinned loader; switching it off would break their header and footer and stall the Shared UI Re-sign workflow's live check. It is a public, credential-free asset path, so serving it does not imply the portal is launched. The placeholder does not use the header or footer (no script at all).
- **KTD4. Static files in the edge image.** `apps/portal-web/caddy/maintenance/` (`index.html`, `maintenance.css`) is copied to `/etc/caddy/maintenance` and mounted read-only in compose. The stylesheet is served at `/maintenance.css` (200); every other page path gets `index.html` with 503.
- **KTD5. PROD fails closed.** (session-settled: user-directed.) With `MAINTENANCE_MODE` unset, `scripts/deploy-values.sh` outputs `edge.maintenanceMode: true` for prod and `false` for PRs and test, so forgetting the variable can never launch PROD early. Launch is setting `MAINTENANCE_MODE=false` on the `prod` GitHub environment and redeploying. The chart value stays `false` (a direct `helm install` is off). `oc set env deployment/<release>-edge MAINTENANCE_MODE=on|off` switches at once, until the next deploy.
- **KTD7. The console host is out of scope of the flag.** (session-settled: user-directed, a scope change during implementation.) The console is gated to IDIR admins (console-api refuses anyone without the `admin` client role) and is needed to finish PROD's setup, so it stays fully usable in maintenance. Restricting console access to the VPN is a separate follow-up task, not part of SDG-785. Still one flag.
- **KTD6. 503 + `Retry-After` + `noindex`.** Crawlers and monitors read 503 as "temporarily unavailable", nothing caches the placeholder (`security_headers` defaults to `no-store`), and ending maintenance is immediate.

---

## Implementation Units

### U1. Edge snippets and placeholder

- `apps/portal-web/caddy/common.caddy`: `maintenance_off`, `maintenance_on`, `maintenance_api_off`, `maintenance_api_on`.
- `Caddyfile` and `Caddyfile.dev`: import them in the portal and gateway sites; the console site imports neither (KTD7).
- `apps/portal-web/src/maintenance-mode.test.ts`: reads both Caddyfiles and `common.caddy` and checks which site imports what (console: nothing).
- `apps/portal-web/caddy/maintenance/index.html`, `maintenance.css`; `Dockerfile` copies them; `compose.yaml` mounts them.

### U2. Helm

- `charts/edge/values.yaml`: `maintenanceMode: false`; `templates/deployment.yaml` renders `MAINTENANCE_MODE=on` only when true.
- `charts/edge/tests/maintenance_test.yaml` (edge_test.yaml is already long): unset by default, `on` when set, console host and upstreams unchanged when on.
- `charts/sdg/values.yaml`: documents `edge.maintenanceMode` (default false).

### U3. Deploy input

- `scripts/deploy-values.sh`: `MAINTENANCE_MODE` (`true`/`false`/unset, validated) → `edge.maintenanceMode`; unset is `true` for prod, `false` otherwise.
- `scripts/deploy-values.test.sh`: off by default, on when `true`, rejects other values.
- `.github/workflows/reusable-deploy.yml`: pass `vars.MAINTENANCE_MODE`.

### U4. Smoke test and docs

- `scripts/images-smoke.sh`: an edge with `MAINTENANCE_MODE=on` answers 503 JSON on portal and gateway `/api*`, serves the placeholder (503, CSP without `unsafe-inline`), keeps `/shared-ui/`, the gateway's 404, and the console host's console-web shell and console-api 401.
- `AGENTS.md`, `charts/README.md`, `DEVELOPER.md` (variables table): one short note each.

---

## Verification Contract

- `pnpm test:charts` (helm lint, helm-unittest incl. `maintenance_test.yaml`, kubeconform, deploy-values cases)
- `scripts/deploy-values.test.sh`
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`
- `vitest run src/maintenance-mode.test.ts src/csp-hashes.test.ts` in portal-web (the latter still finds three production `security_headers` lines with the hashes)
- Caddy config: `caddy adapt`/`validate` of both Caddyfiles with maintenance on and off (via the edge image built with podman, since caddy isn't installed locally), plus a run of the image with `MAINTENANCE_MODE=on` checking R2, R3, R6, R7 with curl.

## Definition of Done

All of the above pass (or are reported as not runnable), and the docs name the switch, what it blocks and what stays open.
