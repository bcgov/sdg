import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { HOME_FEATURED_SERVICES_COUNT, SERVICES } from '../../../src/api/services';
import { expectTabOrderAtBreakpoints, serviceBcContactLinks } from './utils';

const FEATURED_SERVICES = SERVICES.slice(0, HOME_FEATURED_SERVICES_COUNT);

test.describe('Home Page Accessibility Testing', () => {
  test('Should have no axe violations on home page', async ({ page, clientURL }) => {
    await page.goto(clientURL);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the home page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    const main = page.getByRole('main');

    const featuredServiceControls = FEATURED_SERVICES.flatMap((service) => {
      const title = main.getByRole('link', { name: `${service.name} (opens in a new tab)`, exact: true });
      return service.links.apply ? [title, main.getByRole('link', { name: `Apply: ${service.name}` })] : [title];
    });

    const searchToolsControls = [
      main.getByRole('textbox', { name: 'Search for services' }),
      main.getByRole('button', { name: 'Search' }),
      ...featuredServiceControls,
      main.getByRole('link', { name: 'View all services' }),
    ];

    const accountControls = [
      main.getByRole('link', { name: 'Log in with BC Services Card Account' }),
      main.getByRole('link', { name: 'Set up a BC Services Card Account' }),
    ];

    const moreServicesControls = [
      main.getByRole('link', { name: 'Learn more about Service BC' }),
      main.getByRole('link', { name: 'Book an appointment' }),
      main.getByRole('link', { name: 'Learn more about FrontCounter BC' }),
      main.getByRole('link', { name: 'Find Courthouse locations' }),
    ];

    const contactControls = serviceBcContactLinks(main);

    await expectTabOrderAtBreakpoints(
      page,
      browserName,
      clientURL,
      searchToolsControls,
      accountControls,
      moreServicesControls,
      contactControls,
    );
  });
});
