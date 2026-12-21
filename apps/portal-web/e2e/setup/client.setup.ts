import * as path from 'node:path';

import { expect } from '@playwright/test';
import { test as setup } from '@repo/playwright-config';

setup('authenticate', async ({ page, clientURL, clientUsername, clientPassword }) => {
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

  // Save cookies and localStorage to the JSON file
  await page.context().storageState({
    path: path.resolve(import.meta.dirname, 'client-auth.json'),
  });
  await page.close();
});
