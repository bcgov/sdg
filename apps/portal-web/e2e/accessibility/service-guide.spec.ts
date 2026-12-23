import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { FULL_GUIDE } from '../../src/test-support/published-services';
import { mockServices } from '../mock-services';
import { AXE_TAGS, expectTabOrder, newTabLinks } from '../setup/utils-accessibility';
import { ZOOM_LEVELS } from '../setup/utils-layout';

const GUIDE_PATH = `/services/${FULL_GUIDE.id}`;

test.beforeEach(({ page }) => mockServices(page));

test.describe('Service Guide Accessibility Testing', () => {
  for (const width of [1280, 320]) {
    test(`Should have no axe violations on a full guide at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(GUIDE_PATH);
      await expect(page.getByRole('region', { name: 'Related services' })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test('Should reach every link of a full guide in reading order', async ({ page, browserName }) => {
    const main = page.getByRole('main');
    await expectTabOrder(
      page,
      browserName,
      GUIDE_PATH,
      [
        ...newTabLinks(main, [
          'Ministry of Water, Land and Resource Stewardship',
          'Go to the online service',
          'Learn more: In person',
        ]),
        main.getByRole('link', { name: '1-877-855-3222 ext. 4' }),
        main.getByRole('link', { name: 'fishing@example.gov.bc.ca' }),
        ...newTabLinks(main, ['Go to the contact page', 'Wildlife Act']),
        main.getByRole('link', { name: 'Boating licence' }),
        main.getByRole('link', { name: 'Hunting licence' }),
      ],
      [{ width: 1280, height: 800 }, ...ZOOM_LEVELS],
    );
  });
});
