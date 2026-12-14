import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { SERVICES, SERVICES_PAGE_SIZE } from '../../../src/api/services';
import { FOOTER_LINKS, NAV_LINKS, tabThrough } from '../../setup/utils-accessibility';
import { BREAKPOINTS, ZOOM_LEVELS } from '../../setup/utils-layout';

const FIRST_PAGE_SERVICES = SERVICES.slice(0, SERVICES_PAGE_SIZE);

async function expectNavigation(
  page: Page,
  browserName: string,
  url: string,
  viewports: { width: number; height: number }[] = BREAKPOINTS,
) {
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const main = page.getByRole('main');
  const header = page.locator('sdg-header');
  // The footer's own links are in its shadow root; the site's are slotted light-DOM children of <sdg-footer>, outside
  // the shadow <footer>'s subtree, so links are found from the host.
  const footer = page.locator('sdg-footer');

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

  const expectPageTabOrder = async () => {
    await tabThrough(page, tab, [
      page.getByRole('link', { name: 'Skip to main content' }),
      header.locator('#user-menu-button'),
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

    await tabThrough(page, tab, searchBoxControls);

    await tabThrough(page, tab, [main.getByRole('tab', { name: 'All Services' })]);

    await tabThrough(page, tab, serviceCardControls);

    await tabThrough(page, tab, paginationControls);

    await tabThrough(page, tab, footerLinks);
  };

  await viewports.reduce(async (chain, viewport) => {
    await chain;
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(header.getByRole('button', { name: 'CHASE SAUCEDA' })).toBeVisible();
    await expect(main.getByRole('tab', { name: 'All Services' })).toBeVisible();
    await expectPageTabOrder();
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
    await expectNavigation(page, browserName, `${clientURL}/services`);
  });

  test('Should have logical tab order and reach every control at each zoom level on the services page when search button is not clicked', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectNavigation(page, browserName, `${clientURL}/services`, ZOOM_LEVELS);
  });
});
