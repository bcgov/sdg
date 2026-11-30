import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { expectTabOrderAtBreakpoints, newTabLinks, serviceBcContactLinks } from './utils';

test.describe('Contact Us Page Accessibility Testing', () => {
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
    const main = page.getByRole('main');

    const supportGuideControls = newTabLinks(main, [
      'How to set up the BC Services Card app',
      'How to log in from a computer',
      'How to get a BC Token',
    ]);

    await expectTabOrderAtBreakpoints(
      page,
      browserName,
      `${clientURL}/contact-us`,
      [],
      [],
      supportGuideControls,
      serviceBcContactLinks(main),
    );
  });
});
