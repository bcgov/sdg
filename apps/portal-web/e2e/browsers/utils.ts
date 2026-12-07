import { type Page, expect } from '@playwright/test';

/**
 * Test the home page for unauthenticated users.
 * @param page - The page to test.
 * @param breakpoint - The breakpoint to use for the test.
 */
export const testHomePage = async (page: Page, breakpoint: { width: number; height: number }) => {
  await page.setViewportSize(breakpoint);
  await page.goto('/');

  const header = page.locator('sdg-header');
  await expect(header.getByRole('link', { name: 'Log In' })).toBeVisible();

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Access services online' })).toBeVisible();
  await expect(main.getByText('Find services, track application statuses and manage your profile')).toBeVisible();
  await expect(main.getByRole('textbox', { name: 'Search for services' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Search', exact: true })).toBeVisible();

  const servicesSection = main.locator('.container-services');
  await expect(servicesSection.getByRole('heading', { level: 2, name: 'Find a service' })).toBeVisible();
  await expect(servicesSection.getByRole('link', { name: 'View all services' })).toBeVisible();

  const accountSection = main.locator('.container-account');
  await expect(
    accountSection.getByRole('heading', { level: 2, name: 'Do more with a BC Services Card Account' }),
  ).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Discover Services' })).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Apply and track your requests' })).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Manage your information' })).toBeVisible();
  await expect(accountSection.getByRole('link', { name: 'Log in with BC Services Card Account' })).toBeVisible();
  await expect(accountSection.getByRole('link', { name: 'Set up a BC Services Card Account' })).toBeVisible();

  const findMoreSection = main.locator('.container-find-more-services');
  await expect(findMoreSection.getByRole('heading', { level: 2, name: 'Find more services' })).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'Service BC' })).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'FrontCounter BC' })).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'Courthouses' })).toBeVisible();

  await expect(
    main.locator('.container-contact-information').getByRole('heading', { level: 2, name: 'Contact information' }),
  ).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();
};
