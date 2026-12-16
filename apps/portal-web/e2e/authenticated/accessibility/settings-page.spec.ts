import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { AXE_TAGS, expectTabOrder } from '../../setup/utils-accessibility';
import { BREAKPOINTS, ZOOM_LEVELS } from '../../setup/utils-layout';

test.describe('Settings Page Accessibility Testing', () => {
  let main: Locator;
  let moreServicesControls: Locator[];

  test.beforeAll(async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/settings`);
    main = page.getByRole('main');
    moreServicesControls = [main.getByRole('link', { name: 'Change my address (opens in a new tab)' })];
  });

  test('Should have no axe violations on settings page', async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/settings`);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the settings page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(page, browserName, `${clientURL}/settings`, [...moreServicesControls], BREAKPOINTS, true);
  });

  test('Should have logical tab order and reach every control at each zoom level on the settings page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(page, browserName, `${clientURL}/settings`, [...moreServicesControls], ZOOM_LEVELS, true);
  });
});
