---
title: Adopt the new design-system components in portal-web - Plan
type: refactor
date: 2026-12-01
updated: 2026-12-23
topic: design-system-adoption
---

# Adopt the new design-system components in portal-web - Plan

## Summary

The `feature/SDG-694-design-system-components` branch adds a `Badge` component and reworks `Card` and `Link` in `@repo/design-system`. Most of portal-web still uses hand-built versions of these. This plan covers moving that code onto the shared components.

None of Parts 1–3 has been done yet (checked 2026-12-23). The plan is written for review, and so whoever picks it up can do it without the earlier discussion:

- Part 1 is ready to do.
- Part 2 follows from it.
- Part 3 needs a decision first.

## Already on this branch

| Change                                                                                                                                                                                                                                                                                                                                                                                                                                     | Where                                                            | Dev page      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------- |
| New `Badge`: an icon or logo centred in a 40px space, optionally on a circle                                                                                                                                                                                                                                                                                                                                                               | `packages/design-system/src/components/badge/`                   | `/dev/badge`  |
| `Card` reworked and matched to the designers' Figma: `orientation` (`vertical` or `horizontal`, which replaced `column`), `titleElement` (`p` or `h2`–`h4`), `titleSize` (`medium` or `large`), optional title link with chevron, `highlighted` (gold accent), `imageSrc`/`imageAlt` (vertical only), `clampDescription` (3 lines, with the full text in a popover), `borderless`, buttons pinned to the bottom, fills its parent's height | `packages/design-system/src/components/card/`                    | `/dev/card`   |
| `Link` extended: no underline on `isButton` links; `iconLeft`/`iconRight` aligned with the text                                                                                                                                                                                                                                                                                                                                            | `packages/design-system/src/components/link/`                    | `/dev/link`   |
| `Button` back to plain BCDS (the `warning` example extension is gone)                                                                                                                                                                                                                                                                                                                                                                      | `packages/design-system/src/components/button/`                  | `/dev/button` |
| `Tabs` restyled to the designers' Figma: 16px side padding, a 40px minimum height, no gap between tabs, and the text stays `#2D2D2D` when selected (it was grey, then blue). **This changes the Services page**, which uses `Tabs`.                                                                                                                                                                                                        | `packages/design-system/src/components/tabs/`                    | `/dev/tabs`   |
| Four page-level "no underline on link-buttons" rules removed, now that `Link` handles it                                                                                                                                                                                                                                                                                                                                                   | `home-page`, `account-section`, `help-page`, `services-page` CSS | —             |
| More space above the footer on every page: 56px (`--layout-margin-huge`)                                                                                                                                                                                                                                                                                                                                                                   | `page-layout`, `home-page` and `services-page` CSS               | —             |
| The /dev catalogue: page kinds `foundation`, `extended`, `custom`, `bcds` and `pattern`; a Dev pages menu grouped by kind; breadcrumbs; Anatomy and keyboard tables; "Work in progress" alerts; foundation pages for Colour, Typography, Icons, and Layout and breakpoints                                                                                                                                                                 | `apps/portal-web/src/components/dev/`                            | `/dev`        |

The design-system README and the dev-page lines in `AGENTS.md` are updated to match.

## Decisions already made

These came up while building `Badge`. Part 1 follows them.

- **Size is the design's icon frame.** `size="medium"` is the 20px frame and `xlarge` the 32px one. A Font Awesome glyph renders at 80% of the frame (16px at medium), which is how the existing badges already look. An SVG or image logo fills the whole frame.
- **The blue circle stays `#1E5189`** (`--theme-blue-90`), as Contact information uses today.
- **Treatments outside the agreed set are folded in:** the help topics' light-blue rounded square becomes the light-blue circle, and the account section's primary-blue glyph becomes the link colour.
- **The agreed variants** are `secondary` (default), `link`, `lightBlue` (link colour on a `#F1F8FE` circle) and `blue` (white on a `#1E5189` circle).
- **Breakpoints:** the team chose the latest Bootstrap's (sm 576, md 768, lg 992, xl 1200, xxl 1400, mobile first). `/dev/layout` documents them, but the app's CSS hasn't been moved over yet. Any CSS this plan touches should use those values.

---

## Part 1: Replace the hand-built icon badges with `Badge`

Four places. Each swaps the icon markup for `<Badge>`, which is decorative (hidden from screen readers) by default as the badges are now, and deletes the badge CSS. All paths are under `apps/portal-web/src/components/`.

### U1. Find more services (home page): no visual change expected

- **Now:** `find-more-services/index.tsx`: `<span className={styles['badge']} aria-hidden="true"><FontAwesomeIcon icon={icon} className={styles['icon']} /></span>`
- **Change:** `<Badge icon={icon} variant="lightBlue" />`
- **Delete:** `.badge` and `.icon` in `find-more-services.module.css`.
- **Look:** the same tokens (`--surface-color-background-light-blue`, `--icons-color-link`) and the same 16px glyph.

### U2. Contact information (home and help pages): no visual change expected

- **Now:** `contact-information/index.tsx`, the same span-and-icon markup.
- **Change:** `<Badge icon={ICONS[item.type]} variant="blue" />`
- **Delete:** `.badge` and `.icon` in `contact-information.module.css`.
- **Look:** the background is the same. The glyph token changes from `--typography-color-primary-invert` to `--icons-color-primary-invert`, but both are `#FFFFFF`.

### U3. Help topics (help page): visual change

- **Now:** `help-page/help-topics.tsx`, a local `TopicIcon` that renders either a Font Awesome glyph or the BC Services Card app logo (`bcsc-app-logo.png`) in a 40px light-blue square.
- **Change:** delete `TopicIcon` and render:

  ```tsx
  const APP_LOGO = <img className={styles['appLogo']} src={bcscAppLogo} alt="" />;
  // …
  <Badge icon={icon === 'app' ? APP_LOGO : icon} variant="lightBlue" className={styles['topicIcon']} />;
  ```

- **Keep the alignment offset:** the badge is nudged down 6px to centre on the 34px title line. Keep that as `.topicIcon { margin-block-start: 6px; }`. Keep `.appLogo`'s 3px corner radius, but drop its `display: block`, which `Badge` already sets.
- **Delete:** `.badge` and `.icon` in `help-topics.module.css`.
- **Look:**
  - The square with 2px corners becomes a circle.
  - The glyph changes from `--theme-blue-80` (`#3470B1`) to `--icons-color-link` (`#255A90`).
  - The app logo now sits on the light-blue circle.

### U4. "Do more with a BC Services Card Account" (home page): visual and layout change

- **Now:** `home-page/account-section.tsx`: `<FontAwesomeIcon icon={icon} className={styles['icon']} aria-hidden="true" />` with `.icon { color: var(--theme-primary-blue); font-size: 1.5rem; }`. That's a 24px primary-blue glyph with no box.
- **Change:** `<Badge icon={icon} variant="link" size="xlarge" />`
- **Delete:** `.icon` in `account-section.module.css`.
- **Look:**
  - The colour goes from `#013366` to `#255A90`.
  - The glyph goes from 24px to 25.6px, the nearest frame being xlarge (32px).
  - The icon now takes a 40px space, so the text column moves about 16px right. The glyph is centred in that space rather than top-aligned with the title.
  - Check the result against the design. If the title should line up with the icon, give the Badge a `className` with a small top offset, as U3 does.

### Part 1 verification

- `pnpm --filter portal-web test` and `typecheck`, `pnpm lint`, `pnpm format:check`. No tests depend on the badge markup.
- In the browser, compare before and after:
  - the home page's Find more services, Contact information and account section;
  - the help page's Contact information and BC Services Card Account setup.
- `/dev/badge` shows each variant for reference.
- With a screen reader or the accessibility tree, check the icons are still hidden and that each item still reads as its title and text.

---

## Part 2: Use `Card` for the hand-built cards

Three sections build an icon-left card by hand, close to `Card`'s horizontal layout (`orientation="horizontal"`):

| Section                                             | Today                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| Help topics (`help-page/help-topics.tsx`)           | bordered card: icon, `h3` title, description, links                    |
| Account section (`home-page/account-section.tsx`)   | borderless: icon, `h3` title (a link only when signed in), description |
| Find more services (`find-more-services/index.tsx`) | borderless: icon, `h3` title, description, links                       |

Both earlier gaps are closed on this branch:

- **Headings:** `titleElement="h3"` keeps the `h3` in the page outline without changing the title's size (that's `titleSize`).
- **Badges:** `Card`'s `badge` slot takes a `<Badge>` and leaves size, colour and accessibility to it, so cards match the Part 1 icons.

**Recommendation:** do Part 1 first, then move the three sections to `Card` with `titleElement="h3"` and `orientation="horizontal"`, passing the same `<Badge>` from Part 1 as its `badge`. Leave `highlighted`, `imageSrc` and `clampDescription` off: none of the three has them today. Help topics keeps its border; the other two use `borderless`. Compare each against the design, since `Card`'s padding and gaps may differ slightly from the hand-built versions.

---

## Part 3 (decide first): One way to mark external links

The external-link icon (`faArrowUpRightFromSquare`) is defined separately in four files, and the "(opens in a new tab)" label is added by hand in each:

- `home-page/account-section.tsx`
- `find-more-services/index.tsx`
- `services-page/still-looking.tsx`
- `settings-page/change-link.tsx`

`new-tab-link/index.tsx` (`NewTabLink`) already adds the label, but it shows no icon. So the new-tab links on the help and contact-us pages have no icon, while those four do.

**Suggestion:** have `NewTabLink` also add the icon (`iconRight`), then use it in all four places. Every external link would then look and read the same. Check with design whether every new-tab link should show the icon.

---

## Open questions for review

1. Are the visual changes in U3 (circle and colour) and U4 (colour, size and shift) acceptable, or should either stay as it is?
2. Part 3: should every new-tab link show the external icon?
3. The Services page's tabs now follow the Figma styling (see the table above). Is that change wanted on the live page in this branch, or should it wait?
