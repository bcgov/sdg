import { expect, type Locator, type Page } from '@playwright/test';

export const BREAKPOINTS = [
  { width: 375, height: 800 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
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

export const NAV_LINKS = ['Home', 'Services', 'Help', 'Contact us'];

export const FOOTER_LINKS = [
  'Call, email or text us',
  'find a service centre',
  'Disclaimer',
  'Privacy',
  'Accessibility',
  'Copyright',
];

/** Service BC's phone links (`ContactInformation` with `SERVICE_BC_CONTACTS`), in tab order.
 * @param main - The main element to search for the links in.
 * @returns An array of Locators for the Service BC phone links, in tab order.
 */
export function serviceBcContactLinks(main: Locator): Locator[] {
  return [
    main.getByRole('link', { name: '1-888-356-2741' }),
    main.getByRole('link', { name: '604-660-2355' }).first(),
    main.getByRole('link', { name: '1-800-663-7867' }),
    main.getByRole('link', { name: '604-660-2355' }).nth(1),
    main.getByRole('link', { name: '711' }),
  ];
}

/** Links built with `NewTabLink`, whose accessible name ends in "(opens in a new tab)".
 * @param scope - The element to search for the links in.
 * @param labels - An array of labels for the links.
 * @returns An array of Locators for the new tab links, in tab order.
 */
export function newTabLinks(scope: Locator, labels: readonly string[]): Locator[] {
  return labels.map((label) => scope.getByRole('link', { name: `${label} (opens in a new tab)`, exact: true }));
}

/**
 * Tabs through a list of locators in order.
 * @param page - The page to tab through.
 * @param tab - The tab key to use.
 * @param locators - An array of locators to tab through.
 */
export const tabThrough = (page: Page, tab: string, locators: Locator[]) =>
  locators.reduce(async (chain, locator) => {
    await chain;
    await page.keyboard.press(tab);
    await expect(locator).toBeFocused();
  }, Promise.resolve());

/**
 * Expects the page to be in the tab order.
 * @param page - The page to test.
 * @param browserName - The name of the browser.
 * @param url - The URL to test.
 * @param mainControls - An array of locators for the main controls.
 * @param viewports - An array of viewports to test.
 */
export async function expectTabOrder(
  page: Page,
  browserName: string,
  url: string,
  mainControls: Locator[] = [],
  viewports: readonly { width: number; height: number }[] = BREAKPOINTS,
) {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const main = page.getByRole('main');
  const header = page.locator('sdg-header');
  const footer = page.getByRole('contentinfo');

  const navLinks = NAV_LINKS.map((name) => header.getByRole('link', { name }));

  // Expects the page to be in the tab order
  const expectPageTabOrder = async () => {
    await tabThrough(page, tab, [
      page.getByRole('link', { name: 'Skip to main content' }),
      header.getByRole('link', { name: 'Set up' }),
      header.getByRole('link', { name: 'Log In' }),
      page.locator('[data-part="lockup"]'),
    ]);

    const menuToggle = header.getByRole('button', { name: 'Menu' });
    if (await menuToggle.isVisible()) {
      await tabThrough(page, tab, [menuToggle]);
      await page.keyboard.press('Enter');
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
      await tabThrough(page, tab, navLinks);
      await page.keyboard.press('Escape');
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    } else {
      await tabThrough(page, tab, navLinks);
    }

    const searchSideBarToggle = main.getByRole('button', { name: 'Hide sidebar' });
    if (await searchSideBarToggle.isVisible()) {
      await tabThrough(page, tab, [searchSideBarToggle, page.getByRole('radio', { name: 'All' })]);
    }

    const footerLinks = FOOTER_LINKS.map((name) => footer.getByRole('link', { name }));

    await tabThrough(page, tab, [...mainControls, ...footerLinks]);
  };

  await viewports.reduce(async (chain, viewport) => {
    await chain;
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();
    await expectPageTabOrder();
  }, Promise.resolve());
}
