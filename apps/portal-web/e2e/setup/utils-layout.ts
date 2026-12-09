import { type Locator, type Page } from '@playwright/test';

export const BREAKPOINTS_LAYOUT = [
  { width: 375, height: 800 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

export const BREAKPOINTS = [
  ...BREAKPOINTS_LAYOUT,
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 3840, height: 2160 },
];

// This is the recommended way to test 400% zoom level in Playwright.
// For WCAG 1.4.10 Reflow, 400% browser zoom on a 1280×1024 desktop screen shrinks the CSS layout
// viewport by 4× to 320px (1280 / 4), triggering the exact same @media breakpoints and reflow,
// and { width: 320, height: 600 } (or 320×256) works headless across Chromium and WebKit in CI.
export const ZOOM_LEVELS = [
  { width: 640, height: 600 }, // Zoomed in 200%
  { width: 320, height: 600 }, // Zoomed in 400%
];

export const VIEWPORTS = [...BREAKPOINTS_LAYOUT, ...ZOOM_LEVELS];

/** Viewport-relative geometry of the home page's hero, search control and service card grid.
 * @param page - The page to measure.
 * @returns An object containing the geometry of the home page.
 */
export async function measureHome(page: Page) {
  return page.evaluate(() => {
    const heading = document.querySelector('main h1')!;
    const section = document.querySelector('main section[aria-labelledby]')!;
    const [header, hero, lede, search, sectionBox, ...cards] = [
      document.querySelector('sdg-header')!,
      heading.parentElement!.parentElement!,
      heading.nextElementSibling!,
      document.querySelector('main search')!,
      section,
      ...section.querySelectorAll('article'),
    ].map((element) => {
      const { top, bottom, left, right, height } = element.getBoundingClientRect();
      return { top, bottom, left, right, height };
    });
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      container: (({ left, right }) => ({ left, right }))(
        document.querySelector('main > div')!.getBoundingClientRect(),
      ),
      containerPadding: Number.parseFloat(getComputedStyle(document.querySelector('main > div')!).paddingLeft),
      header: header!,
      hero: hero!,
      lede: lede!,
      search: search!,
      section: sectionBox!,
      cards,
    };
  });
}

/** Resolves a CSS custom property (e.g. `--theme-primary-gold`) to its computed `rgb(...)` value.
 * @param page - The page to measure.
 * @param varName - The name of the CSS custom property to resolve.
 * @returns A Promise that resolves to the computed `rgb(...)` value of the CSS custom property.
 */
export async function resolveCssColor(page: Page, varName: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    document.body.append(probe);
    const resolved = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return resolved;
  }, varName);
}

interface BoxStyles {
  margin: { top: number; right: number; bottom: number; left: number };
  padding: { top: number; right: number; bottom: number; left: number };
  backgroundColor: string;
  rowGap: number;
  width: number;
  height: number;
  minHeight: number;
  maxWidth: string;
}

/** Reads computed box metrics (margins, paddings, size, gap, background) for `root` and named child selectors.
 * @param root - The root element to measure.
 * @param childSelectors - An object containing the child selectors to measure.
 * @returns A Promise that resolves to the computed box metrics of the root and child selectors.
 */
export async function measureStyles(
  root: Locator,
  childSelectors?: Record<string, string>,
): Promise<BoxStyles & { children: Record<string, BoxStyles> }> {
  const boxes = await root.evaluate((el, selectors) => {
    const entries: [string, Element][] = [
      ['__root__', el],
      ...Object.entries(selectors ?? {}).map(([key, selector]): [string, Element] => [
        key,
        el.querySelector(selector)!,
      ]),
    ];
    return entries.map(([key, target]): [string, BoxStyles] => {
      const cs = getComputedStyle(target);
      return [
        key,
        {
          margin: {
            top: Number.parseFloat(cs.marginTop),
            right: Number.parseFloat(cs.marginRight),
            bottom: Number.parseFloat(cs.marginBottom),
            left: Number.parseFloat(cs.marginLeft),
          },
          padding: {
            top: Number.parseFloat(cs.paddingTop),
            right: Number.parseFloat(cs.paddingRight),
            bottom: Number.parseFloat(cs.paddingBottom),
            left: Number.parseFloat(cs.paddingLeft),
          },
          backgroundColor: cs.backgroundColor,
          rowGap: Number.parseFloat(cs.rowGap),
          width: Number.parseFloat(cs.width),
          height: Number.parseFloat(cs.height),
          minHeight: Number.parseFloat(cs.minHeight),
          maxWidth: cs.maxWidth,
        },
      ];
    });
  }, childSelectors);

  const map = new Map(boxes);
  const rootBox = map.get('__root__')!;
  map.delete('__root__');
  return { ...rootBox, children: Object.fromEntries(map) };
}

interface TypographyStyles {
  fontFamily: string;
  fontWeight: string;
  fontSize: number;
  lineHeight: number;
  color: string;
  textAlign: string;
  backgroundColor: string;
}

/** Reads computed typography and background metrics for `root` and named child selectors.
 * @param root - The root element to measure.
 * @param childSelectors - An object containing the child selectors to measure.
 * @returns A Promise that resolves to the computed typography and background metrics of the root and child selectors.
 */
export async function measureTypography(
  root: Locator,
  childSelectors: Record<string, string>,
): Promise<TypographyStyles & { children: Record<string, TypographyStyles> }> {
  const entries = await root.evaluate((el, selectors) => {
    const targets: [string, Element][] = [
      ['__root__', el],
      ...Object.entries(selectors).map(([key, selector]): [string, Element] => [key, el.querySelector(selector)!]),
    ];
    return targets.map(([key, target]): [string, TypographyStyles] => {
      const cs = getComputedStyle(target);
      return [
        key,
        {
          fontFamily: cs.fontFamily,
          fontWeight: cs.fontWeight,
          fontSize: Number.parseFloat(cs.fontSize),
          lineHeight: Number.parseFloat(cs.lineHeight),
          color: cs.color,
          textAlign: cs.textAlign,
          backgroundColor: cs.backgroundColor,
        },
      ];
    });
  }, childSelectors);

  const map = new Map(entries);
  const rootTypography = map.get('__root__')!;
  map.delete('__root__');
  return { ...rootTypography, children: Object.fromEntries(map) };
}

interface RectBox {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

interface LayoutChildMetrics {
  rect: RectBox;
  paddingLeft: number;
  paddingRight: number;
  paddingTop: number;
  display: string;
}

/** Reads viewport, container, child, grid/list, and link geometry for a section or band.
 * @param root - The root element to measure.
 * @param options - An object containing the child selectors, list selector, and links selector to measure.
 * @returns A Promise that resolves to the computed layout metrics of the root and child selectors.
 */
export async function measureLayout(
  root: Locator,
  options: { childSelectors?: Record<string, string>; listSelector?: string; linksSelector?: string } = {},
) {
  const data = await root.evaluate((el, opts) => {
    const rootContainer = document.querySelector('main > div')!;
    const rootRect = rootContainer.getBoundingClientRect();
    const rootPaddingLeft = Number.parseFloat(getComputedStyle(rootContainer).paddingLeft);
    const rootPaddingRight = Number.parseFloat(getComputedStyle(rootContainer).paddingRight);
    const header = document.querySelector('sdg-header')!;

    const childrenEntries = Object.entries(opts.childSelectors ?? {}).map(
      ([key, selector]): [string, LayoutChildMetrics] => {
        const target = el.querySelector(selector)!;
        const cs = getComputedStyle(target);
        const r = target.getBoundingClientRect();
        return [
          key,
          {
            rect: { top: r.top, right: r.right, bottom: r.bottom, left: r.left, width: r.width, height: r.height },
            paddingLeft: Number.parseFloat(cs.paddingLeft),
            paddingRight: Number.parseFloat(cs.paddingRight),
            paddingTop: Number.parseFloat(cs.paddingTop),
            display: cs.display,
          },
        ];
      },
    );

    const listEl = opts.listSelector ? el.querySelector(opts.listSelector)! : null;
    const listR = listEl ? listEl.getBoundingClientRect() : null;
    const listItems = listEl
      ? [...listEl.children].map((item) => {
          const r = item.getBoundingClientRect();
          return {
            rect: { top: r.top, right: r.right, bottom: r.bottom, left: r.left, width: r.width, height: r.height },
            paddingTop: Number.parseFloat(getComputedStyle(item).paddingTop),
          };
        })
      : [];

    const links = opts.linksSelector
      ? [...el.querySelectorAll(opts.linksSelector)].map((link) => {
          const r = link.getBoundingClientRect();
          return { top: r.top, right: r.right, bottom: r.bottom, left: r.left, width: r.width, height: r.height };
        })
      : [];

    const secR = el.getBoundingClientRect();
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      headerBottom: header.getBoundingClientRect().bottom,
      rootContainer: {
        top: rootRect.top,
        right: rootRect.right,
        bottom: rootRect.bottom,
        left: rootRect.left,
        width: rootRect.width,
        height: rootRect.height,
      },
      rootLeft: rootRect.left + rootPaddingLeft,
      rootRight: rootRect.right - rootPaddingRight,
      section: {
        top: secR.top,
        right: secR.right,
        bottom: secR.bottom,
        left: secR.left,
        width: secR.width,
        height: secR.height,
      },
      childrenEntries,
      listDisplay: listEl ? getComputedStyle(listEl).display : '',
      listRect: listR
        ? {
            top: listR.top,
            right: listR.right,
            bottom: listR.bottom,
            left: listR.left,
            width: listR.width,
            height: listR.height,
          }
        : null,
      items: listItems,
      links,
    };
  }, options);

  return {
    ...data,
    children: Object.fromEntries(new Map(data.childrenEntries)),
  };
}
