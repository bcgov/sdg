import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { VIEWPORTS } from '../layout/unauthenticated/utils';
import { testHomePage } from './utils';

test.describe('Microsoft Edge Browser Testing', () => {
  test('Should have no axe violations on home page', async ({ page, clientURL }) => {
    await page.goto(clientURL);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  for (const viewport of VIEWPORTS) {
    test(`Should show home page content and login button at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await testHomePage(page, viewport);
    });
  }
});
