import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Locator } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { expectTabOrder, newTabLinks, serviceBcContactLinks } from '../../setup/utils-accessibility';
import { BREAKPOINTS, ZOOM_LEVELS } from '../../setup/utils-layout';

test.describe('Help Page Accessibility Testing', () => {
  let main: Locator;
  let onThisPageControls: Locator[];
  let helpTopicControls: Locator[];
  let learnMoreControls: Locator[];

  test.beforeAll(async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/help`);

    main = page.getByRole('main');

    onThisPageControls = [
      'BC Services Card Account setup',
      'About Single Digital Gateway',
      'Data & Privacy',
      'Contact information',
    ].map((name) => main.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name, exact: true }));

    helpTopicControls = newTabLinks(main, [
      // Mobile app
      'How to set up the BC Services Card app',
      'How to set up the app on additional mobile devices using a QR code',
      'Check if you have a BC Services Card',
      'How to verify your email address during app setup',
      'Securing the app',
      // Username, password and BC Token
      'How to get a BC Token',
      'How to set up a username and password',
      'What a BC Token is and when you need one',
      // Verifying your identity
      'Why, when and how to verify your identity',
      'Audio and video tips when making a video call to verify identity',
      'Accepted ID',
      'Verification Loop',
      // Where to find information
      'Where to find information',
      'What information is shared from your account to other services',
      'What websites accept BC Services Card Login',
      // Login and how to use
      'How to log in on a phone or tablet - with the app',
      'How to log in from a computer - using the app',
      'How to log in using a username, password and BC Token',
      'What mobile app notifications are, when they’re sent, and troubleshooting',
      'Supported browsers',
      // Wallet
      'Digital Services Card',
      'Adding digital credentials',
      'Using your digital credentials',
      // Managing your account
      'Remove your account from the app',
      'Lost or stolen mobile device',
    ]);

    learnMoreControls = newTabLinks(main, ['Disclaimer', 'Privacy', 'Accessibility', 'Copyright']);
  });

  test('Should have no axe violations on help page', async ({ page, clientURL }) => {
    await page.goto(`${clientURL}/help`);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });

  test('Should have logical tab order and reach every control at each breakpoint on the help page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/help`,
      [...onThisPageControls, ...helpTopicControls, ...learnMoreControls, ...serviceBcContactLinks(main)],
      BREAKPOINTS,
      true,
    );
  });

  test('Should have logical tab order and reach every control at each zoom level on the help page', async ({
    page,
    clientURL,
    browserName,
  }) => {
    await expectTabOrder(
      page,
      browserName,
      `${clientURL}/help`,
      [...onThisPageControls, ...helpTopicControls, ...learnMoreControls, ...serviceBcContactLinks(main)],
      ZOOM_LEVELS,
      true,
    );
  });
});
