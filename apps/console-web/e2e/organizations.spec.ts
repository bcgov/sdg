import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockOrganizations } from './support/mock-organizations';

test.describe('Platform › Organizations', () => {
  test('lists, adds and retires an organization by keyboard (R4, R5)', async ({ page }) => {
    await mockOrganizations(page);
    await page.goto('/organizations');
    await expect(page.getByRole('row', { name: /Ministry of Health/ })).toBeVisible();

    await page.getByRole('button', { name: 'Add organization' }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Add organization' });
    const name = dialog.getByRole('textbox', { name: 'Name', exact: true });
    await name.focus();
    await page.keyboard.type('BC Parks');
    await dialog.getByRole('button', { name: /Region/ }).press('Enter');
    await expect(page.getByRole('option', { name: 'British Columbia' })).toBeFocused();
    await page.keyboard.type('koot');
    await expect(page.getByRole('option', { name: 'Kootenay' })).toBeFocused();
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: 'Add organization' }).press('Enter');
    await expect(page.getByText('Added BC Parks.')).toBeVisible();

    const row = page.getByRole('row', { name: /BC Parks/ });
    await expect(row).toContainText('Kootenay');
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/organizations\/org-2$/);
    await expect(page.getByRole('heading', { level: 1, name: 'BC Parks' })).toBeVisible();

    await page.getByRole('button', { name: 'Retire' }).press('Enter');
    const confirm = page.getByRole('alertdialog', { name: 'Retire BC Parks?' });
    await expect(confirm).toContainText('Published guides that name it keep naming it');
    await confirm.getByRole('button', { name: 'Retire' }).press('Enter');
    await expect(page.getByText('Retired BC Parks.')).toBeVisible();

    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Organizations' }).click();
    await expect(page.getByRole('row', { name: /BC Parks/ })).toContainText('Retired');
    await expect(page.getByRole('row', { name: /Ministry of Health/ })).not.toContainText('Retired');
  });
});
