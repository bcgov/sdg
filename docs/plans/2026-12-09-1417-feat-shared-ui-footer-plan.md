---
title: Shared UI Footer - Plan
type: feat
date: 2026-12-09
topic: shared-ui-footer
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Shared UI Footer - Plan

## Goal Capsule

- **Objective:** A site that already loads SDG's shared UI adds one element and gets the B.C. government footer: the same content as the BCDS footer, the same width as the SDG header, and updated with every shared-ui release with no redeploy on the site's side. This plan covers SDG-775.
- **Means:** A `<sdg-footer>` element in the existing shared-ui bundle (SDG-774's single loader, manifest and bundle under `/shared-ui/v1/`), plus an `<SdgFooter>` React wrapper that portal-web adopts in place of its own footer.
- **Authority:** The Product Contract governs scope and acceptance. Where it differs from the SDG-775 ticket, this Product Contract wins (Key Decisions).
- **Stop Conditions:** Stop and ask if any step would change a loader's bytes (`loaders.lock.json` integrity), `SHARED_UI_MAJOR`, the header's attributes, slots, events or `preload.css`, or a GitHub or OpenShift setting.
- **Execution Profile:** One pull request, six dependency-ordered units (U1–U6).
- **Ownership:** `ce-work` implements U1–U6 and runs the Verification Contract. No rollout step needs a person: the next signed release carries the footer to every environment.
- **Open blockers:** None.

---

## Product Contract

Product Contract preservation, two changes made at planning:

- R2 named a BCDS "Contact us" link. BCDS 0.9.1's footer has no such link in its contact block: it has a sentence with "Call, email or text us" and "find a service centre" links. R2 now matches BCDS (confirmed in the plan's scoping synthesis).
- The two Outstanding Questions are answered by KTD1, KTD2 and KTD4, so that section is removed.

Every other requirement is unchanged.

### Summary

shared-ui gains a second element, `<sdg-footer>`, shipped in the same bundle and loaded by the same loader tag as `<sdg-header>`. It shows the BCDS footer's fixed content plus the site's own links, and its contents line up with the header's at every width. A site can set only its links and `fluid`. React apps in this repo use `<SdgFooter>`, and portal-web replaces its local footer with it.

### Problem Frame

Partner sites get the SDG header from shared-ui but no matching footer, so each site builds its own and they drift apart in content and width. The portal itself is no exception: `apps/portal-web/src/components/site-footer` wraps the BCDS `Footer` with gov.bc.ca's Disclaimer, Privacy, Accessibility and Copyright links, and a fix there (such as its 320px overflow patch) reaches no other site.

Source ticket: [SDG-775](https://citz-csbcsp.atlassian.net/browse/SDG-775). Builds on SDG-774 (`docs/plans/2026-12-09-1124-refactor-shared-ui-common-loader-plan.md`).

---

### Key Decisions

- **The React wrapper takes the site's link elements as children, not a `links` data prop.** Sites keep full control of `target`, `rel`, `aria-label` and router links, as the element's contract promises, and portal-web's links keep opening in a new tab. This matches how `<SdgHeader>` takes its nav links. Governs R12. (session-settled: user-directed — chosen over the ticket's `links={[{ label, href }]}` prop and over optional `target`/`rel`/`ariaLabel` fields on it: a `{ label, href }` item can't express portal-web's new-tab links, and a data prop can't carry router links.)
- **Only breaking contract changes bump `SHARED_UI_MAJOR`.** Adding an attribute, slot, event or element is a release within the current major. Governs R4. (session-settled: user-directed — chosen over the ticket's rule that adding an attribute, slot or event also bumps the major: every bump changes every embedding site's loader URL and integrity and means serving two majors.)
- **The footer's content is fixed and matches BCDS.** The land acknowledgement, logo, contact link, link-list heading and copyright follow the BCDS footer (`@bcgov/design-system-react-components` 0.9.1), so a site can't customize them. Governs R2, R3.
- **The header and footer share one width definition.** Moving the header's container max width and side padding into that shared definition is the only change to the header. Governs R8.

---

### Requirements

**The element and its content**

- R1. `<sdg-footer>` is a shared-ui custom element defined by the same shared-ui bundle and loaded by the same loader tag as `<sdg-header>`, with no new loader, manifest, edge path or CSP allowance.
- R2. The footer shows, in the BCDS footer's layout at mobile, tablet and desktop widths: the BCDS land acknowledgement, the B.C. logo, BCDS's contact sentence ("We can help in over 220 languages and through other accessible options." with its "Call, email or text us" and "find a service centre" links), the site's link list under the heading "More Info", and "© <current year> Government of British Columbia."
- R3. A site can configure only its links (R5) and `fluid` (R9); every other part of the footer is fixed.
- R4. The footer's public contract is its tag (`sdg-footer`), the boolean `fluid` attribute, the `links` slot and its pre-load rule (R10); it has no events. Renaming or removing any of these, changing its meaning, or changing what the pre-load rule targets bumps `SHARED_UI_MAJOR`.

**Links**

- R5. A site passes its links as its own `<a slot="links">` elements, and the footer shows them in its link list in document order.
- R6. The footer never navigates by itself: each link's own `href`, `target`, `rel` and `aria-label` behave unchanged, so plain links and router links both work.
- R7. With no slotted links, the footer shows everything except the link list, with no empty heading or gap.

**Width**

- R8. The footer's background rows span the page. Its contents sit in a centered container capped at 1100px that shrinks with the screen below that, using the same max width and side padding as the header from one shared definition.
- R9. With `fluid` present (any value), the contents span the full width at every size. Adding or removing `fluid` at runtime re-renders the footer.

**Before the element is defined**

- R10. Until the bundle defines `<sdg-footer>`, a pre-load CSS rule hides the slotted links so they never flash unstyled. The rule does not reserve the footer's height.

**Styles and CSP**

- R11. The footer follows the header's style and CSP rules: one constructable stylesheet with no injected `<style>`, an inline SVG logo, and no fonts or images loaded.

**React wrapper and adoption**

- R12. `<SdgFooter>` renders `<sdg-footer>` with the site's link elements as children in the `links` slot and sets `fluid` only when its `fluid` prop is true; those are its only inputs.
- R13. `<SdgFooter>` shares the loader injection with `<SdgHeader>`: a page using both adds the loader script once, and neither adds it when the page has already defined the element.
- R14. portal-web renders `<SdgFooter>` with its four gov.bc.ca links (Disclaimer, Privacy, Accessibility, Copyright), each still opening in a new tab with its current `rel` and aria-label, and without `fluid`, matching its header. Its local `site-footer` component is removed.

**Docs**

- R15. `packages/shared-ui/README.md` documents the footer's markup, the `links` slot, the `fluid` attribute, the pre-load rule and `<SdgFooter>`, and tells sites to set `fluid` the same way on the header and the footer. AGENTS.md's shared-ui entry and its breaking-change rule describe both elements and R4's rule.

---

### Acceptance Examples

- AE1. **Covers R1, R11.** **Given** a page that already loads shared-ui, **when** `<sdg-footer>` is added with no other change, **then** the footer renders and the browser logs no CSP error.
- AE2. **Covers R5, R6, R14.** **Given** portal-web's four links with `target="_blank"`, `rel="noopener noreferrer"` and an "(opens in a new tab)" aria-label, **when** a visitor activates "Privacy", **then** it opens in a new tab and a screen reader announces the aria-label.
- AE3. **Covers R7.** **Given** `<sdg-footer>` with no slotted links, **then** the acknowledgement, logo, contact and copyright show, and there is no "More Info" heading or gap where the list would be.
- AE4. **Covers R8, R9.** **Given** a page with `<sdg-header>` and `<sdg-footer>`, both with or both without `fluid`, **then** at mobile, tablet, desktop and wider-than-1100px widths the left and right edges of the footer's contents match the header's.
- AE5. **Covers R9.** **Given** a rendered footer, **when** `fluid` is added and then removed, **then** its contents switch to full width and back.
- AE6. **Covers R10.** **Given** the bundle has not loaded, **then** the slotted links are not visible.
- AE7. **Covers R13.** **Given** a React page rendering both `<SdgHeader>` and `<SdgFooter>`, **then** the loader script is injected exactly once.

---

### Success Criteria

- A new release or rollback of the shared-ui bundle changes the header and footer together on the next page load.
- All footer links are reachable by keyboard and have accessible names, and axe reports no violations, including at 320px wide.
- portal-web's layout, CSP and accessibility e2e specs pass with `<SdgFooter>`, and a Playwright test checks AE4.

---

### Scope Boundaries

- Changing how the header looks or behaves, apart from moving its width into the shared definition (Key Decisions).
- Footer options beyond links and `fluid`: no theme, no custom acknowledgement, contact or heading.
- Reserving the footer's height before it loads (R10).
- console-web, which has its own sidebar shell and no footer.
- Following later BCDS footer changes automatically; the content is copied once from BCDS 0.9.1.

---

### Sources

- Ticket: [SDG-775](https://citz-csbcsp.atlassian.net/browse/SDG-775); prior plan: `docs/plans/2026-12-09-1124-refactor-shared-ui-common-loader-plan.md`.
- Current footer: `apps/portal-web/src/components/site-footer/index.tsx` (links, new-tab attributes, "More Info" heading) and `site-footer.module.css` (320px overflow fix).
- Header patterns to follow: `packages/shared-ui/src/header/contract.ts`, `src/header/preload.css`, `src/header/element/styles.css` (1100px container and `fluid`), `src/header/react/load-script.ts`.
- BCDS footer content and layout: `Footer` in `@bcgov/design-system-react-components` 0.9.1.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **The loader stays byte-for-byte unchanged and keeps treating a defined `sdg-header` as "the bundle is on the page".** `src/cdn.ts` calls `defineSdgHeader()` and `defineSdgFooter()` together in one synchronous script, so either tag being defined means both are. Editing `src/loader/loader.ts` would change every keyset's loader integrity, which is a breaking change for every embedding site (AGENTS.md, `loaders.lock.json`). A page that has only `<sdg-footer>` still loads the bundle, because the check looks at the registry, not the markup. Covers R1.
- KTD2. **One loader-injection module serves both React wrappers.** `src/header/react/load-script.ts` moves to `src/react/load-script.ts`. It skips the fetch when either tag is already defined, and it keeps its one-promise-per-config-URL map, so `<SdgHeader>` and `<SdgFooter>` share one fetch and one `<script>` (R13). The header and footer React entries both import it, and Vite's library build puts it in one shared chunk, so both entries get the same module and the same map. `loadSdgHeader` and `DEFAULT_LOADER_CONFIG_URL` keep their names and stay exported from `@repo/shared-ui/header/react`. Log and error text say "shared-ui", not "header".
- KTD3. **The width rule lives in one CSS file that both stylesheets include.** `src/shared/layout.css` takes the `.container` rules that set the max width, side padding and centring, plus `.container-fluid`, out of `src/header/element/styles.css`. The header keeps its own flex, gap and height rules. Each element adds that file first to its single constructed sheet (R8, R11). The header's rendered geometry must not change; the alignment test (U5) and the existing header e2e specs prove that.
- KTD4. **Each element ships its own pre-load file.** `src/footer/preload.css` is exported as `@repo/shared-ui/footer/preload.css`. Its one rule hides the slotted links until the element is defined (R10). The Vite `preloadCss` plugin copies it the way it copies the header's. Separate files keep the header's committed pre-load contract untouched.
- KTD5. **The footer's shadow DOM is a real `<footer>` landmark.** It keeps BCDS's row structure: an acknowledgement row, a contents row with logo, contact and links, a rule, and the copyright. Slotted links stay in the light DOM, so the site's `target`, `rel`, `aria-label` and click handlers work unchanged (R6). The "More Info" heading labels a group around the `links` slot. Slotted anchors can't be wrapped in `<li>`s, so the group has no list semantics. Link detection follows `src/header/element/nav.tsx`: a `slotchange` listener reading `assignedElements()` hides the heading and group when no links are assigned (R7).
- KTD6. **The footer reuses `src/header/element/logo.tsx`.** It is already BCDS 0.9.1's `SvgBcLogo`, written as inline SVG. Move it to `src/shared/logo.tsx` only if the footer needs a variant. Otherwise import it from where it is.
- KTD7. **Footer CSS is ported from BCDS 0.9.1's footer styles into a shadow-scoped sheet using design-token `var(--token, fallback)` values**, like the header's `styles.css`. It drops BCDS's `min-width`s that overflowed at 320px, which retires portal-web's override in `site-footer.module.css`.

### High-Level Technical Design

How one loader tag reaches both elements, and why the React wrappers share one injection:

```mermaid
flowchart TB
  A[SdgHeader mounts] --> L[react/load-script: one promise per config URL]
  B[SdgFooter mounts] --> L
  L -->|either tag defined| S[skip]
  L -->|fetch /shared-ui/v1/loader.json once| T[inject one loader script]
  T --> V[loader: sdg-header defined? unchanged bytes]
  V -->|no| M[verify signed manifest, load bundle]
  M --> C[cdn.ts: defineSdgHeader + defineSdgFooter]
```

### Assumptions

- Vite's multi-entry library build emits the shared `react/load-script` module as one chunk imported by both React entries. U3 checks this in the built `dist` output, since two copies would inject the script twice.

---

## Implementation Units

### U1. Shared width definition

- **Goal:** Move the container's max width, side padding and `fluid` rule into one file that the header uses with no visible change.
- **Requirements:** R8, R9 (KTD3).
- **Dependencies:** None.
- **Files:** create `packages/shared-ui/src/shared/layout.css`; modify `packages/shared-ui/src/header/element/styles.css` and `packages/shared-ui/src/header/element/sdg-header-element.ts`.
- **Approach:** Join `layout.css` first in the header's sheet so later header rules still win ties. Keep the header-only container properties (flex, gap, height) in `styles.css`.
- **Patterns to follow:** the existing `?inline` CSS joins in `sdg-header-element.ts`.
- **Test scenarios:**
  - Header element test: the sheet's joined text contains the shared container rule. Guard with the existing jsdom `adoptedStyleSheets` check if a jsdom assertion isn't possible, and rely on U5.
- **Verification:** The header looks the same. Existing header e2e specs (`shared-header.spec.ts`, `header-nav.spec.ts`, `layout.spec.ts`) pass unchanged.

### U2. The `<sdg-footer>` element, contract and bundle registration

- **Goal:** A footer custom element with the fixed BCDS content, the `links` slot and `fluid`, registered by the CDN bundle.
- **Requirements:** R1–R7, R9, R10, R11 (KTD1, KTD4, KTD5, KTD6, KTD7).
- **Dependencies:** U1.
- **Files:**
  - create `packages/shared-ui/src/footer/contract.ts`, `src/footer/index.ts`, `src/footer/preload.css`, `src/footer/element/footer.tsx`, `src/footer/element/sdg-footer-element.ts`, `src/footer/element/styles.css`, `src/footer/types.ts`
  - tests: `src/footer/contract.test.ts`, `src/footer/element/sdg-footer-element.test.tsx`
  - modify: `src/cdn.ts`, `src/cdn-bundle.test.ts`, `vite.config.ts` (entry `footer/index`, copy `footer/preload.css`), `package.json` (`exports`, `sideEffects`), `.oxlintrc.json` (add `packages/shared-ui/src/footer/element/**` to the React-rules-off override)
- **Approach:**
  - `contract.ts` mirrors `src/header/contract.ts`: `FOOTER_TAG`, `FOOTER_ATTRIBUTES` (`fluid`) and `FOOTER_SLOTS` (`links`), with no Preact import. The header contract comment's "renaming is breaking" wording applies to it too (R4).
  - The element mirrors `SdgHeaderElement`: an open shadow root, one shared constructed sheet (`layout.css` then the footer's `styles.css`), re-render on `fluid` changes, and `render(null)` on disconnect. It has no events.
  - The copyright year is computed at render with `getUTCFullYear()`, as BCDS does.
  - `defineSdgFooter()` is idempotent, like `defineSdgHeader()`. `cdn.ts` calls it right after `defineSdgHeader()`, with a comment pointing at KTD1.
- **Patterns to follow:** `src/header/element/sdg-header-element.ts`, `src/header/element/nav.tsx` (slot detection), `src/header/element/styles.css` (token fallbacks, `:host { all: initial }`).
- **Test scenarios:**
  - `defineSdgFooter()` twice defines `sdg-footer` once without throwing.
  - Rendered shadow root has a `footer` element with the acknowledgement text, the logo's accessible name, both contact links with BCDS's hrefs, and "© <UTC year> Government of British Columbia."
  - Three `<a slot="links">` children are assigned to the `links` slot in document order, and the "More Info" heading is present.
  - With no slotted links, there is no "More Info" heading. Adding a link later (`slotchange`) shows it, and removing all links hides it again (AE3).
  - A slotted link with `target="_blank"`, `rel` and `aria-label` keeps those attributes, and the element adds no click handling to it (AE2).
  - With `fluid` set, the contents container has the fluid class. Removing the attribute drops it (AE5).
  - Contract test: tag, attribute and slot names match the README table (follow `src/header/contract.test.ts`).
  - CDN bundle test: after running the bundle, both `sdg-header` and `sdg-footer` are defined.
- **Verification:** The package builds `dist/footer/index.js` and `dist/footer/preload.css`. The CDN build still emits exactly one entry.

### U3. Shared loader injection and the `<SdgFooter>` React wrapper

- **Goal:** `<SdgFooter>` renders the element with link children and `fluid`, and shares one loader injection with `<SdgHeader>`.
- **Requirements:** R12, R13 (KTD2).
- **Dependencies:** U2.
- **Files:**
  - move `packages/shared-ui/src/header/react/load-script.ts` and its test to `src/react/load-script.ts` and `src/react/load-script.test.ts`
  - create `src/footer/react/index.ts`, `src/footer/react/jsx.ts`, `src/footer/react/sdg-footer.tsx`, `src/footer/react/sdg-footer.test.tsx`
  - modify `src/header/react/index.ts`, `src/header/react/sdg-header.tsx`, `vite.config.ts` (entry `footer/react/index`), `package.json` (`./footer/react` export and `sideEffects`)
- **Approach:**
  - The short-circuit checks both tags. The promise map, config validation and `hasScript` stay as they are.
  - `<SdgFooter>` takes `fluid`, `configUrl`, `className` and `children`, and renders them into `<sdg-footer>`. React files start with `/** @jsxImportSource react */`.
  - `jsx.ts` declares `sdg-footer` in React's JSX the way `src/header/react/jsx.ts` declares the header.
- **Patterns to follow:** `src/header/react/sdg-header.tsx`, `src/header/react/load-script.test.ts`.
- **Test scenarios:**
  - Rendering `<SdgHeader>` and `<SdgFooter>` together with a stubbed `fetch` makes one config fetch and appends one loader `<script>` (AE7).
  - With only `sdg-footer` defined (test calls `defineSdgFooter()`), `<SdgFooter>` fetches nothing.
  - `<SdgFooter fluid>` sets an empty `fluid` attribute, and `fluid={false}` leaves it off.
  - `<SdgFooter>` with two `<a slot="links">` children renders them as the element's light-DOM children with their attributes intact.
  - A config fetch failure logs once with the config URL and the shared-ui wording, and both wrappers still render their elements.
  - The existing `load-script` tests pass from the new location, still imported through `loadSdgHeader`.
- **Verification:** In the built `dist`, both React entries import one shared load-script chunk.

### U4. portal-web adopts `<SdgFooter>`

- **Goal:** portal-web's footer comes from shared-ui with its four new-tab links unchanged.
- **Requirements:** R14.
- **Dependencies:** U3.
- **Files:**
  - create `apps/portal-web/src/components/site-footer-links.tsx` if the link list needs a home outside the layout; otherwise inline it in `src/components/root-layout/index.tsx`
  - modify `apps/portal-web/src/components/root-layout/index.tsx` and portal-web's pre-load CSS import, wherever `@repo/shared-ui/header/preload.css` is imported (add the footer's)
  - modify `apps/portal-web/e2e/layout.spec.ts`: `measureLayout` measures the `sdg-footer` host box instead of `document.querySelector('footer')`, which finds nothing once the `<footer>` is in a shadow root (same comment pattern as the `sdg-header` selector)
  - modify `apps/portal-web/e2e/csp.spec.ts`: replace the `.bcds-footer` `display: flex` check with a visibility check on the shadow `footer` inside `sdg-footer`
  - delete `apps/portal-web/src/components/site-footer/` (component, CSS module, test)
  - modify any portal-web jsdom test setup that calls `defineSdgHeader()` so it also calls `defineSdgFooter()`
- **Approach:** Render `<SdgFooter>` (no `fluid`) with the same four `href`s, `target`, `rel` and "(opens in a new tab)" `aria-label`s as today's `SiteFooter`.
- **Patterns to follow:** `apps/portal-web/src/components/site-header/index.tsx`.
- **Test scenarios:**
  - The root-layout unit test (or a new one beside it) renders the layout and finds the four links with their `target="_blank"`, `rel` and aria-labels inside `sdg-footer`.
  - The existing e2e accessibility specs (`e2e/setup/utils-accessibility.ts` `FOOTER_LINKS`, `e2e/accessibility/*`) pass: tabbing reaches the contact links and the four links in order inside the `contentinfo` landmark.
  - `e2e/layout.spec.ts` still keeps the footer at the bottom of a short page.
- **Verification:** No import of `site-footer` remains. portal-web's unit and e2e suites pass.

### U5. Header and footer alignment, CSP and 320px e2e coverage

- **Goal:** Prove AE1, AE4 and AE6, and the 320px criterion, in a real browser.
- **Requirements:** R8, R9, R10, R11; Success Criteria.
- **Dependencies:** U2, U4.
- **Files:** create `apps/portal-web/e2e/shared-footer.spec.ts`; modify `apps/portal-web/e2e/external-site.ts` (add the footer's pre-load rule and an optional footer with links and `fluid` to the served page).
- **Approach:** Measure the left and right edges of the header's and footer's inner containers through their shadow roots.
- **Test scenarios:**
  - On portal-web at 375, 768, 1280 and 1600px wide, the footer's content edges equal the header's within 1px (AE4, non-fluid).
  - On the external site with both elements `fluid`, the same widths give equal edges, and the edges sit at the side padding from the viewport (AE4, fluid).
  - On the external site, the footer renders with no console CSP violation (AE1).
  - With the loader route held unresolved, slotted footer links are not visible (AE6).
  - At 320px wide, the page has no horizontal scroll and axe reports no violations in the footer.
- **Verification:** The new spec passes on every Playwright project the repo runs.

### U6. Docs

- **Goal:** Sites and agents can find out how to embed the footer.
- **Requirements:** R15.
- **Dependencies:** U2, U3.
- **Files:** modify `packages/shared-ui/README.md`, `packages/shared-ui/src/header/react/readme.test.ts` (or a footer twin beside it), `AGENTS.md`, and `packages/shared-ui/package.json` `description`.
- **Approach:**
  - README: add the footer's pre-load rule to step 2, the markup to step 4, an attributes and slots table, and an `<SdgFooter>` section. Tell sites to set `fluid` the same way on both elements.
  - AGENTS.md shared-ui entries: name both elements, `defineSdgFooter()` in `cdn.ts`, the footer's lint override and preload file, and R4's breaking-change rule (rename, remove or change meaning, or change what a pre-load rule targets).
- **Test scenarios:**
  - The README test allows and requires `FOOTER_TAG` and every `FOOTER_ATTRIBUTES` and `FOOTER_SLOTS` name. Today it rejects any backticked `sdg-*` name the header contract doesn't export, so `sdg-footer` would fail it.
  - The README test checks that the README carries `src/footer/preload.css`'s rule verbatim, as it does the header's.
- **Verification:** Every path the README names exists in `package.json` `exports`.

---

## Verification Contract

| Check                           | Command                                                                                     | Applies to |
| ------------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| Unit tests                      | `pnpm --filter @repo/shared-ui test`, `pnpm --filter portal-web test`                       | U1–U4, U6  |
| Typecheck                       | `pnpm typecheck`                                                                            | all        |
| Lint and format                 | `pnpm lint`, `pnpm format:check`                                                            | all        |
| Build, including the CDN bundle | `pnpm --filter @repo/shared-ui build`                                                       | U2, U3     |
| Loader lock unchanged           | `git diff --exit-code packages/shared-ui/loaders.lock.json packages/shared-ui/loaders`      | KTD1       |
| e2e                             | `pnpm --filter portal-web test:e2e` against the local stack (shared-ui dev server on :5180) | U4, U5     |

---

## Definition of Done

- Every unit's Verification holds, and every command in the Verification Contract passes.
- `loaders.lock.json` and the committed loaders are unchanged, and `SHARED_UI_MAJOR` is still 1.
- No file under `packages/shared-ui/src` exceeds 300 lines.
- `apps/portal-web/src/components/site-footer/` is gone, and nothing imports it.
- No dead-end or experimental code from abandoned approaches remains in the diff.
