import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { HOME_FEATURED_SERVICES_COUNT, SERVICES } from '../../src/api/services';
import { expectTabOrder, serviceBcContactLinks } from '../setup/utils-accessibility';
import { ZOOM_LEVELS } from '../setup/utils-layout';

const FEATURED_SERVICES = SERVICES.slice(0, HOME_FEATURED_SERVICES_COUNT);

test.describe('Home Page Accessibility Testing', () => {
  let main: Locator;
  let searchToolsControls: Locator[];
  let accountControls: Locator[];
  let moreServicesControls: Locator[];

  test.beforeAll(async ({ page, clientURL }) => {
    await page.goto(clientURL);
    main = page.getByRole('main');

    const featuredServiceControls = FEATURED_SERVICES.flatMap((service) => {
      const title = main.getByRole('link', { name: `${service.name} (opens in a new tab)`, exact: true });
      return service.links.apply ? [title, main.getByRole('link', { name: `Apply: ${service.name}` })] : [title];
    });

    searchToolsControls = [
      main.getByRole('textbox', { name: 'Search for services' }),
      main.getByRole('button', { name: 'Search' }),
      ...featuredServiceControls,
      main.getByRole('link', { name: 'View all services' }),
    ];

    accountControls = [
      main.getByRole('link', { name: 'Log in with BC Services Card Account' }),
      main.getByRole('link', { name: 'Set up a BC Services Card Account' }),
    ];

    moreServicesControls = [
      'Learn more about Service BC',
      'Book an appointment',
      'Learn more about FrontCounter BC',
      'Find Courthouse locations',
    ].map((name) => main.getByRole('link', { name }));
  });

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
    await expectTabOrder(page, browserName, clientURL, [
      ...searchToolsControls,
      ...accountControls,
      ...moreServicesControls,
      ...serviceBcContactLinks(main),
    ]);
  });

  test('Should have logical tab order and reach every control at each zoom level on the home page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      clientURL,
      [...searchToolsControls, ...accountControls, ...moreServicesControls, ...serviceBcContactLinks(main)],
      ZOOM_LEVELS,
    );
  });
});
