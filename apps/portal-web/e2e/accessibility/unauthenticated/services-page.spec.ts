import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { SERVICES, SERVICES_PAGE_SIZE } from '../../../src/api/services';
import { BREAKPOINTS, FOOTER_LINKS, NAV_LINKS } from './utils';

const FIRST_PAGE_SERVICES = SERVICES.slice(0, SERVICES_PAGE_SIZE);

async function expectNavigationAtBreakpoints(page: Page, browserName: string, url: string) {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const main = page.getByRole('main');
  const header = page.locator('sdg-header');
  const footer = page.getByRole('contentinfo');

  const navLinks = NAV_LINKS.map((link) => header.getByRole('link', { name: link }));

  const searchBoxControls = [
    main.getByRole('textbox', { name: 'Search for services' }),
    main.getByRole('button', { name: 'Search', exact: true }),
  ];

  const serviceCardControls = FIRST_PAGE_SERVICES.flatMap((service) => {
    const title = main.getByRole('link', { name: `${service.name} (opens in a new tab)`, exact: true });
    return service.links.apply ? [title, main.getByRole('link', { name: `Apply: ${service.name}` })] : [title];
  });

  const paginationControls = [
    main.getByRole('button', { name: '1' }),
    main.getByRole('button', { name: '2' }),
    main.getByRole('button', { name: '3' }),
    main.getByRole('button', { name: 'Next page' }),
    main.getByRole('link', { name: 'Find ways to contact us' }),
  ];
  const footerLinks = FOOTER_LINKS.map((link) => footer.getByRole('link', { name: link }));

  const tabThrough = (locators: Locator[]) =>
    locators.reduce(async (chain, locator) => {
      await chain;
      await page.keyboard.press(tab);
      await expect(locator).toBeFocused();
    }, Promise.resolve());

  await BREAKPOINTS.reduce(async (chain, viewport) => {
    await chain;
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();

    await tabThrough([
      page.getByRole('link', { name: 'Skip to main content' }),
      header.getByRole('link', { name: 'Set up' }),
      header.getByRole('link', { name: 'Log In' }),
      page.locator('[data-part="lockup"]'),
    ]);

    const menuToggle = header.getByRole('button', { name: 'Menu' });
    if (await menuToggle.isVisible()) {
      await tabThrough([menuToggle]);
      await page.keyboard.press('Enter');
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
      await tabThrough(navLinks);
      await page.keyboard.press('Escape');
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    } else {
      await tabThrough(navLinks);
    }

    await tabThrough(searchBoxControls);

    await tabThrough(serviceCardControls);

    await tabThrough(paginationControls);

    await tabThrough(footerLinks);
  }, Promise.resolve());
}

test.describe('Services Page Accessibility Testing', () => {
  test('Should have no axe violations on services page', async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/services`);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the services page when search button is not clicked', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectNavigationAtBreakpoints(page, browserName, `${clientURL}/services`);
  });
});
