import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { VIEWPORTS } from '../../setup/utils-layout';

test.describe('Login Navigation E2E Test Suite', () => {
  for (const viewport of VIEWPORTS) {
    test(`Should show logged-in nav and user menu at ${viewport.width}x${viewport.height}`, async ({
      page,
      clientURL,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(clientURL);

      const header = page.locator('sdg-header');
      await expect(header.getByRole('link', { name: 'Log In' })).toHaveCount(0);

      const userMenuButton = header.locator('#user-menu-button');
      await expect(userMenuButton).toBeVisible();
      await expect(userMenuButton).toHaveAttribute('aria-haspopup', 'menu');
      await expect(userMenuButton).toHaveAttribute('aria-expanded', 'false');
      await expect(userMenuButton).toHaveAttribute('aria-controls', 'user-menu');

      if (viewport.width < 768) {
        await header.getByRole('button', { name: 'Menu' }).click();
      }
      await expect(header.getByRole('link', { name: 'Home' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Services' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Help' })).toBeVisible();
      await expect(header.getByRole('link', { name: 'Contact us' })).toBeVisible();
    });
  }

  test('Should open, navigate, and close user menu with mouse and keyboard, and visit /settings', async ({
    page,
    clientURL,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(clientURL);

    const header = page.locator('sdg-header');
    const userMenuButton = header.locator('#user-menu-button');
    const menu = header.locator('#user-menu');
    const settingsItem = menu.getByRole('menuitem', { name: 'Settings' });
    const logoutItem = menu.getByRole('menuitem', { name: 'Log Out' });

    // Mouse open & outside click close
    await userMenuButton.click();
    await expect(userMenuButton).toHaveAttribute('aria-expanded', 'true');
    await expect(menu).toBeVisible();
    await expect(settingsItem).toBeFocused();
    await page.getByRole('main').click();
    await expect(userMenuButton).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeHidden();

    // Keyboard: Enter opens, ArrowDown/ArrowUp move between items, Escape closes and restores focus
    await userMenuButton.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await expect(settingsItem).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(logoutItem).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(settingsItem).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(userMenuButton).toHaveAttribute('aria-expanded', 'false');
    await expect(userMenuButton).toBeFocused();

    // Settings item navigates to /settings
    await userMenuButton.click();
    await settingsItem.click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test('Should have no axe violations on logged-in home and settings pages', async ({ page, clientURL }) => {
    await page.goto(clientURL);
    const homeAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(homeAxe.violations).toEqual([]);

    await page.locator('sdg-header').locator('#user-menu-button').click();
    await page.locator('sdg-header').getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);

    const settingsAxe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(settingsAxe.violations).toEqual([]);
  });

  test('Should hide auth controls while loading and show logged-out nav when unauthenticated', async ({
    browser,
    clientURL,
  }) => {
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();
    let releaseMe: (() => void) | undefined;
    const mePending = new Promise<void>((resolve) => {
      releaseMe = resolve;
    });

    await page.route('**/api/auth/me', async (route) => {
      await mePending;
      await route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Unauthorized"}' });
    });

    await page.goto(clientURL);
    const header = page.locator('sdg-header');
    await expect(header.getByRole('link', { name: 'Log In' })).toHaveCount(0);
    await expect(header.locator('#user-menu-button')).toHaveCount(0);

    releaseMe?.();
    await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Set up' })).toBeVisible();
    await expect(header.locator('#user-menu-button')).toHaveCount(0);

    await context.close();
  });

  test('Should return to logged-out nav after logging out without a manual reload', async ({
    browser,
    clientURL,
    clientUsername,
    clientPassword,
  }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();
    await page.goto(`${clientURL}/services`);

    const header = page.locator('sdg-header');
    await header.getByRole('link', { name: 'Log In' }).click();
    await page.getByRole('button', { name: 'Test with username and password' }).click();
    await page.getByRole('textbox', { name: 'Email or username' }).fill(clientUsername);
    await page.getByRole('textbox', { name: 'Password' }).fill(clientPassword);
    await page.getByRole('button', { name: 'Continue' }).click();

    await page.waitForURL((url) => url.origin === new URL(clientURL).origin && url.pathname === '/services', {
      waitUntil: 'domcontentloaded',
    });
    const userMenuButton = header.locator('#user-menu-button');
    await expect(userMenuButton).toBeVisible();

    await userMenuButton.click();
    await header.getByRole('menuitem', { name: 'Log Out' }).click();

    await expect(userMenuButton).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();

    await context.close();
  });
});
