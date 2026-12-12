import { expect, type Page, type TestInfo } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { LOADER_PATH, serveExternalSite } from './external-site';

async function expectFallbackBand(page: Page, expectedHeight = 104): Promise<void> {
  expect(await page.evaluate(() => customElements.get('sdg-header') === undefined)).toBe(true);
  const header = page.locator('sdg-header');
  expect((await header.boundingBox())?.height).toBe(expectedHeight);

  // Slotted light-DOM nav links stay hidden and never look like working or broken navigation.
  const slottedLinks = header.locator('a[slot="nav"]');
  const count = await slottedLinks.count();
  await Promise.all(Array.from({ length: count }, (_, i) => expect(slottedLinks.nth(i)).toBeHidden()));
  await expect(header.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Log In', exact: true })).toHaveCount(0);
}

async function attachScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const body = await page.screenshot();
  await testInfo.attach(name, { body, contentType: 'image/png' });
}

test.describe('shared header failure & fallback', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('hides slotted nav and keeps reserved space when the loader script is blocked on a partner page', async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.route(`**${LOADER_PATH}`, (route) => route.abort('blockedbyclient'));
    const external = await serveExternalSite({ page, baseURL });

    await page.goto(external);
    await expect(page.locator('html')).toHaveAttribute('data-loader', 'error');
    await expectFallbackBand(page, 104);

    // Host page content below the header remains usable.
    await expect(page.getByRole('link', { name: 'Next' })).toBeVisible();
    await attachScreenshot(page, testInfo, 'partner-loader-blocked');
  });

  test('shows no partial navigation or errors on narrow viewports when the manifest endpoint is unreachable (503)', async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/shared-ui/header/v1/manifest.json', (route) => route.fulfill({ status: 503 }));
    const manifestFailed = page.waitForEvent('console', {
      predicate: (entry) =>
        entry.type() === 'error' && entry.text().startsWith('shared-ui: header manifest request failed'),
    });
    const external = await serveExternalSite({ page, baseURL });

    await page.goto(external);
    await manifestFailed;
    await expectFallbackBand(page, 142);
    await attachScreenshot(page, testInfo, 'partner-manifest-503-narrow');
  });

  test('shows no personal data or broken navigation on portal-web when header assets are unreachable', async ({
    page,
  }, testInfo) => {
    const user = { id: 'p-1', name: 'Ada Lovelace', email: 'ada@example.com' };
    await page.route('**/api/auth/me', (route) => route.fulfill({ json: user }));
    await page.route('**/api/auth/keep-alive', (route) =>
      route.fulfill({ json: { idleExpiresAt: Date.now() + 30 * 60_000 } }),
    );
    await page.route('**/shared-ui/header/v1/**', (route) => route.abort('failed'));

    const configFailed = page.waitForEvent('console', {
      predicate: (entry) => entry.type() === 'error' && entry.text().startsWith('shared-ui: header loader config'),
    });

    await page.goto('/help');
    await configFailed;
    await expectFallbackBand(page, 104);

    // No personal data from the signed-in session leaks into the header or page.
    await expect(page.getByText('Ada Lovelace')).toHaveCount(0);
    await expect(page.getByText('ada@example.com')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Log Out/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await attachScreenshot(page, testInfo, 'portal-header-unreachable-signed-in');
  });
});
