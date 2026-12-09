# Testing Guidelines

### Table of Contents

- [Supported Browsers Testing](#supported-browsers-testing)
  - [List of operating systems](#list-of-operating-systems)
  - [Browser Compatibility](#browser-compatibility)
  - [What browserslist currently supports](#what-browserslist-currently-supports)
  - [Support Priorities and Target Devices](#support-priorities-and-target-devices)
  - [Supported Screen Sizes and Viewport Breakpoints](#supported-screen-sizes-and-viewport-breakpoints)
- [Automated Testing with Playwright](#automated-testing-with-playwright)
- [Manual Testing Procedures](#manual-testing-procedures)
  - [Responsive Layout Verification](#responsive-layout-verification)
  - [Accessibility Verification](#accessibility-verification)
  - [Physical Device Sign-off Checklist](#physical-device-sign-off-checklist)

## Supported Browsers Testing

### List of operating systems

- Windows (Latest stable version)
- macOS (Latest stable version)
- iOS (Latest stable version)
- Android (Latest stable version)

### Browser Compatibility

External-facing web applications should be built with a mobile-first design using progressive enhancement (responsive design with responsive images) unless explicitly stated otherwise. The BC Gov Bootstrap Theme provides a good starting point, and includes appropriate accessibility guidelines.

The build and runtime for the client web application, `portal-web`,features support **Baseline Widely Available** browsers (4 main browser families across desktop and mobile), with the current React and Vite release in the workspace. This means the client web application should work on the following browsers:

- Chrome: 111+ (Desktop & Android)
- Edge: 111+
- Firefox: 114+ (Desktop & Android)
- Safari / iOS Safari: 16.4+

### What browserslist currently supports

To meet Government of B.C. standards, web applications should support the following [browsers list config](https://github.com/browserslist/browserslist). The current config is: `browserslist ">0.5%, not dead, not op_mini all, ff ESR, not IE 11"`. Running the command with the current `pnpm` version `v12.15.0` resolves to the following browser and version combinations:

| Browsers                 | Acronyms  | Versions                    |
| ------------------------ | --------- | --------------------------- |
| Chrome for Android       | `and_chr` | 157                         |
| UC Browser for Android   | `and_uc`  | 15.5                        |
| Chrome                   | `chrome`  | 109, 146, 151–156           |
| Microsoft Edge           | `edge`    | 154–156                     |
| Firefox                  | `firefox` | 153, 157, 158               |
| iOS Safari               | `ios_saf` | 18.5–18.7, 26.5, 26.6, 27.0 |
| Opera Mobile for Android | `op_mob`  | 80                          |
| Safari                   | `safari`  | 26.6                        |
| Samsung Internet         | `samsung` | 30                          |

### Support Priorities and Target Devices

Each browser, operating system, and physical device combination is assigned one of two support priorities:

- **Fully Supported:** Actively tested in CI (via Playwright) and manual QA. Layout, interactive flows, authentication, and WCAG 2.1 AA accessibility must work without regressions before release.
- **Best Effort:** Supported via Baseline Widely Available web standards and `browserslist` targets, but not part of the mandatory release gate. Issues are triaged and fixed when reported, without blocking releases.

| Platform / Category | Target Browser & Version                 | Operating System            | Physical Device / Form Factor          | Support Priority |
| ------------------- | ---------------------------------------- | --------------------------- | -------------------------------------- | ---------------- |
| Desktop             | Chrome (latest stable, 111+)             | Windows, macOS              | Desktop / Laptop                       | Fully Supported  |
| Desktop             | Microsoft Edge (latest stable, 111+)     | Windows, macOS              | Desktop / Laptop                       | Fully Supported  |
| Desktop             | Safari (latest stable, 16.4+)            | macOS                       | Desktop / Laptop                       | Fully Supported  |
| Desktop             | Firefox (latest stable, 114+)            | Windows, macOS              | Desktop / Laptop                       | Fully Supported  |
| Mobile (iOS)        | iOS Safari (latest stable, 16.4+)        | iOS (latest stable)         | Physical iPhone (e.g. iPhone 14+)      | Fully Supported  |
| Mobile (Android)    | Chrome for Android (latest stable, 111+) | Android (latest stable)     | Physical Android phone (e.g. Pixel 7+) | Fully Supported  |
| Mobile (Android)    | Firefox for Android (114+)               | Android (latest stable)     | Android phone                          | Best Effort      |
| Mobile (Android)    | Samsung Internet (30+)                   | Android (latest stable)     | Physical Samsung Galaxy phone          | Best Effort      |
| Mobile (Android)    | Opera Mobile (80+), UC Browser (15.5+)   | Android                     | Android phone                          | Best Effort      |
| Legacy / ESR        | Older versions in `browserslist`         | Supported desktop/mobile OS | Any                                    | Best Effort      |

### Supported Screen Sizes and Viewport Breakpoints

SDG applications are built mobile-first and adapt across three layout ranges (matching `portal-web` and `@repo/shared-ui` CSS breakpoints):

| Range           | Viewport Width | Layout Behavior                                                                                                                              |
| --------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Narrow (Mobile) | `<= 768px`     | Single-column card grids; bottom-rising Search tools modal sheet; header menu behind toggle (`< 576px` collapses header lockup to two rows). |
| Medium (Tablet) | `769px–1024px` | Two-column card grids; right-edge Search tools modal sheet; collapsed header navigation menu.                                                |
| Wide (Desktop)  | `>= 1025px`    | Centered `1100px` max-width content container; inline header navigation; persistent Search tools sidebar (2–3 columns).                      |

Automated responsive and accessibility tests exercise the following six standard viewport breakpoints (defined in `apps/portal-web/e2e/accessibility/unauthenticated/utils.ts`):

- **Mobile:** `375 × 800`
- **Tablet:** `768 × 1024`
- **Laptop / Small Desktop:** `1280 × 800`
- **Full HD Desktop:** `1920 × 1080`
- **QHD Desktop:** `2560 × 1440`
- **4K Desktop:** `3840 × 2160`

## Automated Testing with Playwright

[Playwright](https://playwright.dev/) is the standard tool for automated verification of browser engines, screen sizes, viewport breakpoints, responsive layouts, and accessibility compliance across SDG web apps (`@repo/playwright-config`).

- **Browser Engines:** Playwright runs `chromium` (`Desktop Chrome`) and `webkit` (`Desktop Safari`) projects, with `firefox` (`Desktop Firefox`) defined in `@repo/playwright-config` (currently filtered out in `apps/portal-web/playwright.config.ts` due to a Playwright/macOS profile issue).
- **Responsive & Layout Checks:** `e2e/layout.spec.ts` and `e2e/header-nav.spec.ts` assert viewport height fill, overflow growth, `1100px` container centering, header reservation, and mobile/desktop navigation switching.
- **Accessibility & Tab-Order Checks:** The `accessibility` project (`e2e/accessibility/`) runs `@axe-core/playwright` against WCAG 2.0 A/AA and WCAG 2.1 A/AA rules (`['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']`) and verifies full keyboard tab order across all six `BREAKPOINTS`.

```powershell
# Run unauthenticated E2E tests (Chromium)
pnpm --filter portal-web exec playwright test --project=chromium

# Run authentication setup script
pnpm --filter portal-web exec playwright test --project=client-setup

# Run authenticated E2E tests
pnpm --filter portal-web exec playwright test --project=client-tests

# Run accessibility & breakpoint tab-order suite
pnpm --filter portal-web exec playwright test --project=accessibility

# Run browsers tests, e.g. edge, mobile-chrome, mobile-safari, and safari
pnpm --filter portal-web exec playwright test --project=<browser-name>

# Run layout tests
pnpm --filter portal-web exec playwright test --project=layout

# Run against a deployed environment (PowerShell)
$env:E2E_BASE_URL = "https://sdg-test.apps.gold.devops.gov.bc.ca"; pnpm --filter portal-web exec playwright test --project=accessibility
```

## Manual Testing Procedures

Automated Playwright runs cover DOM geometry, tab order, and axe-core rules, but manual testing is required on real browsers and physical iOS/Android devices before release to verify visual polish, touch ergonomics, OS-level zoom, and screen reader announcements.

### Responsive Layout Verification

Perform these checks on at least one desktop browser (`Chrome`, `Edge`, or `Safari`), one physical iOS device (`iOS Safari`), and one physical Android device (`Chrome for Android`) across mobile (`375px`), tablet (`768px`), and desktop (`>= 1280px`) widths:

1. **No Horizontal Overflow or Clipping:**
   - Scroll each page (`/`, `/services`, `/help`, `/contact-us`, `/settings`) from top to bottom and verify no horizontal scrollbar appears and no text, cards, or buttons are clipped.
2. **Header and Footer Geometry:**
   - Confirm the `<sdg-header>` loads without layout shift, collapses into the Menu toggle below desktop width, and keeps the footer anchored to the bottom on short pages (`/help`, `/contact-us`) while flowing naturally below tall pages (`/`, `/services`).
3. **Breakpoint Transitions & Overlays:**
   - On `/services`, verify the Search tools filter appears as a persistent sidebar at `>= 1025px`, and as a modal sheet triggered by the **Search tools** button at `<= 1024px` (sliding from the right at `769px–1024px` and rising from the bottom at `<= 768px`).
   - Resize the browser window across `1024px` ↔ `1025px` with the sheet open and confirm it transitions cleanly to the expanded sidebar while preserving the selected filter.
4. **Physical Mobile Device Checks (iOS & Android):**
   - Test both **portrait** and **landscape** orientations.
   - Tap interactive controls (search input, buttons, header menu, modal sheets) to confirm comfortable touch targets and verify the on-screen keyboard does not obscure active inputs or submit buttons.
   - Complete an end-to-end sign-in/sign-out flow on mobile if authentication changes are included.

### Accessibility Verification

1. **Keyboard-Only Navigation (Desktop & External Keyboard):**
   - Navigate every page using only `Tab`, `Shift+Tab`, `Enter`, `Space`, `Arrow` keys, and `Escape` (no mouse/trackpad).
   - Verify **Skip to main content** is the first focusable control, moves focus to `<main>` on `Enter`, and every interactive element displays a clear, high-contrast focus indicator.
   - Open modals, dialogs, and menus (header mobile menu, account menu, Search tools sheet, console-web command palette) and confirm focus is trapped inside while open, `Escape` closes them, and focus returns to the triggering button.
2. **Screen Reader Spot-Checks:**
   - Verify key flows using **VoiceOver** (macOS / iOS), **TalkBack** (Android), or **NVDA / Windows Narrator** (Windows).
   - Confirm landmarks (`banner`, `navigation`, `main`, `contentinfo`), heading hierarchy (`h1` → `h2` → `h3`), form labels/descriptions, `aria-current="page"`, `aria-expanded`, and status/alert announcements are read accurately.
3. **Zoom, Text Scaling, and Reduced Motion:**
   - Zoom desktop browsers to **200%** (`Ctrl/Cmd + +`) and enable larger dynamic text sizes on iOS/Android; confirm no overlapping text, truncated labels, or unreachable controls.
   - Enable **Reduce motion** in OS accessibility settings (`prefers-reduced-motion: reduce`) and verify slide/transition animations are suppressed.

### Physical Device Sign-off Checklist

Record the following details in the PR or release verification note when completing manual testing:

- [ ] **Environment tested:** (e.g., PR preview URL or `TEST`)
- [ ] **Desktop browsers verified:** Chrome / Edge / Safari / Firefox (OS + version)
- [ ] **Physical iOS device verified:** Device model, iOS version, iOS Safari version (portrait + landscape, VoiceOver spot-check)
- [ ] **Physical Android device verified:** Device model, Android version, Chrome for Android version (portrait + landscape, TalkBack spot-check)
- [ ] **Responsive & Accessibility checks:** 200% zoom, keyboard navigation, modal focus return, and no horizontal overflow confirmed

1. Spacing & Alignment

   Spacing errors are the most common visual bugs and are easily missed without inspecting computed styles.
   - Margins & Padding. Check internal padding (inside cards/buttons) and external margins (between sections) against the design spec.
   - Grid & Edge Alignment. Verify that headings, body text, and images share consistent left/right edges and align cleanly across columns and rows.
   - Z-Index & Layering. Ensure sticky headers, modals, dropdowns, and tooltips overlap content in the exact stacking order intended.

2. Typography & Visual Styling

   - Font Properties. Verify font family, weight, size, line height (leading), and letter spacing (tracking).
   - Colors & Effects. Check hex/RGB values for backgrounds, text, borders, box shadows, and gradients.
   - Text Overflow & Wrapping. Test how headlines and labels behave when text is slightly longer than the mockup—watch for awkward line breaks, clipping, or missing ellipses (...).

3. Media & Assets

   - Aspect Ratios & Cropping. Ensure images and videos do not stretch, squish, or crop out focal points.
   - Resolution & Sharpness. Check that icons and logos render crisply on high-DPI (Retina) displays (prefer SVGs over raster images where appropriate).
   - Fallback States. Verify how broken images, missing avatars, or empty data containers look.

4. Responsiveness & Breakpoints

   Designs usually show fixed screen sizes (e.g., 1440px desktop, 375px mobile), so you must test the fluid spaces in between.
   - Viewport Fluidity. Slowly resize the browser window between breakpoints to ensure elements reflow smoothly without overlapping or breaking.
   - Horizontal Scroll. Confirm there is no unintended horizontal scrollbar on mobile or tablet widths.
   - Touch Targets. On mobile viewports, verify interactive elements (buttons, links, inputs) are at least 44×44px with enough breathing room to prevent mis-taps.

5. Interactive & Dynamic States

   Static mockups often omit how elements behave when a user interacts with them.
   - Component States. Check :hover, :focus, :active, and :disabled styles on buttons, links, and form fields.
   - Form Validation & Loading. Verify error message placement, focus rings, skeleton loaders, and spinners.
