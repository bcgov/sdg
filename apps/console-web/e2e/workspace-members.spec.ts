import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { HOUSING, mockHousingMembers, PRIYA } from './support/mock-workspace-members';

test.describe('a workspace’s pages', () => {
  test('shows the Overview with the member count and how many services wait for review (R27)', async ({ page }) => {
    await mockHousingMembers(page, 'viewer', [{ ...PRIYA, role: 'admin', pending: null }]);
    await page.goto(`/w/${HOUSING.id}/overview`);
    const details = page.getByRole('article', { name: HOUSING.name });
    await expect(details).toContainText('Rent supplements and housing help');
    await expect(details).toContainText('2 members');
    await expect(page.getByRole('article', { name: 'Services' })).toContainText('No services are waiting for review.');
  });

  test('lets an admin add Pat as an editor through the dialog (R20)', async ({ page }) => {
    await mockHousingMembers(page, 'admin', [{ ...PRIYA, role: 'viewer', pending: null }]);
    await page.goto(`/w/${HOUSING.id}/members`);
    await expect(page.getByRole('row', { name: /Priya Sharma/ })).toBeVisible();
    await page.getByRole('button', { name: 'Add member' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a member' });
    await dialog.getByRole('searchbox', { name: /Find a person/ }).fill('pat');
    await dialog.getByRole('button', { name: /Pat Morgan/ }).click();
    await dialog.getByRole('button', { name: /Role/ }).click();
    await page.getByRole('option', { name: 'Editor' }).click();
    await dialog.getByRole('button', { name: 'Add member' }).click();

    await expect(page.getByText('Pat Morgan was added as editor.')).toBeVisible();
    await expect(page.getByRole('row', { name: /Pat Morgan/ })).toContainText('Editor');
  });

  test('shows the sole admin’s controls disabled with the reason (AE3)', async ({ page }) => {
    await mockHousingMembers(page, 'admin', [{ ...PRIYA, role: 'viewer', pending: 'access' }]);
    await page.goto(`/w/${HOUSING.id}/members`);
    await expect(page.getByRole('button', { name: 'Leave workspace' })).toBeDisabled();
    const remove = page.getByRole('button', { name: 'Remove Ada Lovelace' });
    await expect(remove).toBeDisabled();
    // react-aria ignores a hover until it has seen the pointer move.
    await page.mouse.move(1, 1);
    await remove.hover();
    await expect(page.getByRole('tooltip')).toHaveText('A workspace needs at least one admin');
    await expect(page.getByRole('row', { name: /Priya Sharma/ })).toContainText('Access pending');
  });
});
