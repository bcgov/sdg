---
title: Services List and Service Cards - Plan
type: feat
date: 2026-12-01
topic: services-list
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Services List and Service Cards - Plan

## Goal Capsule

- **Objective:** Residents visiting the portal's Home and Services pages can discover, search, page through, and open real B.C. online services instead of seeing empty placeholder cards.
- **Means:** Back both pages with one shared static catalogue module (`KTD1`), a standalone `ServiceCard` component (`KTD2`), and a four-state Services results view with client-side search and URL-synced pagination (`KTD3`–`KTD5`).
- **Authority:** Product Contract governs user-facing behavior, visual tokens, copy, and scope; Planning Contract and Implementation Units govern technical design and sequencing.
- **Execution Profile:** Single pull request in `apps/portal-web` (5 dependency-ordered implementation units, U1–U5).
- **Stop Conditions:** Stop and escalate if a design-system component requires an unhashed inline `<style>` (violating edge CSP) or if a product requirement conflicts with an existing route/accessibility contract.
- **Ownership:** `ce-work` implements U1–U5 and runs unit, typecheck, lint, format, build, and E2E verification before shipping.

---

## Product Contract

### Summary

Replace the decorative placeholder cards on the Home and Services pages with real service cards backed by a single shared list of 28 B.C. services. The Home page shows the first six services in a responsive grid, while the Services page renders the full catalogue with working client-side search, URL-synced pagination at 10 services per page, and an API-ready four-state results view covering error, loading, empty, and paginated results.

### Problem Frame

Both the Home page ("Find a service") and the Services page currently render decorative gray placeholder boxes where service cards belong, alongside a presentational pagination bar. Residents arriving at the portal cannot see available B.C. online services, filter them by keyword, or launch a service directly from either page.

### Key Decisions

- **Single URL drives both card links:** Each service's single `url` powers both the clickable card title and the "Get started" button in a new tab when it is a valid HTTPS URL (session-settled: user-approved — chosen over title-only, button-only, or splitting into separate `homepage` and `applyUrl` fields: every entry in the provided 28-service list carries one URL). Governs R5, R7, R8.
- **Client-side search and URL-synced pagination at 10 per page:** The Services page filters the shared static list client-side by name and description and pages results at 10 per page via `?page=` in the URL, while Type filtering and Bookmarks stay placeholders (session-settled: user-directed — chosen over 12 per page, local-only pagination state, single-page unpaginated list, or keeping search/pagination presentational: gives residents a working directory experience today without inventing untyped metadata). Governs R11, R12, R13.
- **Build all four results states now:** The Services results view implements error, loading, empty, and results states in priority order even though the current data source is an in-memory array (session-settled: user-approved — chosen over implementing only empty and results states: keeps the results view API-ready and unit-testable for all states). Governs R15, R16, R17, R18.
- **Preserve catalogue order and clamp page bounds:** Services remain in the exact order of the provided 28-entry list, and invalid or out-of-range `?page=` values clamp to valid page bounds rather than showing a blank page. Governs R2, R13.

### Requirements

**Shared Service Catalogue**

- R1. Both the Home page and the Services page read from one shared static list containing the exact 28 services in the Appendix (`id`, `name`, `description`, `url`).
- R2. Services preserve the exact order of the shared list, and the Home page displays the first six services.
- R3. A URL is valid only when trimming it and parsing it as a URL yields the `https:` protocol and a non-empty hostname.

**Service Card Presentation**

- R4. Each service renders as an `<article>` card using flex-column layout with gap `--layout-margin-small`, padding `--layout-padding-medium`, border `--layout-border-width-small solid --surface-color-border-default`, radius `--layout-border-radius-medium`, background `--surface-color-background-white`, and `box-sizing: border-box`.
- R5. The card heading renders as `h2` by default on the Services page and `h3` on the Home page, styled with `margin: 0`, `--typography-bold-body`, and `--typography-color-primary`; when the service URL is valid per R3, the title is an `<a target="_blank" rel="noopener noreferrer">` with `aria-label="{name} (opens in a new tab)"` containing the service name followed by an `aria-hidden` chevron-right icon (`faChevronRight`, `0.75em`), otherwise plain text.
- R6. A title link uses inline-flex centered alignment with gap `--layout-margin-xsmall`, color `--typography-color-link`, underline with offset `--layout-margin-hair`, no underline on hover while keeping link color, and focus-visible outline `--layout-border-width-medium solid --surface-color-border-active` with offset `--layout-margin-hair` and radius `--layout-border-radius-small`.
- R7. The card description renders as a plain `<p>` with `margin: 0`, `--typography-regular-body`, primary text color, and 3-line ellipsis clamping (`line-clamp: 3` with `-webkit-box` fallback).
- R8. When the service URL is valid per R3, the card renders a bottom-pinned footer with `margin-top: auto`, `padding-top: --layout-margin-small`, flex `space-between`, and gap `--layout-margin-small`; when invalid, the footer is omitted. Inside the footer sits a design-system `Link` styled as a small secondary button (`isButton`, `buttonVariant="secondary"`, `size="small"`) that opens in a new tab with `rel="noopener noreferrer"`, renders a right-side `faArrowUpRightFromSquare` icon, carries `ariaLabel="Get started with {name} (opens in a new tab)"`, and shows no underline in default, hover, or focus-visible states.
- R9. Service cards omit organization name, emblem icon, "Provided by" line, and gold accent bar.

**Home and Services Card Grids**

- R10. The Services page card grid uses CSS grid with gap `--layout-margin-large`, 2 columns by default, 3 columns at `min-width: 1025px` when wide (sidebar collapsed), and 1 column at `max-width: 768px`; the Home page uses the same card grid styling for its six cards with 3 columns on desktop, 2 columns on medium widths, and 1 column at `max-width: 768px`.

**Search, Pagination, and Results States**

- R11. On the Services page, a non-empty search query (`?q=`) filters the shared service list case-insensitively by matching either `name` or `description`.
- R12. Submitting a new search from `ServiceSearch` navigates to `/services` without a `page` parameter, resetting pagination to page 1.
- R13. Matching services paginate at 10 per page with the current page synced to `?page=` in the URL; non-numeric or less-than-1 values resolve to page 1, and values past the last page clamp to the last page.
- R14. The Services pagination bar enables Previous, page-number, and Next buttons to navigate between pages, marks the active page with `aria-current="page"`, disables Previous on page 1 and Next on the last page, and shows the summary `Showing results {start} - {end} of {total} service(s)` (singular `service` when total is 1, plural `services` otherwise).
- R15. The Services results container uses a flex column with gap `--layout-margin-large` and evaluates states in strict priority order: error, then loading, then empty, then results.

```mermaid
flowchart TB
  Start[Evaluate Services Results State] --> Err{Error?}
  Err -->|yes| ShowErr[Danger InlineAlert + Try again]
  Err -->|no| Load{Pending with no data?}
  Load -->|yes| ShowLoad[Loading services... status message]
  Load -->|no| Empty{Total === 0?}
  Empty -->|yes| HasQ{Search query present?}
  HasQ -->|yes| ShowNoRes[Magnifying glass + h2 No Results + guidance]
  HasQ -->|no| ShowEmpty[No services are published yet.]
  Empty -->|no| ShowGrid[Card grid + Pagination]
```

- R16. In the error state, the results view renders a danger `InlineAlert` titled `"Could not load services"`, description `"Services couldn't be loaded right now. Try again in a moment."`, and a small secondary `"Try again"` `Button` that triggers retry.
- R17. In the loading state (pending with no data yet), the results view renders `"Loading services…"` in status-message style (`margin: 0`, `--typography-regular-body`, `--typography-color-secondary`).
- R18. When total matching services is 0, pagination is hidden and content renders inside a centered flex-column container with centered items and text, gap `--layout-margin-small`, `padding-block: --layout-margin-xlarge`, and `padding-inline: --layout-padding-medium`. With a search query, it shows an `aria-hidden` `faMagnifyingGlass` icon styled with `--icons-color-secondary` at `2rem`, an `h2` `"No Results"` styled with `margin: 0`, `--typography-bold-h5`, and `--typography-color-primary`, and description `"We couldn't find any services which match your search term. Modify your search term and try again."` styled with `max-width: 32rem`, `margin: 0`, `--typography-regular-body`, and `--typography-color-secondary`. Without a query, it shows `"No services are published yet."` in status-message style.

### Key Flows

- F1. Browse popular services on Home
  - **Trigger:** Resident visits `/`.
  - **Steps:** Home page reads the first six entries from the shared catalogue and renders them as `ServiceCard` items with `headingLevel={3}` inside the "Find a service" section above "View all services".
  - **Outcome:** Resident can open any of the six featured services in a new tab or navigate to `/services` for the full list.
  - **Covered by:** R1, R2, R4, R5, R7, R8, R10.

- F2. Search and paginate on Services page
  - **Trigger:** Resident visits `/services`, enters a search term, or clicks a pagination control.
  - **Steps:** Services page filters the shared 28-service list by `?q=` (case-insensitive substring on name or description), clamps `?page=` to valid bounds for 10 items per page, and renders the current slice as `ServiceCard` items with `headingLevel={2}` plus the pagination summary.
  - **Outcome:** Resident sees matching services (or the No Results view when none match) and can share or bookmark the filtered, paginated URL.
  - **Covered by:** R1, R10, R11, R12, R13, R14, R15, R18.

- F3. Recover from load error or view loading state
  - **Trigger:** Results component receives an error or pending-without-data state.
  - **Steps:** Component short-circuits before empty/results rendering to display either the danger `InlineAlert` with `"Try again"` or `"Loading services…"`.
  - **Outcome:** Residents receive clear status feedback and a retry affordance once backed by an async source.
  - **Covered by:** R15, R16, R17.

### Acceptance Examples

- AE1. Valid HTTPS URL vs invalid URL on a service card
  - **Covers R3, R5, R8.**
  - **Given:** One service with `url: "https://ess.gov.bc.ca"` and another with `url: "http://example.com"` or `""`.
  - **When:** Both render in `ServiceCard`.
  - **Then:** The valid service renders a clickable title link with `faChevronRight` and a footer containing the `"Get started"` new-tab button with `ariaLabel="Get started with Evacuee Registration and Assistance (opens in a new tab)"`; the invalid service renders plain heading text and no footer.

- AE2. Home page heading hierarchy and card limit
  - **Covers R1, R2, R5, R10.**
  - **Given:** The shared 28-service catalogue.
  - **When:** A resident opens `/`.
  - **Then:** Exactly the first 6 services render as cards with `h3` headings inside the "Find a service" section.

- AE3. Paginated Services catalogue at 10 per page
  - **Covers R1, R13, R14.**
  - **Given:** The 28-service catalogue with no search query.
  - **When:** A resident opens `/services`, clicks page 2, then clicks page 3.
  - **Then:** Page 1 shows services 1–10 (`Showing results 1 - 10 of 28 services`, Previous disabled), page 2 shows 11–20 (`Showing results 11 - 20 of 28 services`), and page 3 shows 21–28 (`Showing results 21 - 28 of 28 services`, Next disabled), updating `?page=` in the URL.

- AE4. Out-of-range page clamping and search reset
  - **Covers R11, R12, R13.**
  - **Given:** A resident visits `/services?page=99` or submits a new search while on page 3.
  - **When:** The Services page resolves the route search params.
  - **Then:** `/services?page=99` clamps to page 3 (the last valid page), and submitting a new search navigates to `/services?q=<term>` on page 1.

- AE5. Search no-results vs empty-catalogue views
  - **Covers R15, R18.**
  - **Given:** A search query `"zzznomatch"` yields 0 matches, or an empty catalogue (`[]`) is rendered without a query.
  - **When:** The Services results component renders.
  - **Then:** The search case renders a level-2 heading `"No Results"` with `"We couldn't find any services which match your search term. Modify your search term and try again."` and no pagination; the empty-catalogue case renders `"No services are published yet."` and no pagination.

- AE6. Results state precedence
  - **Covers R15, R16, R17.**
  - **Given:** The results view receives an error state, or a pending state with no data.
  - **When:** Rendered.
  - **Then:** Error takes precedence and renders the danger `InlineAlert` with `"Try again"` invoking the retry callback; pending-without-data renders `"Loading services…"` and hides the grid and pagination.

### Scope Boundaries

- **Backend service catalogue API and database persistence:** Deferred; both pages consume the shared static in-memory array for now.
- **Working Type filter:** Out of scope; the sidebar and mobile sheet Type filter remain presentational until services carry type metadata.
- **Real Bookmarks:** Out of scope; the signed-in Bookmarks tab continues to render its placeholder cards.
- **Card organization metadata and visual accents:** Explicitly excluded per R9 (no organization name, emblem icon, "Provided by" line, or gold accent bar).

### Sources and Research

- `apps/portal-web/src/components/home-page/index.tsx` and `apps/portal-web/src/components/home-page/home-page.module.css` — current 6-card placeholder grid inside `<Section title="Find a service">` with 3/2/1 breakpoints.
- `apps/portal-web/src/components/services-page/index.tsx`, `results.tsx`, `pagination.tsx`, and `services-page.module.css` — current 12-card placeholder grid (`.cards` / `.cardsWide`), presentational pagination, and `ServicesTabs`.
- `apps/portal-web/src/components/service-search/index.tsx` and `apps/portal-web/src/routes/services.tsx` — search submission to `/services?q=` and current route search validation (`q` only, no `page` yet).
- `packages/design-system/src/components/` and `packages/design-system/src/icons/index.ts` — confirmed exports for `InlineAlert`, `Button`, `Link`, `faChevronRight`, `faArrowUpRightFromSquare`, and `faMagnifyingGlass`.
- `docs/plans/2026-11-19-1656-feat-home-page-layout-plan.md` — prior Home page layout plan establishing the 6-card placeholder slot.

---

## Planning Contract

Product Contract updated: R5 — added `aria-label="{name} (opens in a new tab)"` on valid card title links during doc review for accessibility parity with R8 and `portal-web` external links.

### Key Technical Decisions

- KTD1. **Shared catalogue and query helpers in `apps/portal-web/src/api/services.ts`:** Keep the `PublishedService` type, the 28-entry `SERVICES` array, `isHttpsUrl`, case-insensitive search filtering, and 10-per-page pagination/clamping helpers in one pure module so both `HomePage` and `ServicesPage` share one source of truth and remain easy to swap to an async API later. Governs R1, R2, R3, R11, R13.
- KTD2. **Standalone `ServiceCard` component in `apps/portal-web/src/components/service-card/`:** Build `ServiceCard` directly with CSS Modules rather than wrapping `@repo/design-system/components/card`, because the design-system Card applies a full-card `.titleLink::after` overlay and strips link underline styling, conflicting with R5–R8. Keeping all card and icon sizing in CSS Modules also satisfies the edge CSP (no inline `style` attributes). Governs R4, R5, R6, R7, R8, R9.
- KTD3. **Canonical page-1 URL and view-level clamping in `apps/portal-web/src/routes/services.tsx`:** Parse `page` strictly with `/^[1-9]\d*$/` and `Number.isSafeInteger` (handling both string URL params from `parseSearch` and numeric programmatic navigation) and return `undefined` for missing, invalid, or `<= 1` values, matching `packages/design-system/src/components/data-table/table-state.ts` and keeping existing `/services` route search equality tests green. Past-the-end clamping (`page > pageCount`) happens in `AllServicesResults` against filtered totals without redirecting the address bar. Governs R12, R13.
- KTD4. **Optional `onClear` callback on `ServiceSearch` without remounting:** Add an optional `onClear` prop to `apps/portal-web/src/components/service-search/index.tsx` so clicking the Clear (`×`) button on `/services` navigates to `/services` (clearing `q` and `page`), while `HomePage` omits `onClear` to preserve its local-only clear behavior. Remove `key={query ?? ''}` from `<ServiceSearch>` in `apps/portal-web/src/components/services-page/index.tsx` and synchronize `ServiceSearch`'s local input state when `defaultQuery` changes so clear-triggered navigation does not unmount the input and drop keyboard focus. Governs R11, R12.
- KTD5. **Interactive `ServicesPagination` with active-page styling and `BookmarkResults` compatibility:** Extend `apps/portal-web/src/components/services-page/pagination.tsx` with optional `currentPage` (default `1`) and `onPageChange` props so `BookmarkResults` stays compatible while `AllServicesResults` wires real page transitions. Compute Previous/Next and disabled states from the clamped page, ignore clicks on the active page, and add distinct visual styling for `[aria-current="page"]` in `services-page.module.css`. Governs R13, R14.
- KTD6. **Track sizing on Home card grid:** Update `.grid` in `apps/portal-web/src/components/home-page/home-page.module.css` from `repeat(N, 1fr)` to `repeat(N, minmax(0, 1fr))` (matching `services-page.module.css`) so real text content in `ServiceCard` cannot stretch columns unequally. Governs R10.

### High-Level Technical Design

```mermaid
flowchart TB
  Cat[api/services.ts\nSERVICES, isHttpsUrl,\nfilterServices, paginateServices] --> Home[HomePage\nfirst 6, headingLevel=3]
  Cat --> Results[AllServicesResults\n4-state view, headingLevel=2]
  Route[routes/services.tsx\nvalidateSearch: q, page] --> Page[ServicesPage]
  Page --> Search[ServiceSearch\nonClear -> /services]
  Page --> Tabs[ServicesTabs\nwhen signed in]
  Page --> Results
  Tabs --> Results
  Tabs --> Bookmarks[BookmarkResults\nplaceholder]
  Home --> Card[ServiceCard]
  Results --> Card
  Results --> Pag[ServicesPagination\ncurrentPage, onPageChange]
  Bookmarks --> Pag
```

### Risks and Dependencies

- **Strict E2E keyboard tab-order assertions:** `apps/portal-web/e2e/accessibility/unauthenticated/home-page.spec.ts` and `services-page.spec.ts` walk every focusable element in exact Tab order across six viewports. Replacing `aria-hidden` placeholders adds 12 focusable links on Home (6 cards × 2 links) and 20 on Services page 1 (10 cards × 2 links), plus `e2e/layout.spec.ts` queries `div[aria-hidden="true"] > div`; U5 updates all three specs.
- **Duplicate URLs in the catalogue:** Entries #23 and #24 (`Public Guardian and Trustee: Private Committee Online Service` and `Public Guardian and Trustee: Referrals`) share `https://trustee.bc.ca`. Always key rendered cards by `service.id`, never `service.url`.
- **BCDS `Link` prop and styling conventions:** `@repo/design-system/components/link` takes camelCase `ariaLabel` (not `aria-label`) and requires explicit CSS Module `text-decoration: none` rules for `a`, `a:hover`, and `a:focus-visible` when `isButton` is set.
- **Edge CSP compliance:** Production Caddy forbids `'unsafe-inline'` styles. All sizing (including the `0.75em` chevron, `2rem` empty-state magnifying glass, and 3-line clamp) must live in CSS Modules; `setUpFontAwesome()` is already initialized in `main.tsx` and `test-setup.ts`.

---

## Implementation Units

### U1. Shared service catalogue, URL validation, and query helpers

- **Goal:** Create the shared static 28-service catalogue, HTTPS URL validator, case-insensitive search filter, and 10-per-page pagination/clamping helpers.
- **Requirements:** R1, R2, R3, R11, R13, KTD1.
- **Dependencies:** None.
- **Files:**
  - Create: `apps/portal-web/src/api/services.ts`
  - Test: `apps/portal-web/src/api/services.test.ts` (unit seam: verifies catalogue integrity, URL validation, filtering, and pagination math in isolation; does not cover DOM rendering or router URL serialization)
- **Approach:**
  1. Export `PublishedService` (`id`, `name`, `description`, `url`), `SERVICES` containing the exact 28 entries from the Appendix in order, and `SERVICES_PAGE_SIZE = 10` plus `HOME_FEATURED_SERVICES_COUNT = 6`.
  2. Export `isHttpsUrl(value: string | undefined)` (and a trimmed-URL helper) enforcing R3 by trimming input, parsing via `new URL`, and requiring `protocol === 'https:'` and non-empty `hostname`.
  3. Export pure helpers for filtering `SERVICES` by trimmed case-insensitive substring on `name` or `description` (R11) and slicing a requested page into `{ items, total, page, pageCount, start, end }` with past-the-end clamping (R13).
- **Patterns to follow:** `apps/portal-web/src/api/http.ts` for module conventions and TypeScript strictness; `apps/portal-web/src/api/http.test.ts` for unit test structure.
- **Test scenarios:**
  - Catalogue contains 28 services with unique `id`s, valid HTTPS URLs, and expected first 6 entries in exact Appendix order.
  - `isHttpsUrl` accepts valid `https://` URLs with surrounding whitespace and rejects empty strings, `http://`, `javascript:`, relative paths, and malformed URLs.
  - Search filter matches case-insensitively on `name` and `description`, treats blank/whitespace queries as unfiltered, and returns an empty array when nothing matches.
  - Covers AE3 / AE4. Pagination helper splits 28 items into pages of 10 (1–10, 11–20, 21–28), clamps `page <= 0` to 1 and `page > pageCount` to `pageCount`, and returns `start: 0, end: 0, pageCount: 0` for an empty list.
- **Verification:** `apps/portal-web/src/api/services.test.ts` passes and `apps/portal-web` typechecks cleanly.

### U2. ServiceCard component and styles

- **Goal:** Build the reusable `ServiceCard` component and CSS Module matching the exact card layout, design tokens, accessibility attributes, and CSP rules.
- **Requirements:** R3, R4, R5, R6, R7, R8, R9, KTD2.
- **Dependencies:** U1.
- **Files:**
  - Create: `apps/portal-web/src/components/service-card/index.tsx`
  - Create: `apps/portal-web/src/components/service-card/service-card.module.css`
  - Test: `apps/portal-web/src/components/service-card/service-card.test.tsx` (unit seam: verifies DOM semantics, heading levels, valid/invalid URL branching, and accessible names; does not test computed CSS layout across viewports)
- **Approach:**
  1. Accept `{ service: PublishedService; headingLevel?: 2 | 3 }` (default `2`) and compute the validated trimmed URL once via `isHttpsUrl` from U1.
  2. Render `<article>` with the dynamic heading tag (`h2` or `h3`), rendering either `<a href={validUrl} target="_blank" rel="noopener noreferrer" aria-label="{name} (opens in a new tab)">` with the title text and `aria-hidden` `faChevronRight` (`0.75em` via CSS class) or plain text when invalid (R5, R6).
  3. Render `<p>` with 3-line ellipsis clamping in CSS Modules (R7).
  4. When `validUrl` is present, render the bottom-pinned footer (`margin-top: auto`) with BCDS `Link` (`isButton`, `buttonVariant="secondary"`, `size="small"`, `target="_blank"`, `rel="noopener noreferrer"`, `iconRight` `faArrowUpRightFromSquare`, `ariaLabel="Get started with {name} (opens in a new tab)"`) and CSS Module rules removing underline in all states; omit the footer when invalid (R8).
  5. Keep all styles in `service-card.module.css` using BC design-token variables per R4–R8 with zero inline `style` attributes.
- **Patterns to follow:** `apps/portal-web/src/components/services-page/still-looking.tsx` for BCDS `Link` button with `faArrowUpRightFromSquare` and `ariaLabel`; `apps/portal-web/src/components/home-page/home-page.module.css` for `.actions > a` underline suppression.
- **Test scenarios:**
  - Covers AE1. Valid HTTPS URL renders an `<article>` with `h2` link (`target="_blank"`, `rel="noopener noreferrer"`, `aria-label="{name} (opens in a new tab)"`, `aria-hidden` chevron), description `<p>`, and footer `"Get started"` link with `ariaLabel="Get started with {name} (opens in a new tab)"`.
  - Covers AE1. Invalid URL (`http://`, empty, malformed) renders plain heading text without an anchor and omits the footer completely.
  - `headingLevel={3}` renders an `h3` heading; omitting `headingLevel` defaults to `h2`.
  - Surrounding whitespace in a valid HTTPS URL is trimmed before setting link `href` attributes.
- **Verification:** `apps/portal-web/src/components/service-card/service-card.test.tsx` passes with zero CSP/inline-style usage.

### U3. Home page featured service cards

- **Goal:** Replace the 6 decorative placeholder boxes in `HomePage`'s "Find a service" section with the first 6 services rendered via `ServiceCard`.
- **Requirements:** R1, R2, R5, R10, KTD1, KTD2, KTD6.
- **Dependencies:** U1, U2.
- **Files:**
  - Modify: `apps/portal-web/src/components/home-page/index.tsx`
  - Modify: `apps/portal-web/src/components/home-page/home-page.module.css`
  - Test: `apps/portal-web/src/components/home-page/home-page.test.tsx` (unit seam: verifies featured count, catalogue order, `h3` heading level, and placement before "View all services"; viewport grid geometry is checked in U5 E2E)
- **Approach:**
  1. Slice the first 6 services from `SERVICES` (U1) and render them inside `.grid` (removing `aria-hidden="true"` and `.placeholder`) as `<ServiceCard key={service.id} service={service} headingLevel={3} />`.
  2. Update `.grid` in `home-page.module.css` to `repeat(3, minmax(0, 1fr))` on desktop and `repeat(2, minmax(0, 1fr))` at `max-width: 1024px` (KTD6), and remove the unused `.placeholder` rule.
  3. Update `home-page.test.tsx`'s "Find a service" test to assert the 6 real `<article>` cards (first 6 service names with `h3` headings and valid links) render before `"View all services"`.
- **Patterns to follow:** `apps/portal-web/src/components/home-page/index.tsx` section composition and `home-page.test.tsx` `within(region)` assertions.
- **Test scenarios:**
  - Covers F1 / AE2. "Find a service" section renders exactly 6 `<article>` cards matching the first 6 services in `SERVICES`, each with an `h3` heading, positioned before the `"View all services"` link.
  - Existing hero search navigation assertions (`/services?q=...` and `/services` with `{}`) remain green.
- **Verification:** `apps/portal-web/src/components/home-page/home-page.test.tsx` passes.

### U4. Services page search, URL-synced pagination, and four-state results

- **Goal:** Wire `/services` route pagination (`?page=`), `ServiceSearch` clear-to-reset, interactive `ServicesPagination`, and the four-state `AllServicesResults` view (error, loading, empty, paginated results).
- **Requirements:** R1, R5, R10, R11, R12, R13, R14, R15, R16, R17, R18, KTD1, KTD2, KTD3, KTD4, KTD5.
- **Dependencies:** U1, U2.
- **Files:**
  - Modify: `apps/portal-web/src/routes/services.tsx`
  - Modify: `apps/portal-web/src/app.test.tsx` (unit seam: verifies TanStack Router `validateSearch` parsing of `q` and `page` from URL strings)
  - Modify: `apps/portal-web/src/components/service-search/index.tsx`
  - Modify: `apps/portal-web/src/components/services-page/index.tsx`
  - Modify: `apps/portal-web/src/components/services-page/results.tsx`
  - Modify: `apps/portal-web/src/components/services-page/pagination.tsx`
  - Modify: `apps/portal-web/src/components/services-page/services-page.module.css`
  - Test: `apps/portal-web/src/components/services-page/services-page.test.tsx` (unit seam: verifies filtering, pagination interaction, URL updates, all four results states, signed-in tab prop threading, and unchanged bookmarks/type-filter placeholders; multi-viewport keyboard tab order is checked in U5 E2E)
- **Approach:**
  1. In `routes/services.tsx`, extend `ServicesSearch` with `page?: number` using strict `parsePage` (KTD3) returning `undefined` for missing, invalid, or `<= 1` values, and pass `page={page ?? 1}` to `ServicesPage`.
  2. In `service-search/index.tsx`, add optional `onClear?: () => void` invoked inside `clear()` and sync local input state when `defaultQuery` changes; in `services-page/index.tsx`, remove `key={query ?? ''}` from `<ServiceSearch>` and pass an `onClear` handler that navigates to `/services` with `{}` when `query` is present so clearing keeps focus in the input (KTD4).
  3. In `services-page/pagination.tsx`, accept `currentPage?: number` (default `1`) and `onPageChange?: (page: number) => void` (KTD5); mark `aria-current="page"` on `currentPage`, disable Previous on page 1 and Next on `pageCount`, compute Previous/Next relative to `currentPage`, make clicking `currentPage` a no-op, and style `[aria-current="page"]` distinctly in `services-page.module.css`.
  4. In `services-page/results.tsx`, update `AllServicesResults` to accept `{ isWide, query, page, onPageChange, services?, isLoading?, error?, onRetry? }` without defaulting `services` to `SERVICES` inside the component (pass `services={SERVICES}` from `ServicesPage` and through `ServicesTabs` so `services === undefined` cleanly represents no data yet), and evaluate the four states in strict order (R15):
     - Error (`error`): `InlineAlert` `variant="danger"` `role="alert"` with R16 copy and small secondary `"Try again"` `Button` (`onPress={onRetry}`).
     - Loading (`isLoading` when `services` is `undefined` or empty): `<p role="status">` `"Loading services…"` in `.statusMessage` style (R17).
     - Empty (`total === 0`): centered `.emptyState` hiding pagination, rendering either `faMagnifyingGlass` + `h2` `"No Results"` + R18 description when trimmed `query` is non-empty, or `"No services are published yet."` when empty (R18).
     - Results: `.cards` (with `.cardsWide` when `isWide`) rendering `<ServiceCard key={service.id} service={service} />` (`h2` default) and `ServicesPagination` with singular/plural summary (R14).
  5. Keep `BookmarkResults` (`bookmark-placeholders`, 3 items, `pageCount={1}`) and `TypeFilter` presentational and untouched in behavior.
- **Patterns to follow:** `packages/design-system/src/components/data-table/table-state.ts` for `parsePage` and omitting page 1; `apps/portal-web/src/components/auth-error-notice/index.tsx` for `InlineAlert` `variant="danger"` + `buttons`; `apps/portal-web/src/components/services-page/services-page.test.tsx` for router-backed component tests.
- **Test scenarios:**
  - `app.test.tsx`: `/services?page=2` validates to `{ page: 2 }`; `/services?page=1`, `/services?page=0`, `/services?page=-2`, `/services?page=abc`, and `/services?page=2.5` validate to `{}` (preserving existing `q` equality assertions).
  - Covers F2 / AE3. Unfiltered `/services` renders 10 `ServiceCard`s with `h2` headings on page 1 (`Showing results 1 - 10 of 28 services`, Previous disabled), clicking Page 2 shows 11–20 and sets `?page=2`, clicking Next shows 21–28 (`Showing results 21 - 28 of 28 services`, Next disabled), and clicking Page 1 omits `page` from the URL.
  - Covers AE4. Visiting `/services?page=99` clamps to page 3 with Next disabled and Previous navigating to `?page=2`; submitting a search while on page 2 navigates to `/services?q=<term>` on page 1; clicking Clear (`×`) on `/services?q=zzznomatch` resets to `/services` showing all 28 services while keeping keyboard focus in the search input.
  - Search filtering matches both service name and description case-insensitively, preserves `?q=` across page changes, and uses singular `"service"` when total is 1.
  - Covers AE5. Search query with 0 matches renders level-2 heading `"No Results"` with exact R18 description and hides pagination; empty catalogue (`services={[]}`) without query renders `"No services are published yet."` and hides pagination.
  - Covers F3 / AE6. Error state renders danger `InlineAlert` (`"Could not load services"`, `"Services couldn't be loaded right now. Try again in a moment."`) and clicking `"Try again"` calls `onRetry` (taking precedence over loading/empty/results); loading state with no data renders `"Loading services…"` and hides cards and pagination.
  - Signed-in resident sees working search and pagination on the `"All Services"` tab while `"Bookmarks"` tab still renders its 3 placeholder cards; collapsing sidebar toggles `.cardsWide`; Type filter remains presentational.
- **Verification:** `apps/portal-web/src/app.test.tsx` and `apps/portal-web/src/components/services-page/services-page.test.tsx` pass.

### U5. Update Playwright E2E layout and accessibility specs

- **Goal:** Update existing E2E layout and keyboard tab-order specs for real `ServiceCard` elements on Home and Services, and fix the pre-existing `/#services` typo in the Services page axe scan.
- **Requirements:** R2, R5, R8, R10, R14.
- **Dependencies:** U3, U4.
- **Files:**
  - Modify: `apps/portal-web/e2e/layout.spec.ts`
  - Modify: `apps/portal-web/e2e/accessibility/unauthenticated/home-page.spec.ts`
  - Modify: `apps/portal-web/e2e/accessibility/unauthenticated/services-page.spec.ts`
- **Approach:**
  1. In `e2e/layout.spec.ts`, update `measureHome` to query the 6 `<article>` elements inside the `"Find a service"` section instead of `div[aria-hidden="true"] > div`, verifying the 3×2 desktop, 2×3 medium, and 1-column mobile card grid geometry.
  2. In `e2e/accessibility/unauthenticated/home-page.spec.ts`, update the expected Tab sequence between `Search` and `View all services` to include the 6 featured cards' 12 links (each card's title link `"{name} (opens in a new tab)"` followed by `"Get started with {name} (opens in a new tab)"`).
  3. In `e2e/accessibility/unauthenticated/services-page.spec.ts`, update the expected Tab sequence before pagination controls to include page 1's 10 cards (20 links, matching the `"{name} (opens in a new tab)"` and `"Get started with {name} (opens in a new tab)"` accessible names), and change the axe test URL from `${clientURL}/#services` to `${clientURL}/services`.
- **Patterns to follow:** Existing `expectTabOrder` helper and viewport loops in `apps/portal-web/e2e/accessibility/unauthenticated/`.
- **Test scenarios:**
  - Home page layout E2E confirms 6 `<article>` service cards lay out 3×2 on desktop, 2×3 on medium width, and 1 column on mobile.
  - Home and Services unauthenticated accessibility E2E specs pass axe-core scans (on `/` and `/services`) and complete full-page keyboard Tab traversal across all six breakpoints without focus traps or unexpected order.
  - `e2e/csp.spec.ts` continues to report zero CSP violations and zero unhashed `<style>` tags.
- **Verification:** Playwright E2E suite passes for layout, accessibility, and CSP specs.

---

## Verification Contract

| Check                   | Command                              | Scope / Gate                                                                                                                                     |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Portal unit tests       | `pnpm --filter portal-web test`      | Covers U1–U4 (`services.test.ts`, `service-card.test.tsx`, `home-page.test.tsx`, `services-page.test.tsx`, `app.test.tsx`, `csp-hashes.test.ts`) |
| Portal typecheck        | `pnpm --filter portal-web typecheck` | Verifies strict TypeScript across routes, catalogue, and components                                                                              |
| Portal production build | `pnpm --filter portal-web build`     | Verifies Vite bundle and CSS Modules build cleanly                                                                                               |
| Workspace lint          | `pnpm lint`                          | Type-aware oxlint across modified/added files                                                                                                    |
| Workspace formatting    | `pnpm format:check`                  | oxfmt compliance                                                                                                                                 |
| Portal E2E tests        | `pnpm --filter portal-web test:e2e`  | Verifies U5 layout geometry, keyboard Tab order, axe accessibility, and CSP compliance                                                           |

---

## Definition of Done

- All 5 implementation units (U1–U5) are implemented on one PR branch with Product Contract requirements R1–R18 and acceptance examples AE1–AE6 satisfied.
- Both Home page (first 6 services) and Services page (all 28 services, 10 per page) consume the single shared catalogue in `apps/portal-web/src/api/services.ts` with zero remaining placeholder card markup on Home or All Services.
- All checks in the Verification Contract pass (`pnpm --filter portal-web test`, `typecheck`, `build`, `pnpm lint`, `pnpm format:check`, and `pnpm --filter portal-web test:e2e`).
- Any temporary, experimental, or dead-end code from implementation attempts is removed before declaring done.

---

## Appendix

Canonical 28-service catalogue (shared source for R1 and R2):

```json
[
  {
    "id": "91bf0155-6bc6-47d9-9b01-6c0139b287a3",
    "name": "Evacuee Registration and Assistance",
    "description": "Register for support in the event of an emergency or evacuation.",
    "url": "https://ess.gov.bc.ca"
  },
  {
    "id": "be7bd825-aaae-49b4-8f45-80d1edfdfd7e",
    "name": "Health Gateway",
    "description": "View your BC health records including immunizations, lab results, imaging reports, medications, BC Cancer Screening letters and more.",
    "url": "https://www.healthgateway.gov.bc.ca"
  },
  {
    "id": "49d107d3-abc3-4ec9-945f-8ad257e0d4ca",
    "name": "AccessMyHealth",
    "description": "View your health information, records, and appointments from Vancouver Coastal Health, Providence Health Care and Provincial Health Services Authority.",
    "url": "https://www.accessmyhealth.ca"
  },
  {
    "id": "fd07a4e6-d934-4a31-b5b1-0305606de956",
    "name": "Canada Revenue Agency - CRA Account",
    "description": "View and manage your personal and business tax and benefit information, and represent others online.",
    "url": "https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services.html"
  },
  {
    "id": "6026e08d-9e0f-4ff5-95fc-07d8aef97bf3",
    "name": "My Service Canada Account",
    "description": "Access programs and benefits from Employment and Social Development Canada.",
    "url": "https://www.canada.ca/en/employment-social-development/services/my-account/access.html"
  },
  {
    "id": "faac48e1-2d5d-4358-ae64-4edd0e1e5476",
    "name": "StudentAid BC",
    "description": "Assess your eligibility for grants, loans, and other student financial aid programs for post-secondary education.",
    "url": "https://studentaidbc.ca/"
  },
  {
    "id": "f7b4e31b-f13f-4d3b-911d-2b695f2a136d",
    "name": "ICBC Online Services",
    "description": "Renew or estimate your personal auto insurance. Or file a claim.",
    "url": "https://www.icbc.com/"
  },
  {
    "id": "54f9353c-12c0-4301-95a4-8fbe15a6f103",
    "name": "WorkSafeBC",
    "description": "Access your WorkSafeBC online services account.",
    "url": "https://op.online.worksafebc.com"
  },
  {
    "id": "aea42cb9-2de6-4ab1-a47e-70abe2df63db",
    "name": "BC Parks Day-Use Pass",
    "description": "Register for a BC Parks account to reserve day-use passes in popular parks including; Golden Ears, Joffre Lakes, Garibaldi and Mount Seymour.",
    "url": "https://reserve.bcparks.ca"
  },
  {
    "id": "28f22026-1b41-4aac-a348-ef8a98467e1a",
    "name": "WILD",
    "description": "Register for a Fish and Wildlife ID (FWID), buy freshwater fishing and hunting licences, apply for Limited Entry Hunting (LEH), submit applications and harvest reports, pay royalties and more.",
    "url": "https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/wild-system/wild-login"
  },
  {
    "id": "5f69dc14-5534-4502-b335-a6d0e63ced07",
    "name": "ServiceBC - Book an Appointment",
    "description": "Book an appointment at a Service BC location near you.",
    "url": "https://appointments.servicebc.gov.bc.ca/login"
  },
  {
    "id": "518df570-1cd8-4ca6-9b22-e7476543b0da",
    "name": "BC Registries",
    "description": "Search for records, start and maintain a business, manage personal property, and more.",
    "url": "https://www.bcregistry.gov.bc.ca/"
  },
  {
    "id": "1620d155-a0fb-4cf2-b085-7478bd6e6940",
    "name": "EducationPlannerBC",
    "description": "Access to education and career information. Apply to B.C.'s public post-secondary institutions.",
    "url": "https://apply.educationplannerbc.ca/"
  },
  {
    "id": "dc8c5bf9-f25e-4456-bd58-21a9a9021e75",
    "name": "Special Event Permits Online",
    "description": "Apply to serve or sell liquor at a special event.",
    "url": "https://justice.gov.bc.ca/lcrb/sep"
  },
  {
    "id": "e24bb3fb-b922-472a-845a-108c2810d699",
    "name": "Online Employment Services",
    "description": "Find jobs and explore career options. Apply for services, upload documents and view your account information.",
    "url": "https://apply.workbc.ca"
  },
  {
    "id": "1881bd05-268a-43d6-ac7c-b198cfcb2606",
    "name": "My BC Housing",
    "description": "Manage your Secondary Suite Incentive Program application and loan.",
    "url": "https://www.bchousing.org/ssip"
  },
  {
    "id": "f56d3068-60e7-4720-b61e-09923f6dee03",
    "name": "Billing & Payment Services",
    "description": "Pay bills from Revenue Services of BC. For example health-related bills, overdue student loans, and other overdue payments.",
    "url": "https://billing-and-payment.revenueservicesbc.gov.bc.ca/group/guest/home"
  },
  {
    "id": "9dd71381-106f-4592-9c59-766f0e02baae",
    "name": "Land Title and Survey Authority",
    "description": "Make changes to a land title and order a current land title or plan with LTSA's online services for search, filing, and more.",
    "url": "https://ltsa.ca/guides-for-making-changes-to-title/"
  },
  {
    "id": "7f7203c4-14e3-44ec-9188-16aa20ccde2f",
    "name": "Digital Building Permit",
    "description": "Simplify your building process with a streamlined, consistent approach across B.C. jurisdictions.",
    "url": "https://buildingpermit.gov.bc.ca"
  },
  {
    "id": "390bac6a-8bf0-43e5-8a1f-64ad1368e3e4",
    "name": "Natural Resources Permit Connect Service",
    "description": "Apply for Navigator assistance with your provincial natural resource permits.",
    "url": "https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/natural-resource-permits/permit-connect-bc"
  },
  {
    "id": "a1f87566-3fff-410f-8f88-61b0b7615f06",
    "name": "Personal Freedom of Information Request",
    "description": "Submit a Personal FOI Request to get records electronically.",
    "url": "https://foirequestform.gov.bc.ca/choose-identity"
  },
  {
    "id": "54f97566-7482-4ea9-9965-64728d968dd6",
    "name": "Island Health - MyHealth",
    "description": "Enroll in MyHealth to access your Island Health lab results, medical imaging reports, clinical documentation and appointments.",
    "url": "https://www.islandhealth.ca/our-services/virtual-care-services/myhealth/enroll-myhealth"
  },
  {
    "id": "0e401b66-ba16-47cb-8cac-52c4b4640d60",
    "name": "Public Guardian and Trustee: Private Committee Online Service",
    "description": "Submit regular accounting, documents and pay fees to the Public Guardian and Trustee.",
    "url": "https://trustee.bc.ca"
  },
  {
    "id": "0542c900-8088-4964-a95a-af3526421f13",
    "name": "Public Guardian and Trustee: Referrals",
    "description": "Draft and send referrals to the Public Guardian and Trustee.",
    "url": "https://trustee.bc.ca"
  },
  {
    "id": "c6637b93-bf93-41f0-acd6-607f8759f07b",
    "name": "Saanich LIFE Application",
    "description": "Apply for the Leisure Involvement for Everyone (LIFE) program to access recreation services in the District of Saanich (for low-income residents only).",
    "url": "https://digital.saanich.ca/life/"
  },
  {
    "id": "6ea127ea-857a-4f69-828e-3ecb5fd3bed9",
    "name": "Health Career Access Program",
    "description": "Apply to be a health care support worker or manage your application.",
    "url": "https://hcapparticipants.gov.bc.ca/"
  },
  {
    "id": "d7b276a5-cbc7-4873-b47c-e0672c4ca78c",
    "name": "Court Services Online",
    "description": "Search court files or file court documents at any registry in British Columbia.",
    "url": "https://justice.gov.bc.ca/cso"
  },
  {
    "id": "2690d808-71b9-4293-9510-fae615d4919f",
    "name": "Ministry of Education Student Access",
    "description": "Online way to get your Personal Education Number (PEN).",
    "url": "https://getmypen.gov.bc.ca"
  }
]
```
