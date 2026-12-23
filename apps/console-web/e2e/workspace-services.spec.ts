import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockServices } from './support/mock-services';
import { HOUSING } from './support/mock-workspace-members';

const SERVICES = `/w/${HOUSING.id}/services`;

test.describe('a workspace’s Services', () => {
  test('takes a service from draft to published and back to unpublished (F1)', async ({ page }) => {
    await mockServices(page, 'admin');
    await page.goto(SERVICES);
    await page.getByRole('row', { name: /Rental assistance/ }).click();
    const service = page.getByRole('region', { name: 'Rental assistance' });
    await expect(service.getByText('Returned', { exact: true })).toBeVisible();
    await expect(page.getByText('Say how long the review takes.')).toBeVisible();

    await service.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('Submitted Rental assistance for review.')).toBeVisible();
    await expect(service.getByText('In review', { exact: true })).toBeVisible();

    await service.getByRole('button', { name: 'Publish' }).click();
    const publish = page.getByRole('alertdialog', { name: 'Publish Rental assistance?' });
    await publish.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Published Rental assistance.')).toBeVisible();
    await expect(service.getByText('Published', { exact: true })).toBeVisible();
    await expect(service.getByRole('button', { name: 'Delete' })).toHaveCount(0);

    await service.getByRole('button', { name: 'Unpublish' }).click();
    const unpublish = page.getByRole('alertdialog', { name: 'Unpublish Rental assistance?' });
    await unpublish.getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByText('Unpublished Rental assistance.')).toBeVisible();
    await expect(service.getByRole('button', { name: 'Publish again' })).toBeVisible();

    await page.getByRole('tab', { name: 'History' }).click();
    const published = page.getByRole('row').filter({ hasText: 'View version' });
    await expect(published).toContainText('Pat Morgan');
    await published.getByRole('link', { name: /View version/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Rental assistance' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Rental assistance' }).click();
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByRole('grid', { name: 'History' })).toBeVisible();
  });

  test('gives a viewer the services to read and nothing to change (R24)', async ({ page }) => {
    await mockServices(page, 'viewer');
    await page.goto(SERVICES);
    await expect(page.getByRole('row', { name: /Home repair grants/ })).toContainText('In review');
    await expect(page.getByRole('button', { name: 'Create service' })).toHaveCount(0);
    await page.getByRole('row', { name: /Bike storage/ }).click();
    const service = page.getByRole('region', { name: 'Bike storage' });
    await expect(service).toBeVisible();
    await expect(service.getByRole('button')).toHaveCount(0);
    await expect(service.getByRole('link')).toHaveCount(0);
    await expect(page.getByText('Missing. Needed before this can be published.')).toHaveCount(7);
  });
});
