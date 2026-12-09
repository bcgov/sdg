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
  const heroSearch = main.getByRole('search');
  await expect(main.getByRole('heading', { level: 1, name: 'Access services online' })).toBeVisible();
  await expect(main.getByText('Find services, track application statuses and manage your profile')).toBeVisible();
  await expect(heroSearch).toBeVisible();
  await expect(heroSearch.getByRole('textbox', { name: 'Search for services' })).toBeVisible();
  await expect(heroSearch.getByRole('button', { name: 'Search', exact: true })).toBeVisible();

  const servicesSection = main.getByRole('region', { name: 'Find a service' });
  await expect(servicesSection.getByRole('heading', { level: 2, name: 'Find a service' })).toBeVisible();
  await expect(servicesSection.getByText('Choose from popular options or browse the full list.')).toBeVisible();
  await expect(servicesSection.locator('article')).toHaveCount(6);
  await expect(servicesSection.locator('article').first()).toBeVisible();
  await expect(servicesSection.getByRole('link', { name: 'View all services' })).toBeVisible();

  const accountSection = main.locator('.container-account');
  await expect(
    accountSection.getByRole('heading', { level: 2, name: 'Do more with a BC Services Card Account' }),
  ).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Discover Services' })).toBeVisible();
  await expect(accountSection.getByText('Browse and search for government services')).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Apply and track your requests' })).toBeVisible();
  await expect(
    accountSection.getByText('Submit applications online and check the status of your requests.'),
  ).toBeVisible();
  await expect(accountSection.getByRole('heading', { level: 3, name: 'Manage your information' })).toBeVisible();
  await expect(accountSection.getByText('View and update your information in one place.')).toBeVisible();
  await expect(accountSection.getByRole('link', { name: 'Log in with BC Services Card Account' })).toBeVisible();
  await expect(accountSection.getByRole('link', { name: 'Set up a BC Services Card Account' })).toBeVisible();

  const findMoreSection = main.locator('.container-find-more-services');
  await expect(findMoreSection.getByRole('heading', { level: 2, name: 'Find more services' })).toBeVisible();
  await expect(
    findMoreSection.getByText(
      "Looking for a service that isn't available here yet? These resources can help you find and access other B.C. government services.",
    ),
  ).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'Service BC' })).toBeVisible();
  await expect(findMoreSection.getByRole('link', { name: /Learn more about Service BC/ })).toBeVisible();
  await expect(findMoreSection.getByRole('link', { name: /Book an appointment/ })).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'FrontCounter BC' })).toBeVisible();
  await expect(findMoreSection.getByRole('link', { name: /Learn more about FrontCounter BC/ })).toBeVisible();
  await expect(findMoreSection.getByRole('heading', { level: 3, name: 'Courthouses' })).toBeVisible();
  await expect(findMoreSection.getByRole('link', { name: /Find courthouse locations/ })).toBeVisible();

  const contactSection = main.locator('.container-contact-information');
  await expect(contactSection.getByRole('heading', { level: 2, name: 'Contact information' })).toBeVisible();
  await expect(
    contactSection.getByText(
      'We’re here to help, Monday to Friday from 7:30 am to 5 pm. We’re closed on all statutory holidays.',
    ),
  ).toBeVisible();
  await expect(contactSection.getByText('Call Service BC at')).toBeVisible();
  await expect(contactSection.getByText('1-888-356-2741')).toBeVisible();
  await expect(contactSection.getByText('Video Relay Service (VRS)')).toBeVisible();
  await expect(contactSection.getByText('1-800-663-7867')).toBeVisible();
  await expect(contactSection.getByText('Telephone Device for the Deaf (TDD):')).toBeVisible();
  await expect(contactSection.getByText('711')).toBeVisible();

  await expect(page.getByRole('contentinfo')).toBeVisible();
};
