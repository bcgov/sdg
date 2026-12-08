import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { AXE_TAGS } from '../setup/utils-accessibility';
import { VIEWPORTS } from '../setup/utils-layout';
import { testHomePage } from './utils';

test.describe('Microsoft Edge Browser Testing', () => {
  test('Should have no axe violations on home page', async ({ page, clientURL }) => {
    await page.goto(clientURL);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations).toEqual([]);
  });

  for (const viewport of VIEWPORTS) {
    test(`Should show home page content and login button at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await testHomePage(page, viewport);
    });
  }
});
