import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { DEPENDS_GUIDE, FULL_GUIDE } from '../src/test-support/published-services';
import { mockServices } from './mock-services';

const GUIDE_PATH = `/services/${FULL_GUIDE.id}`;
const UNPUBLISHED_PATH = '/services/00000000-0000-4000-8000-999999999999';

test.beforeEach(({ page }) => mockServices(page));

test.describe('Service guide', () => {
  test('Should open signed out from a card’s details icon on Services (F5, R27, R28)', async ({ page }) => {
    await page.goto('/services?q=fishing');
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'View details of Fishing licence' }).click();
    await expect(page).toHaveURL(GUIDE_PATH);
    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Fishing licence');
    await expect(main.getByRole('link', { name: 'Go to the online service (opens in a new tab)' })).toHaveAttribute(
      'href',
      'https://fishing.gov.bc.ca/buy',
    );

    await page.goBack();
    await expect(page).toHaveURL('/services?q=fishing');
    await expect(main.getByRole('article')).toHaveCount(1);
  });

  test('Should open from a shared link, with its answers in words (AE12)', async ({ page }) => {
    await page.goto(`/services/${DEPENDS_GUIDE.id}`);
    await expect(page.getByRole('main').getByText('Depends on what you use it for.')).toHaveCount(3);
  });

  test('Should show Not Found, asking once, for a service that isn’t published (AE9, R30)', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/shared/services')) asked.push(request.url());
    });
    await page.goto(UNPUBLISHED_PATH);
    await expect(page.getByText('Error 404 - Page not found')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(asked).toHaveLength(1);
  });

  for (const width of [320, 768, 1280]) {
    test(`Should fit the page without scrolling sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(GUIDE_PATH);
      await expect(page.getByRole('region', { name: 'Related services' })).toBeVisible();
      const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
      expect(scrollWidth).toBe(clientWidth);
    });
  }
});
