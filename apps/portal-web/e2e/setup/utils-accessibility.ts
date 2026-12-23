import { expect, type Locator, type Page } from '@playwright/test';

import { BREAKPOINTS } from './utils-layout';

export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa', 'wcag21a', 'wcag21aa'];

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
  isAuthenticated: boolean = false,
) {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const header = page.locator('sdg-header');
  // The footer's own links are in its shadow root; the site's are slotted light-DOM children of <sdg-footer>, outside
  // the shadow <footer>'s subtree, so links are found from the host.
  const footer = page.locator('sdg-footer');

  const navLinks = NAV_LINKS.map((name) => header.getByRole('link', { name }));

  const footerLinks = FOOTER_LINKS.map((link) => footer.getByRole('link', { name: link }));

  const authControls = isAuthenticated
    ? [header.locator('#user-menu-button')]
    : [header.getByRole('link', { name: 'Set up' }), header.getByRole('link', { name: 'Log In' })];

  // Expects the page to be in the tab order
  const expectPageTabOrder = async () => {
    await tabThrough(page, tab, [
      page.getByRole('link', { name: 'Skip to main content' }),
      ...authControls,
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

    await tabThrough(page, tab, [...mainControls, ...footerLinks]);
  };

  const authReadyLocator = isAuthenticated
    ? header.getByRole('button', { name: 'CHASE SAUCEDA' })
    : header.getByRole('link', { name: 'Log In' });

  await viewports.reduce(async (chain, viewport) => {
    await chain;
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(authReadyLocator).toBeVisible();
    // Home's service cards, which are tab stops, load after the page.
    await expect(page.getByText('Loading services…')).toHaveCount(0);
    if (mainControls[0]) await expect(mainControls[0]).toBeVisible();
    await expectPageTabOrder();
  }, Promise.resolve());
}
