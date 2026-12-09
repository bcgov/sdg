import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { expectTabOrder, newTabLinks, serviceBcContactLinks } from '../../setup/utils-accessibility';
import { BREAKPOINTS, ZOOM_LEVELS } from '../../setup/utils-layout';

test.describe('Contact Us Page Accessibility Testing', () => {
  let main: Locator;
  let supportGuideControls: Locator[];
  test.beforeAll(async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/contact-us`);
    main = page.getByRole('main');

    supportGuideControls = newTabLinks(main, [
      'How to set up the BC Services Card app',
      'How to log in from a computer',
      'How to get a BC Token',
    ]);
  });

  test('Should have no axe violations on contact-us page', async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/contact-us`);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the contact us page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/contact-us`,
      [...supportGuideControls, ...serviceBcContactLinks(main)],
      BREAKPOINTS,
      true,
    );
  });

  test('Should have logical tab order and reach every control at each zoom level on the contact us page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/contact-us`,
      [...supportGuideControls, ...serviceBcContactLinks(main)],
      ZOOM_LEVELS,
      true,
    );
  });
});
