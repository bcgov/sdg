import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { AXE_TAGS } from '../../setup/utils-accessibility';

const MINUTE_MS = 60_000;
const KEEP_ALIVE_INTERVAL_MS = 4 * MINUTE_MS;
const IDLE_LIMIT_MS = 30 * MINUTE_MS;
const START_TIME = Date.UTC(2026, 11, 15, 12, 0, 0);

const WARNING_TITLE = 'You’ll be signed out soon';

async function signInFreshContext(
  browser: Browser,
  clientURL: string,
  clientUsername: string,
  clientPassword: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  await page.goto(clientURL);

  await page.locator('sdg-header').getByRole('link', { name: 'Log In' }).click();
  await page.getByRole('button', { name: 'Test with username and password' }).click();
  await page.getByRole('textbox', { name: 'Email or username' }).fill(clientUsername);
  await page.getByRole('textbox', { name: 'Password' }).fill(clientPassword);
  await page.getByRole('button', { name: 'Continue' }).click();

  const expectedOrigin = new URL(clientURL).origin;
  await page.waitForURL((url) => url.origin === expectedOrigin && url.pathname === '/', {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.locator('sdg-header').locator('#user-menu-button')).toBeVisible();
  await page.close();
  return context;
}

async function mockKeepAlive(
  page: Page,
  handler: (callIndex: number) => { status: number; body?: unknown },
): Promise<{ count: () => number }> {
  let calls = 0;
  await page.route('**/api/auth/keep-alive', async (route) => {
    calls += 1;
    const result = handler(calls);
    await route.fulfill({
      status: result.status,
      contentType: 'application/json',
      body: JSON.stringify(result.body ?? {}),
    });
  });
  return { count: () => calls };
}

test.describe('Client session expiry & multi-tab sync', () => {
  // 1. An active user stays signed in
  // Sign in and go to https://sdg-test.apps.gold.devops.gov.bc.ca/settings.
  // For 35+ minutes, click, scroll or type on the page at least every couple of minutes. Don't reload or navigate.
  // Expected: a keep-alive about every 4 minutes, each answering 200. No warning, no sign-in, and Settings keeps working.
  test('Should let active user stay signed in for 35+ minutes without warning', async ({ page, clientURL }) => {
    let clockNow = START_TIME;
    await page.clock.install({ time: START_TIME });

    const keepAlive = await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: clockNow + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const advanceActive = async (remaining: number): Promise<void> => {
      if (remaining === 0) return;
      await page.getByRole('heading', { level: 1 }).click();
      clockNow += KEEP_ALIVE_INTERVAL_MS;
      await page.clock.fastForward(KEEP_ALIVE_INTERVAL_MS);
      await advanceActive(remaining - 1);
    };
    await advanceActive(9);

    expect(keepAlive.count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole('alertdialog', { name: WARNING_TITLE })).toHaveCount(0);
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  // 2. Idle warning appears
  // Sign in, go to /settings, then stop touching the page (keep the tab visible).
  // Note the time of the last keep-alive.
  // Expected: about 28 minutes after it, a dialog appears: "You'll be signed out soon", saying you'll be signed out in 2 minutes, with Stay signed in and Sign out buttons.
  // Focus is inside the dialog. Escape and clicking outside do not close it.
  test('Should display idle warning at 28 minutes, traps focus and ignores Escape/outside click', async ({
    page,
    clientURL,
  }) => {
    await page.clock.install({ time: START_TIME });
    await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    await page.clock.fastForward(28 * MINUTE_MS + 15_000);
    await page.clock.fastForward(15_000);

    const dialog = page.getByRole('alertdialog', { name: WARNING_TITLE });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('2 minutes');

    const signOutBtn = dialog.getByRole('button', { name: 'Sign out' });
    const staySignedInBtn = dialog.getByRole('button', { name: 'Stay signed in' });
    await expect(signOutBtn).toBeVisible();
    await expect(staySignedInBtn).toBeVisible();

    const focusInsideDialog = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(focusInsideDialog).toBe(true);

    // Escape and outside clicks must not close the dialog.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeVisible();
  });

  // 3. Stay signed in
  // With the warning open, click Stay signed in.
  // Expected: a new keep-alive answers 200, the dialog closes, and you stay on the page, signed in.
  test('Should renew session and close the warning when "Stay signed in" button is clicked', async ({
    page,
    clientURL,
  }) => {
    let clockNow = START_TIME;
    await page.clock.install({ time: START_TIME });
    const keepAlive = await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: clockNow + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    clockNow += 28 * MINUTE_MS + 15_000;
    await page.clock.fastForward(28 * MINUTE_MS + 15_000);
    await page.clock.fastForward(15_000);

    const dialog = page.getByRole('alertdialog', { name: WARNING_TITLE });
    await expect(dialog).toBeVisible();

    const renewResponse = page.waitForResponse('**/api/auth/keep-alive');
    await dialog.getByRole('button', { name: 'Stay signed in' }).click();
    await renewResponse;

    expect(keepAlive.count()).toBeGreaterThanOrEqual(2);
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/settings$/);
  });

  // 4. Sign out from the warning
  // With the warning open, click Sign out.
  // Expected: you go through Keycloak logout and land on the sdg-test home page signed out, with the header showing Log In.
  test('Should log out through Keycloak to the signed-out home page when "Sign out" button is clicked', async ({
    browser,
    clientURL,
    clientUsername,
    clientPassword,
  }) => {
    test.setTimeout(60_000);
    const context = await signInFreshContext(browser, clientURL, clientUsername, clientPassword);
    const page = await context.newPage();

    await page.clock.install({ time: START_TIME });
    await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    await page.clock.fastForward(28 * MINUTE_MS + 15_000);
    await page.clock.fastForward(15_000);
    const dialog = page.getByRole('alertdialog', { name: WARNING_TITLE });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.locator('sdg-header').getByRole('link', { name: 'Log In' })).toBeVisible({ timeout: 40_000 });
    expect(new URL(page.url()).origin).toBe(new URL(clientURL).origin);
    expect(new URL(page.url()).pathname).toBe('/');

    await context.close();
  });

  // 5. Session expires on a signed-in page
  // On /settings, leave the page idle and ignore the warning.
  // Expected: About 30 minutes after the last keep-alive, one more keep-alive answers 401 and you're sent to sign in.
  // After signing in, land back on /settings. At no point do you see "We couldn't load your details".
  test('Should redirect to sign-in without showing error fallback when session expires on /settings', async ({
    page,
    clientURL,
  }) => {
    await page.clock.install({ time: START_TIME });
    await mockKeepAlive(page, (call) =>
      call === 1
        ? { status: 200, body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS } }
        : { status: 401, body: { message: 'Unauthorized' } },
    );

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    // Intercept the BFF login navigation so we can verify returnTo=/settings without leaving the origin.
    let loginRedirectUrl = '';
    await page.route('**/api/auth/login**', async (route) => {
      loginRedirectUrl = route.request().url();
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in</body></html>' });
    });

    await page.clock.fastForward(IDLE_LIMIT_MS + 15_000);
    await page.clock.fastForward(15_000);
    await expect.poll(() => loginRedirectUrl).toContain('returnTo=%2Fsettings');
    await expect(page.getByText(/We couldn.t load your details/)).toHaveCount(0);
  });

  // 6. Session expires on a public page
  // Sign in, go to the home page or /services, and leave it idle as in case 5.
  // Expected: the header changes to Log In and you stay on the page, with no redirect to sign-in.
  test('Should display "Log In" link on public page header when session expires', async ({ page, clientURL }) => {
    await page.clock.install({ time: START_TIME });
    await mockKeepAlive(page, (call) =>
      call === 1
        ? { status: 200, body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS } }
        : { status: 401, body: { message: 'Unauthorized' } },
    );

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/services`);
    await initialKeepAlive;

    await page.clock.fastForward(IDLE_LIMIT_MS + 15_000);
    await page.clock.fastForward(15_000);

    const header = page.locator('sdg-header');
    await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();
    await expect(header.locator('#user-menu-button')).toHaveCount(0);
    await expect(page).toHaveURL(/\/services$/);
  });

  // 7. Coming back within the window
  // On /settings, stay idle for about 20 minutes (not past the warning), then click anywhere.
  // Expected: a keep-alive fires right away with 200. No warning, and you stay signed in.
  test('Should trigger an immediate keep-alive on click with no warning when returning within 20 minutes', async ({
    page,
    clientURL,
  }) => {
    let clockNow = START_TIME;
    await page.clock.install({ time: START_TIME });
    const keepAlive = await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: clockNow + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    clockNow += 20 * MINUTE_MS;
    await page.clock.fastForward(20 * MINUTE_MS);
    expect(keepAlive.count()).toBe(1);

    const immediateKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.getByRole('heading', { level: 1 }).click();
    await immediateKeepAlive;

    expect(keepAlive.count()).toBe(2);
    await expect(page.getByRole('alertdialog', { name: WARNING_TITLE })).toHaveCount(0);
    await expect(page).toHaveURL(/\/settings$/);
  });

  // 8. Hidden tab or sleeping laptop
  // On /settings, switch to a different browser tab (or minimize the window, or close the laptop lid) for 35+ minutes.
  // Come back and click on the page.
  // Expected: no keep-alives while the tab was hidden. On return you're sent to sign in, and after signing in you land back on /settings.
  test('Should not renew session and redirect to sign-in on return after 35+ minutes when tab is hidden', async ({
    page,
    clientURL,
  }) => {
    await page.addInitScript(() => {
      let state: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      });
      document.addEventListener('test-visibility', (event) => {
        if (event instanceof CustomEvent && (event.detail === 'hidden' || event.detail === 'visible')) {
          state = event.detail;
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
    });

    await page.clock.install({ time: START_TIME });
    const keepAlive = await mockKeepAlive(page, (call) =>
      call === 1
        ? { status: 200, body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS } }
        : { status: 401, body: { message: 'Unauthorized' } },
    );

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('test-visibility', { detail: 'hidden' }));
    });
    // Even with activity and 25 minutes passing while hidden, no 4-minute keep-alive fires.
    await page.clock.fastForward(25 * MINUTE_MS);
    await page.getByRole('heading', { level: 1 }).click();
    expect(keepAlive.count()).toBe(1);

    let loginRedirectUrl = '';
    await page.route('**/api/auth/login**', async (route) => {
      loginRedirectUrl = route.request().url();
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in</body></html>' });
    });

    // After 35+ minutes total, the 30-minute expiry check fires and redirects to sign-in.
    await page.clock.fastForward(10 * MINUTE_MS);
    await expect.poll(() => loginRedirectUrl).toContain('returnTo=%2Fsettings');
  });

  // 9. Two tabs: activity in one keeps both alive
  // Sign in and open /settings in tab A and tab B. Use two windows side by side so both tabs stay visible.
  // For 35 minutes, interact only with tab A. Leave B untouched.
  // Expected: tab B never shows the warning and isn't signed out. B's Network tab shows no keep-alives of its own after the first one.
  test('Should not send keep-alives from tab B when tab A is active', async ({ context, clientURL }) => {
    let clockNow = START_TIME;
    await context.clock.install({ time: START_TIME });

    const tabA = await context.newPage();
    const tabB = await context.newPage();

    const tabAKeepAlive = await mockKeepAlive(tabA, () => ({
      status: 200,
      body: { idleExpiresAt: clockNow + IDLE_LIMIT_MS },
    }));
    const tabBKeepAlive = await mockKeepAlive(tabB, () => ({
      status: 200,
      body: { idleExpiresAt: clockNow + IDLE_LIMIT_MS },
    }));

    const initA = tabA.waitForResponse('**/api/auth/keep-alive');
    await tabA.goto(`${clientURL}/settings`);
    await initA;

    const initB = tabB.waitForResponse('**/api/auth/keep-alive');
    await tabB.goto(`${clientURL}/settings`);
    await initB;
    expect(tabBKeepAlive.count()).toBe(1);

    const advanceTabs = async (remaining: number): Promise<void> => {
      if (remaining === 0) return;
      await tabA.bringToFront();
      await tabA.getByRole('heading', { level: 1 }).click();
      clockNow += KEEP_ALIVE_INTERVAL_MS;
      await context.clock.fastForward(KEEP_ALIVE_INTERVAL_MS);
      await advanceTabs(remaining - 1);
    };
    await advanceTabs(9);

    expect(tabAKeepAlive.count()).toBeGreaterThanOrEqual(8);
    expect(tabBKeepAlive.count()).toBe(1);
    await expect(tabB.getByRole('alertdialog', { name: WARNING_TITLE })).toHaveCount(0);
    await expect(tabB).toHaveURL(/\/settings$/);

    await tabA.close();
    await tabB.close();
  });

  // 10. Two tabs: Log Out signs out both
  // Open tab A on the home page and tab B on /settings, both signed in.
  // Click Log Out in tab A's header.
  // Expected: tab B immediately goes to the sign-in page. Since Keycloak's session ended too, it shows the Keycloak login, not an automatic sign-in.
  // Repeat with tab B on the home page instead.
  // Expected: tab B's header switches to Log In and it stays on the page.
  test('Should sign out tab B when "Log Out" button is clicked in tab A', async ({
    browser,
    clientURL,
    clientUsername,
    clientPassword,
  }) => {
    test.setTimeout(90_000);
    const context = await signInFreshContext(browser, clientURL, clientUsername, clientPassword);

    // Sub-case A: tab B on /settings redirects to Keycloak login.
    const tabA = await context.newPage();
    const tabB = await context.newPage();
    await tabA.goto(clientURL);
    await tabB.goto(`${clientURL}/settings`);
    await expect(tabB.getByRole('heading', { level: 1 })).toBeVisible();

    await tabA.locator('sdg-header').locator('#user-menu-button').click();
    await tabA.locator('sdg-header').getByRole('menuitem', { name: 'Log Out' }).click();

    await tabB.waitForURL((url) => url.origin !== new URL(clientURL).origin, {
      waitUntil: 'domcontentloaded',
    });
    await expect(tabB.getByRole('button', { name: 'Test with username and password' })).toBeVisible();

    await tabA.close();
    await tabB.close();
    await context.close();

    // Sub-case B: tab B on home page switches header to Log In and stays on the page.
    const context2 = await signInFreshContext(browser, clientURL, clientUsername, clientPassword);
    const tabA2 = await context2.newPage();
    const tabB2 = await context2.newPage();
    await tabA2.goto(clientURL);
    await tabB2.goto(clientURL);
    await expect(tabB2.locator('sdg-header').locator('#user-menu-button')).toBeVisible();

    await tabA2.locator('sdg-header').locator('#user-menu-button').click();
    await tabA2.locator('sdg-header').getByRole('menuitem', { name: 'Log Out' }).click();

    await expect(tabB2.locator('sdg-header').getByRole('link', { name: 'Log In' })).toBeVisible();
    await expect(tabB2.locator('sdg-header').locator('#user-menu-button')).toHaveCount(0);
    expect(new URL(tabB2.url()).pathname).toBe('/');

    await tabA2.close();
    await tabB2.close();
    await context2.close();
  });

  // 11. Accessibility of the warning
  // When the warning is open, use only the keyboard.
  // Expected: Tab moves between Sign out and Stay signed in without leaving the dialog, and Enter or Space activates them.
  // A screen reader announces it as an alert dialog titled "You'll be signed out soon".
  test('Should announce idle warning as alertdialog, trap Tab focus, and pass axe', async ({ page, clientURL }) => {
    await page.clock.install({ time: START_TIME });
    await mockKeepAlive(page, () => ({
      status: 200,
      body: { idleExpiresAt: START_TIME + IDLE_LIMIT_MS },
    }));

    const initialKeepAlive = page.waitForResponse('**/api/auth/keep-alive');
    await page.goto(`${clientURL}/settings`);
    await initialKeepAlive;

    await page.clock.fastForward(28 * MINUTE_MS + 15_000);
    await page.clock.fastForward(15_000);

    const dialog = page.getByRole('alertdialog', { name: WARNING_TITLE });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('2 minutes');

    const signOutBtn = dialog.getByRole('button', { name: 'Sign out' });
    const staySignedInBtn = dialog.getByRole('button', { name: 'Stay signed in' });
    await expect(signOutBtn).toBeVisible();
    await expect(staySignedInBtn).toBeVisible();

    const focusInsideDialog = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(focusInsideDialog).toBe(true);

    // Escape and outside clicks must not close the dialog.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(dialog).toBeVisible();

    // Tab stays trapped between the two buttons.
    await signOutBtn.focus();
    await page.keyboard.press('Tab');
    await expect(staySignedInBtn).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(signOutBtn).toBeFocused();

    const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(axe.violations).toEqual([]);
  });
});
