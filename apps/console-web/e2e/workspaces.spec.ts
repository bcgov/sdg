import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockSession, type MockMyWorkspaces } from './support/mock-console-api';

const GRANTS = { id: '8a7e4d2f-3b5c-4d9e-8f1a-2b3c4d5e6f7a', name: 'Small Business Grants' };
const PARKS = { id: '9b8f5e3a-4c6d-4e0f-9a2b-3c4d5e6f7a8b', name: 'Parks Permits' };
const AT = '2026-11-01T17:00:00.000Z';

const read = (workspace: { id: string; name: string }) => ({
  ...workspace,
  description: null,
  status: 'active',
  sync: 'synced',
  readOnly: false,
  admins: [],
  memberCount: 1,
  createdBy: { principalId: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', displayName: 'Ada Lovelace' },
  createdAt: AT,
  updatedAt: AT,
});

async function mockWorkspaces(page: Page, myWorkspaces: MockMyWorkspaces): Promise<void> {
  await mockSession(page, () => true, myWorkspaces);
  await page.route('**/api/v1/console/workspaces/*/services?*', (route) =>
    route.fulfill({ json: { items: [], total: 0, limit: 1, offset: 0 } }),
  );
  await page.route('**/api/v1/console/workspaces/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    const found = [GRANTS, PARKS].find((workspace) => workspace.id === id);
    return found ? route.fulfill({ json: read(found) }) : route.fulfill({ status: 404, json: { statusCode: 404 } });
  });
}

const member = (workspace: { id: string; name: string }, role: string, viaPlatform = false) => ({
  ...workspace,
  role: viaPlatform ? 'admin' : role,
  viaPlatform,
  memberRole: role,
});

test.describe('the workspace switcher', () => {
  test('lands staff in their workspace and switches by keyboard, with no Platform entry (R11, R23)', async ({
    page,
  }) => {
    await mockWorkspaces(page, {
      isPlatformAdmin: false,
      workspaces: [member(GRANTS, 'editor'), member(PARKS, 'viewer')],
    });
    await page.goto('/');
    await expect(page).toHaveURL(new RegExp(`/w/${GRANTS.id}/overview$`));

    const trigger = page.getByRole('button', { name: `Switch workspace: ${GRANTS.name}, Editor` });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Switch workspace' });
    await expect(dialog.getByRole('searchbox', { name: 'Find a workspace' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: /Platform/ })).toHaveCount(0);

    await page.keyboard.type('parks');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/w/${PARKS.id}/overview$`));
    await expect(page.getByRole('button', { name: `Switch workspace: ${PARKS.name}, Viewer` })).toBeVisible();
  });

  for (const width of [1280, 390]) {
    test(`opens Create workspace from the switcher's footer at ${width}px, with focus in its dialog`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockWorkspaces(page, { isPlatformAdmin: true, workspaces: [member(GRANTS, 'editor', true)] });
      await page.goto(`/w/${GRANTS.id}/overview`);
      if (width < 768) await page.getByRole('button', { name: 'Open navigation' }).click();
      await page.getByRole('button', { name: /^Switch workspace/ }).click();
      const switcher = page.getByRole('dialog', { name: 'Switch workspace' });
      await switcher.getByRole('button', { name: 'Create workspace' }).click();

      await expect(page).toHaveURL(/\/workspaces\?create=true$/);
      const dialog = page.getByRole('dialog', { name: 'Create workspace' });
      const name = dialog.getByRole('textbox', { name: 'Name' });
      await name.click();
      await page.keyboard.type('Housing');
      await expect(name).toHaveValue('Housing');
      await expect(page.getByRole('dialog', { name: 'Navigation' })).toHaveCount(0);
      await expect(name).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/workspaces$/);
    });
  }

  test('turns the sidebar navy in Platform mode and back in a workspace (R24)', async ({ page }) => {
    await mockWorkspaces(page, { isPlatformAdmin: true, workspaces: [member(GRANTS, 'editor', true)] });
    await page.goto('/');
    const sidebar = page.locator('#app-sidebar');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(sidebar).toHaveAttribute('data-mode', 'platform');
    // Primary Blue, from the BC tokens.
    await expect(sidebar).toHaveCSS('background-color', 'rgb(1, 51, 102)');

    await page.getByRole('button', { name: 'Switch workspace: Platform administration' }).click();
    await page
      .getByRole('dialog', { name: 'Switch workspace' })
      .getByRole('option', { name: /Small Business Grants/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/w/${GRANTS.id}/overview$`));
    await expect(sidebar).toHaveAttribute('data-mode', 'workspace');
    await expect(
      page.getByRole('button', { name: `Switch workspace: ${GRANTS.name}, Admin (platform)` }),
    ).toBeVisible();
  });
});
