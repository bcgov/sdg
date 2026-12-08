import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { expectTabOrder, serviceBcContactLinks } from '../../setup/utils-accessibility';
import { BREAKPOINTS, ZOOM_LEVELS } from '../../setup/utils-layout';

test.describe('Error Page Accessibility Testing', () => {
  let main: Locator;
  let errorPageControls: Locator[];

  test.beforeAll(async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/error`);
    main = page.getByRole('main');
    errorPageControls = ['Home Page', 'Services', 'Help'].map((name) => main.getByRole('link', { name }));
  });

  test('Should have no axe violations on the error page', async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/error`);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the error page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/error`,
      [...errorPageControls, ...serviceBcContactLinks(main)],
      BREAKPOINTS,
      true,
    );
  });

  test('Should have logical tab order and reach every control at each zoom level on the error page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/error`,
      [...errorPageControls, ...serviceBcContactLinks(main)],
      ZOOM_LEVELS,
      true,
    );
  });
});
