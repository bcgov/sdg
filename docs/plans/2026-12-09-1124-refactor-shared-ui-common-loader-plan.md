---
title: Shared UI Common Loader - Plan
type: refactor
date: 2026-12-09
topic: shared-ui-common-loader
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Shared UI Common Loader - Plan

## Goal Capsule

- **Objective:** A site that embeds SDG's shared UI adds one script tag, one integrity value and one CSP allowance to get every shared element, and those elements always ship, update and roll back together as one release. This plan covers SDG-774 only.
- **Means:** One SRI-pinned loader, one signed manifest and one bundle under `/shared-ui/v<N>/` with one package-level major (Key Decisions; KTD1, KTD2), and the signing chain renamed to shared-ui with new keysets (KTD5, KTD6).
- **Authority:** The Product Contract governs scope and acceptance. The Planning Contract and Implementation Units govern how. SDG-775 (the `<sdg-footer>` element) is not active scope here: it builds on this plan and is planned separately.
- **Execution Profile:** One pull request, seven dependency-ordered units (U1–U7). U7 has a step only a person can do.
- **Stop Conditions:** Stop at U7's key-generation step and hand it to the user. Stop and ask if a production site turns out to embed `/shared-ui/header/v1/loader.js`, or if any step would change a GitHub or OpenShift setting (agents run the setup scripts only without `--apply`).
- **Ownership:** `ce-work` implements U1–U7, apart from U7's key generation, and runs the Verification Contract. The user generates the keysets and does the out-of-repo rollout steps (R14, in the High-Level Technical Design's rollout sequence).
- **Open blockers:** None for implementation. The PR can't deploy until the user stores the new `pr` key (R14).

---

## Product Contract

Product Contract preservation, three changes:

- R14 adds unsetting and restoring `TEST_URL` around the cutover (confirmed in the plan's scoping synthesis). It also names the pr, test and prod keysets as the rollout owner's, since the agent regenerates dev (approved in document review).
- The re-sign success criterion is narrowed to TEST, because PROD has never been released, so the PROD re-signer has no signing record to work from.
- KTD3 (exact names) and KTD9 (unset floors) resolve the two questions the brainstorm deferred to planning, so its Outstanding Questions section is removed.

Every other requirement is unchanged.

### Summary

shared-ui becomes one versioned product. The edge serves one loader, manifest and bundle at `/shared-ui/v1/`, and that bundle defines every shared element; today the only one is the header. Everything named "header" that really means shared-ui is renamed, including CI secrets, variables and OpenShift objects. The signing keysets are regenerated as part of the rename.

### Problem Frame

The header is served from `/shared-ui/header/v1/` with its own loader, manifest, bundles and signing chain. A shared footer is next (SDG-775). If each element keeps its own loader, partner sites carry a script tag, integrity value and CSP allowance per element, and the header and footer can drift onto different releases. Each page would also pay for two manifest fetches, two signature checks and two copies of the Preact runtime.

No production site embeds the header yet, so the path can move now without serving both layouts. After the first partner adopts it, the same move would require a new major and running both in parallel.

The cost is accepted: a breaking change to any element bumps the major for all of them, and header-only sites also download the other elements.

### Key Decisions

- **One loader, one manifest, one bundle, one major for all shared-ui elements.** Fewer integration points for implementers, and every element always ships on the same release. Governs R1–R4.
- **Rename the signing chain to shared-ui, not only the paths.** CI secrets, variables, signing-record artifacts, the re-sign workflow, setup scripts, OpenShift re-signer objects and the runbook all take shared-ui names, so the names match what they sign. (session-settled: user-directed — chosen over keeping the `HEADER_*` names: names should describe the whole bundle they sign.) Governs R10–R12.
- **Generate new keysets with the rename.** GitHub secrets can't be read back and the runbook deletes working copies of the primary keys, so the existing keys can't be moved under new names. The loaders are regenerated anyway, and nobody embeds them yet, so rotating now costs nothing extra. (session-settled: user-approved — chosen over promoting the offline backup keys to primary, which would leave every keyset without a backup.) Governs R12, R14.
- **Dated plans in `docs/plans/` stay as written.** They record decisions made when the header shipped, and rewriting them would misstate that history. This narrows the ticket's "no doc refers to it" criterion. (session-settled: user-approved — chosen over rewriting or annotating them.) Governs R15.
- **The loader's behaviour doesn't change.** Its short-circuit still checks whether `<sdg-header>` is already defined. SDG-775 decides what "already loaded" means once the bundle defines two elements. Governs R5.

### Requirements

**Paths and versioning**

- R1. Everything shared-ui serves lives under `/shared-ui/v<N>/`: `loader.js`, `manifest.json`, `loader.json` and `bundles/`. Nothing serves `/shared-ui/header/` anymore.
- R2. One package-level major and one set of served paths replace the header's `HEADER_MAJOR` and `HEADER_PATHS`. Each element keeps its own tags, attributes and events in its own contract.
- R3. Within a major, the loader's URL and bytes never change. A new release or rollback reaches a page on its next load with no change to the loader tag.

**Bundle and loader**

- R4. The CDN build produces one bundle entry that defines every shared-ui element by calling each element's define function. At first it defines only the header.
- R5. The loader still accepts only a manifest signed by its keyset that is unexpired and at or above the rollback floor, and still loads the bundle only if its hash matches. Its log messages say "shared-ui" where they mean the whole bundle.
- R6. A plain HTML page served over HTTPS renders the header after adding `/shared-ui/v1/loader.js` with its environment's integrity and `crossorigin="anonymous"`, and the browser logs no CSP errors.

**Edge, charts and local stack**

- R7. Only real files under `/shared-ui/v1/` (`loader.js`, `manifest.json`, `bundles/*`, on a 2xx or 304) get `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin`. Directories and 404s stay same-origin, and every other path keeps `same-origin`.
- R8. The edge and shared-ui Caddy configs, the `charts/edge` and `charts/shared-ui` templates, values and tests, and `compose.yaml` serve the new layout.

**In-repo consumers**

- R9. `<SdgHeader>` reads the loader's `{ src, integrity }` from `/shared-ui/v1/loader.json`. portal-web's Playwright config and e2e specs (`header-integrity.spec.ts`, `external-site.ts`) use the new paths.

**Signing chain and operations**

- R10. CI secrets and variables use shared-ui names in place of the `HEADER_*` names: the signing keys and key ids (environment and PR), the keyset, the rollback floors, the manifest TTL and build sequence. The signing-record artifacts use shared-ui names too.
- R11. The re-sign workflow (`.github/workflows/header-resign.yml`) and its concurrency group, the setup scripts (`scripts/setup-environments-header.sh` and the signing checks in `scripts/setup-environments.sh`), and the OpenShift re-signer objects created by `scripts/setup-openshift.sh` (service account, Role, RoleBinding and token Secret, plus the `OC_TOKEN_HEADER` secret that carries the token) all take shared-ui names.
- R12. New dev, pr, test and prod keysets are generated, and the regenerated loaders and `packages/shared-ui/loaders.lock.json` pin the new public keys.
- R13. `scripts/images-smoke.sh`, `scripts/compose-smoke.sh`, `scripts/header-manifest.test.sh` and `scripts/deploy-values.sh` work against the new paths and names. Scripts named after the header take shared-ui names.
- R14. The runbook (renamed from `docs/runbooks/shared-ui-header-signing.md` to a shared-ui name) and the PR description give the person doing the rollout these steps in order: generate the pr, test and prod keysets on a trusted workstation (the agent regenerates dev, per U7); store the `pr` key before the PR deploys; unset `TEST_URL` before the PR's tests run; store the test, prod and prod-resign secrets and variables and set the floors before merge; rerun `setup-openshift.sh --apply` and `setup-environments.sh --apply`; restore `TEST_URL` once the merge deploy serves the new manifest; delete the old `HEADER_*` secrets, variables and OpenShift objects after merge.

**Documentation**

- R15. Living docs describe shared-ui as a whole, with the new paths and names: `packages/shared-ui/README.md` (loader table, CSP section, setup steps), the shared-ui sections of `AGENTS.md`, `DEVELOPER.md` and the runbook. Apart from the dated plans in `docs/plans/`, no code, chart, script, workflow or doc refers to `/shared-ui/header/` or a `HEADER_*` CI secret or variable.

### Acceptance Examples

- AE1. **Covers R5.** Given the new prod loader, when the manifest's signature doesn't verify against the new prod keyset (including one signed by an old `HEADER_*` key), then the page shows no header and logs why.
- AE2. **Covers R5.** Given a floor set to sequence N, when the manifest served is for a release below N, the loader refuses it.
- AE3. **Covers R7.** Given a request for `/shared-ui/v1/` (a directory) or a missing file under it, the response stays `Cross-Origin-Resource-Policy: same-origin` with no `Access-Control-Allow-Origin`.
- AE4. **Covers R1.** Given any environment after rollout, a request for `/shared-ui/header/v1/loader.js` doesn't return the loader.

### Success Criteria

- `pnpm typecheck`, `pnpm lint`, `pnpm test:all`, `pnpm test:charts` and portal-web e2e pass. The existing loader and signing tests pass against the new paths and keysets.
- After merge, the scheduled re-sign workflow succeeds for TEST under the new names. It has a signing record to work from because the merge deploy created one.

### Scope Boundaries

- Any change to how the header looks or behaves.
- Adding the footer, and deciding the loader's "already loaded" check for a bundle with more than one element (SDG-775).
- Moving `<SdgHeader>`'s loader-injection code out of `src/header/react/`, or renaming the `src/header` folder (SDG-775 moves what the footer needs to share).
- Rewriting the dated plans in `docs/plans/`.
- Serving the old `/shared-ui/header/` layout alongside the new one: nothing in production depends on it.
- Considered and not built: a permanent test that fails if anything mentions `/shared-ui/header/`. R15 is a one-time cutover check (Verification Contract); a guard would earn its place only if the old path kept reappearing.
- Considered and not built: a compatibility path that keeps old loaders' remembered floors (`sdg-header:floor:*` in `localStorage`). No live site has them, and every new loader starts from the manifest's own floor.

### Dependencies / Assumptions

- No production site embeds the shared-ui loader yet. If one does, this change breaks it and needs a parallel major instead. PROD has never been released (no release tags, no `PROD_URL`).
- TEST's and PROD's floors (`0` today) carry over unchanged under the new variable names.
- A person with environment-admin access does the R14 steps. Agents only run the setup scripts without `--apply`.

### Sources / Research

- SDG-774 (Jira): scope and acceptance criteria this plan narrows.
- `docs/plans/2026-11-17-1242-feat-shared-ui-header-plan.md` and `docs/plans/2026-11-23-1149-feat-shared-ui-header-sri-plan.md`: the header and signed-loader design being generalized.
- `docs/runbooks/shared-ui-header-signing.md`: keyset generation, custody (primary keys exist only as GitHub secrets) and rotation steps reused by R12 and R14.
- `packages/shared-ui/src/header/contract.ts`: current `HEADER_MAJOR` and `HEADER_PATHS`.
- `packages/shared-ui/src/loader/loader.ts` and `packages/shared-ui/src/signing/manifest.ts`: hard-coded `/shared-ui/header/v<major>/` prefixes and the `<sdg-header>` short-circuit.
- `scripts/setup-openshift.sh`: the `header-resign` service account, Role and token Secret.
- `.github/workflows/reusable-tests.yml` (`header-expiry` job): verifies TEST's live manifest against the branch's committed keyset, which is why R14 unsets `TEST_URL` during the cutover.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **A package-level contract at `packages/shared-ui/src/contract.ts` owns `SHARED_UI_MAJOR` and `SHARED_UI_PATHS`.** Paths are relative to the shared-ui root: `v1/loader.js`, `v1/manifest.json`, `v1/loader.json`, `v1/bundles/`. `src/header/contract.ts` keeps only the header's tag, attributes, events and `return-to` helpers. The loader, signing code, build scripts and `load-script.ts` import from the package contract. Implementers don't need the major in code, so the package's public `header` and `header/react` exports drop `HEADER_MAJOR` and `HEADER_PATHS` and add nothing in their place. Covers R2.
- KTD2. **The CDN bundle entry moves to `packages/shared-ui/src/cdn.ts`** and calls `defineSdgHeader()` explicitly; `src/header/element/cdn.ts` is removed. The bundle file becomes `v1/bundles/shared-ui-<hash>.js`. The build still requires exactly one entry chunk, and `release.json` keeps its shape. Covers R4.
- KTD3. **Name map, chosen once and used everywhere.**

  | Was                                                                                                                                | Becomes                                                                                                                                |
  | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
  | `HEADER_SIGNING_KEY`, `HEADER_SIGNING_KEY_ID` (test, prod, prod-resign)                                                            | `SHARED_UI_SIGNING_KEY`, `SHARED_UI_SIGNING_KEY_ID`                                                                                    |
  | `HEADER_SIGNING_KEY_PR`, `HEADER_SIGNING_KEY_ID_PR` (repository)                                                                   | `SHARED_UI_SIGNING_KEY_PR`, `SHARED_UI_SIGNING_KEY_ID_PR`                                                                              |
  | `HEADER_FLOOR_TEST`, `HEADER_FLOOR_PROD` (repository variables)                                                                    | `SHARED_UI_FLOOR_TEST`, `SHARED_UI_FLOOR_PROD`                                                                                         |
  | `HEADER_KEYSET`, `HEADER_FLOOR`, `HEADER_TTL_DAYS`, `HEADER_BUILD_SEQUENCE`, `HEADER_DIR`, `HEADER_LOADER_INTEGRITY` (process env) | `SHARED_UI_KEYSET`, `SHARED_UI_FLOOR`, `SHARED_UI_TTL_DAYS`, `SHARED_UI_BUILD_SEQUENCE`, `SHARED_UI_DIR`, `SHARED_UI_LOADER_INTEGRITY` |
  | `OC_TOKEN_HEADER` (prod-resign)                                                                                                    | `OC_TOKEN_SHARED_UI`                                                                                                                   |
  | `reusable-deploy.yml` inputs `header_floor`, `header_version`, `header_signing_key`                                                | `shared_ui_floor`, `shared_ui_version`, `shared_ui_signing_key`                                                                        |
  | artifact `header-manifest-<env>`                                                                                                   | `shared-ui-manifest-<env>`                                                                                                             |
  | `.github/workflows/header-resign.yml` ("Header Re-sign", group `header-resign`)                                                    | `.github/workflows/shared-ui-resign.yml` ("Shared UI Re-sign", group `shared-ui-resign`)                                               |
  | `packages/shared-ui/scripts/dev-header.ts`                                                                                         | `packages/shared-ui/scripts/dev-shared-ui.ts`                                                                                          |
  | `scripts/header-manifest.sh`, `scripts/header-manifest.test.sh`, `scripts/setup-environments-header.sh`                            | `scripts/shared-ui-manifest.sh`, `scripts/shared-ui-manifest.test.sh`, `scripts/setup-environments-shared-ui.sh`                       |
  | OpenShift `header-resign` (ServiceAccount, Role, RoleBinding), Secret `header-resign-token`                                        | `shared-ui-resign`, `shared-ui-resign-token`                                                                                           |
  | field managers `header-deploy`, `header-resign`                                                                                    | `shared-ui-deploy`, `shared-ui-resign`                                                                                                 |
  | edge chart value `headerLoaderIntegrity`                                                                                           | `sharedUiLoaderIntegrity`                                                                                                              |
  | `reusable-tests.yml` job `header-expiry` ("Live header manifests")                                                                 | `shared-ui-expiry` ("Live shared-ui manifests")                                                                                        |
  | `docs/runbooks/shared-ui-header-signing.md`                                                                                        | `docs/runbooks/shared-ui-signing.md`                                                                                                   |
  | build constants `SDG_HEADER_KEYSET`, `SDG_HEADER_KEYS`                                                                             | `SDG_SHARED_UI_KEYSET`, `SDG_SHARED_UI_KEYS`                                                                                           |

  The ConfigMap `<release>-shared-ui-manifest`, the chart value `shared-ui.keyset` and the `prod-resign` environment already have neutral names and stay. Covers R10, R11, R13.

- KTD4. **The loader's function becomes `loadSharedUi` and its failure outcome `not-loaded`.** The `already-defined` and `loaded` outcomes and the `<sdg-header>` short-circuit stay (Key Decisions). Log messages say "shared-ui" for the manifest, bundle and loader, and keep "no header" only where they describe what the page shows. Covers R5.
- KTD5. **The manifest signature domain becomes `sdg-shared-ui-manifest-v1\n`.** It changes the signed bytes, but every loader and key is new anyway (Key Decisions), and a distinct domain stops any old header-signed payload from verifying under the new chain, even if a key were reused by mistake. Covers R5, AE1.
- KTD6. **The remembered floor's `localStorage` key becomes `sdg-shared-ui:floor:<keyset>:v<major>`.** It follows the rename. Old entries are left alone, per Scope Boundaries. Covers R5, AE2.
- KTD7. **The loaders are rebuilt twice.** U2 rebuilds them from the currently committed public keys, so loader, lock and determinism tests stay green while the code moves. U7 rebuilds them again after the new keysets are committed. Each rebuild updates `loaders.lock.json` and the dev integrity pinned in `compose.yaml` and `README.md`. Covers R12.
- KTD8. **The live-manifest CI check keeps failing hard; the cutover skips it by unsetting `TEST_URL`.** The check verifies TEST's manifest with the branch's committed keys, so it can't pass while TEST still serves the old chain. Unsetting the variable uses the skip path the job already has (it logs a notice) and needs no code change. Weakening the check to tolerate a 404 or an unknown key would hide the failure it exists to catch. Admin-merging past a red check was the other option. It would leave every other open PR red until the merge deploy too. Covers R14.
- KTD9. **The floor variables must be set before merge.** `sign-manifest.ts` refuses to sign when `SHARED_UI_FLOOR` is unset, so the merge deploy fails closed without `SHARED_UI_FLOOR_TEST`. `setup-environments-shared-ui.sh` sets both floors to `0` when they're unset, as the header script does today. Covers R14.

### High-Level Technical Design

Served layout before and after (the edge strips `/shared-ui/` before proxying to the shared-ui image):

| Edge path before                                    | Edge path after                             | Served by                                                |
| --------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------- |
| `/shared-ui/header/v1/loader.js`                    | `/shared-ui/v1/loader.js`                   | shared-ui Caddy: `/loaders/<SHARED_UI_KEYSET>/loader.js` |
| `/shared-ui/header/v1/manifest.json`                | `/shared-ui/v1/manifest.json`               | shared-ui Caddy: the mounted manifest ConfigMap          |
| `/shared-ui/header/v1/bundles/sdg-header-<hash>.js` | `/shared-ui/v1/bundles/shared-ui-<hash>.js` | shared-ui Caddy: `/srv`                                  |
| `/shared-ui/header/v1/loader.json`                  | `/shared-ui/v1/loader.json`                 | edge `shared_ui_loader_config` block                     |

Rollout sequence (R14). Code and people interleave, so the order matters:

```mermaid
sequenceDiagram
  participant Agent as ce-work
  participant Person as Rollout owner
  participant GH as GitHub settings
  participant CI as PR / Merge workflows
  Agent->>Agent: U1-U6 code, dev keyset, loaders from current keys
  Agent->>Person: Stop at U7: generate pr, test, prod keysets
  Person->>Agent: Commit keys/*.json (public only)
  Agent->>Agent: U7 rebuild loaders, lock, README, compose integrity
  Person->>GH: Store SHARED_UI_SIGNING_KEY_PR and _ID_PR, unset TEST_URL
  Person->>GH: Store test, prod, prod-resign keys and ids
  Person->>GH: From a PR-branch checkout: setup-openshift.sh --apply, then setup-environments.sh --apply (sets floors, OC_TOKEN_SHARED_UI)
  CI->>CI: PR deploy signs with the pr key, tests pass
  Person->>CI: Merge
  CI->>CI: Merge deploy signs TEST at /shared-ui/v1/, uploads shared-ui-manifest-test
  Person->>GH: Restore TEST_URL, delete HEADER_* secrets, vars, OpenShift objects
```

### Assumptions

- The ConfigMap's field-manager rename is harmless. The deploy and re-sign steps use merge patches with `--field-manager`, which record ownership but don't conflict across manager names. If a server-side apply conflict appears in the first TEST deploy, U4 falls back to keeping the old manager names.
- `scripts/setup-openshift.sh` creates the `shared-ui-resign` objects alongside the old `header-resign` ones and never deletes them; the person removes the old ones after merge (R14).

---

## Implementation Units

```mermaid
flowchart TB
  U1[U1 Package contract] --> U2[U2 Bundle, loader, signing]
  U2 --> U3[U3 Serving: Caddy, charts, compose]
  U2 --> U4[U4 CI workflows and scripts]
  U1 --> U5[U5 In-repo consumers]
  U3 --> U6[U6 Docs and runbook]
  U4 --> U6
  U5 --> U6
  U6 --> U7[U7 Keysets and loaders]
```

### U1. Package-level contract

**Goal:** Move the major and served paths from the header's contract to a package-level contract.

**Requirements:** R2; KTD1.

**Dependencies:** None.

**Files:**

- Create: `packages/shared-ui/src/contract.ts`, `packages/shared-ui/src/contract.test.ts`
- Modify: `packages/shared-ui/src/header/contract.ts`, `packages/shared-ui/src/header/contract.test.ts`, `packages/shared-ui/src/header/react/index.ts`, `packages/shared-ui/src/header/react/load-script.ts`, `packages/shared-ui/src/header/react/load-script.test.ts`, `packages/shared-ui/src/header/react/sdg-header.tsx` (doc comment), `packages/shared-ui/src/header/react/readme.test.ts`, `packages/shared-ui/src/header/react/sdg-header.test.tsx`

**Approach:**

- The new contract's doc comment carries the "one major for every element; a breaking change to any element bumps it" rule that today sits on `HEADER_MAJOR`.
- `DEFAULT_LOADER_CONFIG_URL` becomes `/shared-ui/v1/loader.json`, built from `SHARED_UI_PATHS.loaderConfig`.
- `readme.test.ts` asserts the README names `/shared-ui/${SHARED_UI_PATHS.loader}`. It goes red until U6 updates the README, which is expected inside one PR.

**Patterns to follow:** the existing `HEADER_PATHS` shape and doc comments in `packages/shared-ui/src/header/contract.ts`.

**Test scenarios:**

- `SHARED_UI_MAJOR` is a positive integer, and `SHARED_UI_PATHS` equals `{ loader: 'v1/loader.js', manifest: 'v1/manifest.json', loaderConfig: 'v1/loader.json', bundles: 'v1/bundles/' }`.
- The header contract no longer exports a major or paths. Its tag, attribute, event and `withReturnTo` tests are unchanged.
- `loadSdgHeader()` with no argument fetches `/shared-ui/v1/loader.json`.
- The `@repo/shared-ui/header/react` index exports no `HEADER_MAJOR` or `HEADER_PATHS`.

**Verification:** `@repo/shared-ui` typechecks, and the contract and load-script tests pass.

### U2. One bundle entry, loader and signing renames

**Goal:** Build one shared-ui bundle, and make the loader, signer and dev server use the new paths and names.

**Requirements:** R1, R3, R4, R5, R10 (process env names); KTD2, KTD3, KTD4, KTD5, KTD6, KTD7.

**Dependencies:** U1.

**Files:**

- Create: `packages/shared-ui/src/cdn.ts`
- Delete: `packages/shared-ui/src/header/element/cdn.ts`
- Rename: `packages/shared-ui/scripts/dev-header.ts` → `packages/shared-ui/scripts/dev-shared-ui.ts`
- Modify: `packages/shared-ui/scripts/vite-builds.ts`, `packages/shared-ui/vite.config.ts` (comment), `packages/shared-ui/src/loader/loader.ts`, `packages/shared-ui/src/loader/cdn.ts`, `packages/shared-ui/src/loader/build-constants.d.ts`, `packages/shared-ui/src/loader/floor-store.ts`, `packages/shared-ui/src/signing/envelope.ts`, `packages/shared-ui/src/signing/manifest.ts`, `packages/shared-ui/src/signing/verify.ts`, `packages/shared-ui/scripts/sign-manifest.ts`, `packages/shared-ui/scripts/keysets.ts`, `packages/shared-ui/scripts/generate-keys.ts` (example `--out` paths in comments), `packages/shared-ui/scripts/dev.ts`, `packages/shared-ui/Dockerfile` (comments), `packages/shared-ui/package.json` (description)
- Regenerate: `packages/shared-ui/loaders/*/loader.js`, `packages/shared-ui/loaders.lock.json`
- Test: `packages/shared-ui/src/loader/loader.test.ts`, `packages/shared-ui/src/loader/floor-store.test.ts`, `packages/shared-ui/src/loader/built-loader.test.ts`, `packages/shared-ui/src/loader/build-determinism.test.ts`, `packages/shared-ui/src/loader/lock.test.ts`, `packages/shared-ui/src/signing/signing.test.ts`, `packages/shared-ui/scripts/sign-manifest.test.ts`, `packages/shared-ui/src/header/element/sdg-origin.test.ts`, `packages/shared-ui/src/header/element/back-to-sdg.test.ts`

**Approach:**

1. Add `src/cdn.ts`, point `cdnBuildConfig` at it and name the output `${SHARED_UI_PATHS.bundles}shared-ui-[hash].js`.
2. `isBundlePath` accepts only `/shared-ui/v<major>/bundles/<file>`. The loader fetches `/shared-ui/v<major>/manifest.json`.
3. Rename the loader entry point and outcomes (KTD4), the build constants (KTD3), the signature domain (KTD5) and the floor storage key (KTD6).
4. `sign-manifest.ts` and `keysets.ts` read the `SHARED_UI_*` environment names (KTD3), and their error messages name the new variables.
5. Rename `scripts/dev-header.ts` to `scripts/dev-shared-ui.ts`, update its import in `scripts/dev.ts`, and have it serve the new paths.
6. Run `build:loaders` against the currently committed public keys (KTD7). Copy the new dev integrity into `compose.yaml` (`SHARED_UI_LOADER_INTEGRITY` arrives in U3, so do both together if U3 lands in the same commit).

**Patterns to follow:** the existing loader and signer tests. Change their expected strings and paths rather than restructure them.

**Test scenarios:**

- Covers AE1. A manifest signed with a dev key but under the old domain `sdg-header-manifest-v1\n` is refused, and the loader logs the refusal and resolves `not-loaded`.
- Covers AE2. A remembered floor above the manifest's sequence, stored under `sdg-shared-ui:floor:dev:v1`, makes the loader refuse the manifest.
- `isBundlePath('/shared-ui/v1/bundles/shared-ui-abc.js')` is true. `/shared-ui/header/v1/bundles/x.js`, `/shared-ui/v2/bundles/x.js` and `/shared-ui/v1/bundles/../x.js` are false.
- The loader requests `/shared-ui/v1/manifest.json` relative to its own script's origin.
- With `<sdg-header>` already defined, the loader resolves `already-defined` and fetches nothing.
- A valid manifest whose bundle hash doesn't match the served bytes leaves the page without a header after one retry, and is logged.
- The CDN build emits exactly one file under `v1/bundles/`, named `shared-ui-<hash>.js`, and `release.json`'s `bundle.path` is `/shared-ui/v1/bundles/shared-ui-<hash>.js`.
- `sign-manifest.ts release` with `SHARED_UI_FLOOR` unset fails with a message naming `SHARED_UI_FLOOR` and never prints a value. With the old `HEADER_*` names set and no `SHARED_UI_*` names, it fails the same way.
- The built loader for each keyset matches `loaders.lock.json`, and two builds of one commit are byte-identical.

**Verification:** `pnpm --filter @repo/shared-ui test` passes, and `pnpm --filter @repo/shared-ui build` emits `dist/cdn/v1/bundles/shared-ui-<hash>.js`.

### U3. Serving: Caddy, charts and compose

**Goal:** Serve the new layout through the shared-ui image, the edge, the charts and the local stack.

**Requirements:** R1, R6, R7, R8; KTD3; AE3, AE4.

**Dependencies:** U2.

**Files:**

- Modify: `packages/shared-ui/Caddyfile`, `apps/portal-web/caddy/common.caddy`, `apps/portal-web/caddy/Caddyfile`, `apps/portal-web/caddy/Caddyfile.dev` (comments), `charts/shared-ui/templates/deployment.yaml`, `charts/shared-ui/templates/configmap.yaml`, `charts/shared-ui/values.yaml`, `charts/edge/templates/deployment.yaml`, `charts/edge/values.yaml`, `compose.yaml`, `scripts/deploy-values.sh`, `scripts/charts-test.sh`
- Test: `charts/shared-ui/tests/shared_ui_test.yaml`, `charts/edge/tests/edge_test.yaml`, `charts/sdg/tests/shared_ui_test.yaml`

**Approach:**

- The shared-ui Caddyfile serves `/v1/loader.js` from `/loaders/{$SHARED_UI_KEYSET}/loader.js`, `/v1/manifest.json` from the mount, and `/v1/bundles/*` as immutable. There's no other change in behaviour.
- In `common.caddy`, `shared_ui_cross_origin` matches `^/shared-ui/v[0-9]+/(loader\.js|manifest\.json|bundles/[^/]+)$`, with the same deferral and status match. `shared_ui_loader_config` answers `/shared-ui/v1/loader.json` and reads `SHARED_UI_LOADER_INTEGRITY`.
- The edge chart value becomes `sharedUiLoaderIntegrity` (KTD3), set by `deploy-values.sh`. `charts-test.sh` greps the new environment names.

**Patterns to follow:** the existing chart tests and `charts-test.sh` expectations. Keep the "unset means 404" defaults the comments describe.

**Test scenarios:**

- With no keyset value, the shared-ui chart renders no `SHARED_UI_KEYSET` environment variable. With `keyset: test`, it renders `SHARED_UI_KEYSET=test`.
- With `sharedUiLoaderIntegrity` empty, the edge chart renders no `SHARED_UI_LOADER_INTEGRITY`. When it's set, the variable carries the value.
- The umbrella chart's per-environment values render the keyset and integrity for pr, test and prod.
- No rendered manifest contains `HEADER_KEYSET`, `HEADER_LOADER_INTEGRITY` or `/header/v1`.

**Verification:** `pnpm test:charts` passes. `scripts/images-smoke.sh` and `scripts/compose-smoke.sh` pass once U4 updates them.

### U4. CI workflows and operations scripts

**Goal:** Make deploy, test, re-sign and setup automation use the new paths and the KTD3 names.

**Requirements:** R1, R7, R10, R11, R13; KTD3, KTD8, KTD9; AE3, AE4.

**Dependencies:** U2.

**Files:**

- Rename: `.github/workflows/header-resign.yml` → `.github/workflows/shared-ui-resign.yml`, `scripts/header-manifest.sh` → `scripts/shared-ui-manifest.sh`, `scripts/header-manifest.test.sh` → `scripts/shared-ui-manifest.test.sh`, `scripts/setup-environments-header.sh` → `scripts/setup-environments-shared-ui.sh`
- Modify: `.github/workflows/reusable-deploy.yml`, `.github/workflows/pr-open.yml`, `.github/workflows/merge.yml`, `.github/workflows/release.yml`, `.github/workflows/reusable-tests.yml`, `scripts/setup-environments.sh`, `scripts/setup-openshift.sh`, `scripts/images-smoke.sh`, `scripts/compose-smoke.sh`
- Test: `scripts/shared-ui-manifest.test.sh`

**Approach:**

1. `reusable-deploy.yml` takes the renamed inputs and reads the renamed secrets and variables (KTD3). It uploads `shared-ui-manifest-<target>` and patches the ConfigMap under `shared-ui-deploy`.
2. `shared-ui-manifest.sh record` looks only for `shared-ui-manifest-<env>` artifacts, from `merge.yml`/`release.yml` and `shared-ui-resign.yml`.
3. `shared-ui-resign.yml` reads `SHARED_UI_FLOOR_TEST`/`_PROD`, `SHARED_UI_SIGNING_KEY` and `OC_TOKEN_SHARED_UI`. It uses the concurrency group `shared-ui-resign`, and its busy check still lists the Merge-group workflows.
4. `pr-open.yml`'s `triggers` list replaces `packages/shared-ui/src/header/contract.ts` with `packages/shared-ui/src/contract.ts`, so portal-web still rebuilds when the served paths change.
5. In `reusable-tests.yml`, the loader, manifest and bundle step checks `${BASE_URL}/shared-ui/v1`. It adds a check that `${BASE_URL}/shared-ui/header/v1/loader.js` isn't 200 and carries no `Access-Control-Allow-Origin`, and drops the old `sdg-header.js` check. The expiry job is renamed (KTD3) and keeps failing hard (KTD8).
6. `setup-openshift.sh` creates `shared-ui-resign` and `shared-ui-resign-token`. `setup-environments.sh` and its sourced script copy that token into `OC_TOKEN_SHARED_UI`, check the `SHARED_UI_*` keys and ids, set unset floors to `0` (KTD9) and keep refusing a repository-level `SHARED_UI_SIGNING_KEY`.
7. `images-smoke.sh` and `compose-smoke.sh` probe `/v1/…` and `/shared-ui/v1/…`, and assert that `/shared-ui/header/v1/loader.js` is a 404 that stays same-origin.

**Execution note:** most of this is workflow YAML and shell. Prove it with `scripts/shared-ui-manifest.test.sh`, the smoke scripts, and the setup scripts run without `--apply`. Never pass `--apply`.

**Test scenarios:**

- `shared-ui-manifest.sh verify` accepts a manifest signed with the committed dev key and refuses one with a bad signature, naming the reason.
- `record` ignores a `header-manifest-test` artifact and an artifact from an unexpected workflow, and picks the newest `shared-ui-manifest-test` from `merge.yml` or `shared-ui-resign.yml`.
- Covers AE3. `images-smoke.sh`: `/v1/` (directory) and `/v1/missing.js` carry no `Access-Control-Allow-Origin` and keep `Cross-Origin-Resource-Policy: same-origin`, while `/v1/loader.js` has both cross-origin headers and `Cache-Control: no-cache`.
- Covers AE4. `compose-smoke.sh`: `/shared-ui/header/v1/loader.js` is a 404, and `/shared-ui/v1/loader.json` returns `{ src: '/shared-ui/v1/loader.js', integrity: <dev lock integrity> }`.
- Run without `--apply`, `setup-environments.sh` lists the `SHARED_UI_*` secrets and variables as missing and changes nothing.

**Verification:** `scripts/shared-ui-manifest.test.sh` passes, and so do both smoke scripts locally. A search of `.github/` and `scripts/` finds no `HEADER_*` names, `header-resign` or `header-manifest`.

### U5. In-repo consumers

**Goal:** Make portal-web preload and test against the new loader path.

**Requirements:** R6, R9.

**Dependencies:** U1.

**Files:**

- Modify: `apps/portal-web/index.html`, `apps/portal-web/playwright.config.ts`, `apps/portal-web/e2e/external-site.ts`, `apps/portal-web/e2e/header-integrity.spec.ts`
- Test: `apps/portal-web/src/main.test.tsx`

**Approach:**

- The preload `<link>` points at `/shared-ui/v1/loader.js`. Playwright's web-server readiness URL becomes `http://localhost:5180/v1/manifest.json`.
- `external-site.ts`'s plain HTML page loads `/shared-ui/v1/loader.js` with integrity and `crossorigin="anonymous"`. That page is R6's proof.

**Patterns to follow:** the existing `header-integrity.spec.ts` interception of the manifest route.

**Test scenarios:**

- `main.test.tsx`: `index.html` contains exactly the new preload `<link>`.
- e2e: the external plain-HTML page renders `<sdg-header>` from `/shared-ui/v1/loader.js` and logs no CSP violation.
- e2e: when a tampered manifest is served at `/shared-ui/v1/manifest.json`, no header renders.

**Verification:** portal-web's unit tests and its e2e suite pass.

### U6. Docs and runbook

**Goal:** Make living docs describe shared-ui as one product, and give the rollout owner the R14 steps.

**Requirements:** R14, R15; KTD3, KTD8, KTD9.

**Dependencies:** U3, U4, U5.

**Files:**

- Rename: `docs/runbooks/shared-ui-header-signing.md` → `docs/runbooks/shared-ui-signing.md`
- Modify: `packages/shared-ui/README.md`, `AGENTS.md`, `DEVELOPER.md`

**Approach:**

- README: the loader table lists the new paths and integrities (KTD7). The CSP section covers shared-ui as a whole. The setup steps give one script tag for every element.
- AGENTS.md: rewrite the shared-ui bullets. Use `/shared-ui/v<SHARED_UI_MAJOR>/`, the package contract (KTD1), the single bundle entry (KTD2), the renamed workflow and the major-bump rule for any element.
- Runbook: apply the KTD3 names throughout, and add a one-time "SDG-774 cutover" section that lists the R14 steps in the order of the High-Level Technical Design sequence. The section says the setup scripts must run from a checkout of the PR branch after U7, because main's copies set only the old `HEADER_*` names (KTD9). It also says that open PRs based on the old main need a rebase once the old secrets are deleted.
- DEVELOPER.md: update the secrets and OpenShift tables, the setup checklist step names and every link to the renamed runbook.

**Test expectation:** none — docs only. `readme.test.ts` from U1 checks the README's loader path.

**Verification:** the Verification Contract's cutover search finds nothing. The README test passes.

### U7. New keysets and final loaders

**Goal:** Pin the new public keys in the loaders every environment serves.

**Requirements:** R12, R14; KTD7.

**Dependencies:** U6 and the user's key generation.

**Files:**

- Regenerate: `packages/shared-ui/keys/dev.json`, `packages/shared-ui/keys/dev.private.json`, `packages/shared-ui/loaders/*/loader.js`, `packages/shared-ui/loaders.lock.json`
- Provided by the user: `packages/shared-ui/keys/pr.json`, `packages/shared-ui/keys/test.json`, `packages/shared-ui/keys/prod.json`
- Modify: `compose.yaml` (dev integrity), `packages/shared-ui/README.md` (loader table)

**Approach:**

1. Regenerate the dev keyset with `generate-keys dev`.
2. **Stop and hand off.** The user runs the runbook's keyset generation for pr, test and prod on their workstation, with private keys outside the repo, then commits only the public `keys/*.json`. Never generate, read or handle a pr, test or prod private key.
3. Rebuild the loaders, then update the lock, the README loader table and compose's dev integrity from the lock.

**Test scenarios:**

- Each `keys/<keyset>.json` holds exactly two public keys with ids `<keyset>-primary-<date>` and `<keyset>-backup-<date>`, and no private key components.
- Each committed loader matches its lock entry and embeds only its own keyset's keys (existing built-loader and lock tests).

**Verification:** `pnpm --filter @repo/shared-ui test` passes, and no file under `packages/shared-ui/keys/` other than `dev.private.json` contains a `d` (private) JWK member.

---

## Verification Contract

| Gate            | Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Proves                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Types           | `pnpm typecheck`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | U1, U2 compile across the monorepo               |
| Lint and format | `pnpm lint`, `pnpm format:check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | No new warnings                                  |
| Unit tests      | `pnpm test:all`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | U1, U2, U5 unit scenarios, readme and lock tests |
| Charts          | `pnpm test:charts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | U3 chart scenarios                               |
| Manifest helper | `scripts/shared-ui-manifest.test.sh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | U4 verify and record scenarios                   |
| Images          | `scripts/images-smoke.sh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | AE3, R7, capabilities still dropped              |
| Local stack     | `scripts/compose-smoke.sh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | AE4, the loader config, R8                       |
| e2e             | portal-web's Playwright suite (`pnpm test:e2e`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | R6, R9                                           |
| Setup preview   | `scripts/setup-environments.sh` and `scripts/setup-openshift.sh` without `--apply`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | U4 step 6 reports the KTD3 names                 |
| Cutover search  | tracked-file search (`git grep`, excluding `docs/plans/`) for `/shared-ui/header/`, `header/v1/`, every KTD3 "Was" name (`HEADER_SIGNING_KEY`, `HEADER_FLOOR`, `HEADER_KEYSET`, `HEADER_TTL_DAYS`, `HEADER_BUILD_SEQUENCE`, `HEADER_DIR`, `HEADER_LOADER_INTEGRITY`, `HEADER_MAJOR`, `HEADER_PATHS`, `OC_TOKEN_HEADER`, `SDG_HEADER_KEY`, `header-resign`, `header-manifest-`, `header-manifest.sh`, `headerLoaderIntegrity`). The header contract's `HEADER_TAG`, `HEADER_ATTRIBUTES` and `HEADER_EVENTS` stay. The only allowed match is the old domain string in U2's AE1 test | R15                                              |

After merge, the user confirms the following by hand (not part of the PR's done state):

- The merge deploy signs TEST at `/shared-ui/v1/manifest.json`.
- `shared-ui-resign.yml` succeeds for TEST on its next run.
- With `TEST_URL` restored, the live-manifest job passes.

## Definition of Done

- U1–U7 are complete and every Verification Contract gate passes on the branch.
- `packages/shared-ui/keys/{pr,test,prod}.json` hold the user's new public keys, and the committed loaders and lock pin them.
- The PR description carries the R14 steps in order, with a link to the runbook's cutover section.
- Nothing outside `docs/plans/` refers to the old path or the old names (R15).
- No dead code from abandoned approaches is left: no unused `HEADER_*` aliases, no leftover `src/header/element/cdn.ts`, and no compatibility shims for the old paths.
