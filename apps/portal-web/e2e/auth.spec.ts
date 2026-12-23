import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockServices } from './mock-services';

const user = { id: 'p-1', name: 'Ada Lovelace', email: 'ada@example.com' };

/**
 * Fakes portal-api's /api/auth/me in the browser, so the suite needs no API or Keycloak, and its session keep-alive,
 * which the signed-in app calls on load: the real portal-api has no session for a faked user and would answer 401,
 * which signs the app out.
 */
async function mockCurrentUser(page: Page, signedIn: () => boolean) {
  await page.route('**/api/auth/me', (route) =>
    signedIn()
      ? route.fulfill({ json: user })
      : route.fulfill({ status: 401, json: { statusCode: 401, message: 'Unauthorized' } }),
  );
  await page.route('**/api/auth/keep-alive', (route) =>
    signedIn()
      ? route.fulfill({ json: { idleExpiresAt: Date.now() + 30 * 60_000 } })
      : route.fulfill({ status: 401, json: { statusCode: 401, message: 'Unauthorized' } }),
  );
}

test.describe('portal-web auth', () => {
  test('shows Log In when signed out and starts the BFF login', async ({ page }) => {
    await mockCurrentUser(page, () => false);
    await page.route('**/api/auth/login**', (route) => route.fulfill({ body: 'login', contentType: 'text/plain' }));
    await page.goto('/?tab=reports');

    const logIn = page.getByRole('banner').getByRole('link', { name: 'Log In' });
    await expect(logIn).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ada Lovelace' })).toHaveCount(0);

    const loginRequest = page.waitForRequest('**/api/auth/login**');
    await logIn.click();
    const url = new URL((await loginRequest).url());
    expect(url.pathname).toBe('/api/auth/login');
    expect(url.searchParams.get('returnTo')).toBe('/?tab=reports');
  });

  test("shows the user's name as an account menu in the utility row when signed in", async ({ page }) => {
    await mockCurrentUser(page, () => true);
    await page.goto('/');

    const header = page.locator('sdg-header');
    const banner = header.getByRole('banner');
    const account = banner.getByRole('button', { name: 'Ada Lovelace' });
    await expect(account).toBeVisible();
    await expect(account).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: 'Log In', exact: true })).toHaveCount(0);
    // It sits on the right of the header's top row, above the nav.
    const [bannerBox, accountBox, contactUsBox] = await Promise.all(
      [banner, account, header.getByRole('link', { name: 'Contact us' })].map((l) => l.boundingBox()),
    );
    expect(accountBox!.x + accountBox!.width).toBeGreaterThan(bannerBox!.x + bannerBox!.width * 0.75);
    expect(accountBox!.y + accountBox!.height).toBeLessThanOrEqual(contactUsBox!.y);

    await account.click();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await expect(banner.getByRole('menuitem', { name: 'Settings' })).toBeFocused();
    await expect(banner.getByRole('menuitem', { name: 'Log Out' })).toBeVisible();
  });

  test('opens Settings client-side from the account menu', async ({ page }) => {
    await mockCurrentUser(page, () => true);
    await page.goto('/');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    const banner = page.locator('sdg-header').getByRole('banner');
    await banner.getByRole('button', { name: 'Ada Lovelace' }).click();
    await banner.getByRole('menuitem', { name: 'Settings' }).click();

    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Settings');
    expect(new URL(page.url()).pathname).toBe('/settings');
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
    await expect(banner.getByRole('menu')).toBeHidden();
  });

  test("goes home client-side from the header's logo", async ({ page }) => {
    await mockCurrentUser(page, () => false);
    await page.goto('/services');
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));

    await page
      .locator('sdg-header')
      .getByRole('link', { name: /Government of British Columbia/ })
      .click();

    await expect(page).toHaveURL((url) => url.pathname === '/');
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });

  test('sends a signed-out visitor from /settings to the BFF login, returning to Settings', async ({ page }) => {
    await mockCurrentUser(page, () => false);
    await page.route('**/api/auth/login**', (route) => route.fulfill({ body: 'login', contentType: 'text/plain' }));

    const loginRequest = page.waitForRequest('**/api/auth/login**');
    await page.goto('/settings?tab=profile');
    const url = new URL((await loginRequest).url());
    expect(url.pathname).toBe('/api/auth/login');
    expect(url.searchParams.get('returnTo')).toBe('/settings?tab=profile');
    await expect(page).toHaveURL(/\/api\/auth\/login/);
  });

  test('logs out through the BFF and returns to Log In (F3)', async ({ page }) => {
    let signedIn = true;
    await mockCurrentUser(page, () => signedIn);
    await page.route('**/api/auth/logout', (route) => {
      signedIn = false;
      return route.fulfill({ json: { redirectUrl: '/' } });
    });
    await page.goto('/contact-us');

    const logoutRequest = page.waitForRequest('**/api/auth/logout');
    await page.getByRole('banner').getByRole('button', { name: 'Ada Lovelace' }).click();
    await page.getByRole('banner').getByRole('menuitem', { name: 'Log Out' }).click();
    expect((await logoutRequest).method()).toBe('POST');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Log In' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ada Lovelace' })).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('shows a retry when sign-in failed because the service is unavailable', async ({ page }) => {
    await mockServices(page);
    await mockCurrentUser(page, () => false);
    await page.goto('/?authError=unavailable');

    await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
    const retry = page.getByRole('link', { name: 'Try again' });
    await expect(retry).toHaveAttribute('href', /^\/api\/auth\/login\?returnTo=/);
  });
});
