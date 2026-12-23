import { AxeBuilder } from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { FULL_GUIDE } from '../../src/test-support/published-services';
import { mockServices } from '../mock-services';
import { AXE_TAGS, expectTabOrder, newTabLinks } from '../setup/utils-accessibility';
import { ZOOM_LEVELS } from '../setup/utils-layout';

const GUIDE_PATH = `/services/${FULL_GUIDE.id}`;

/** The "On this page" links show from this width. */
const NAV_MIN_WIDTH = 900;
const isWide = ({ width }: { width: number }) => width >= NAV_MIN_WIDTH;
const SECTIONS = [
  'Overview',
  'Eligibility',
  'Cost',
  'Documents needed',
  'Ways to access it',
  'What you receive',
  'Contact',
  'Where it’s available',
  'Legislation',
  'Life or business events',
  'Related services',
];

test.beforeEach(({ page }) => mockServices(page));

test.describe('Service Guide Accessibility Testing', () => {
  for (const width of [1280, 320]) {
    test(`Should have no axe violations on a full guide at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(GUIDE_PATH);
      await expect(page.getByRole('region', { name: 'Related services' })).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test('Should reach every link of a full guide in reading order', async ({ page, browserName }) => {
    const main = page.getByRole('main');
    const nav = main.getByRole('navigation', { name: 'On this page' });
    const breadcrumb = main.getByRole('navigation', { name: 'Breadcrumb' });
    const header = [
      breadcrumb.getByRole('link', { name: 'Services' }),
      ...newTabLinks(main, ['Go to the online service']),
    ];
    const content = [
      ...newTabLinks(main, ['Ministry of Water, Land and Resource Stewardship', 'Online', 'In person']),
      main.getByRole('link', { name: '1-877-855-3222 ext. 4' }),
      main.getByRole('link', { name: 'fishing@example.gov.bc.ca' }),
      ...newTabLinks(main, ['Go to the contact page', 'Wildlife Act']),
      main.getByRole('link', { name: 'Boating licence' }),
      main.getByRole('link', { name: 'Hunting licence' }),
    ];
    const sections = SECTIONS.map((name) => nav.getByRole('link', { name }));
    const viewports = [{ width: 1280, height: 800 }, ...ZOOM_LEVELS];
    await expectTabOrder(page, browserName, GUIDE_PATH, [...header, ...sections, ...content], viewports.filter(isWide));
    await expectTabOrder(
      page,
      browserName,
      GUIDE_PATH,
      [...header, ...content],
      viewports.filter((viewport) => !isWide(viewport)),
    );
  });
});
