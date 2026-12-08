import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { VIEWPORTS, measureLayout, measureStyles, measureTypography, resolveCssColor } from '../../setup/utils-layout';

test.describe('Contact Us Page Layout Testing Suite', () => {
  test.describe('Contact Us Page Layout', () => {
    test('Should have expected page padding, section spacing, and Contact us heading typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/contact-us');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Contact us' })).toBeVisible();

      const pageBox = main.locator('> div > div');
      const pageStyles = await measureStyles(pageBox, {
        h1: 'h1',
        sections: ':scope > div:nth-child(2)',
        intro: ':scope > div:nth-child(2) > div:first-child',
        bullets: ':scope > div:nth-child(2) > div:first-child > ul',
      });
      const h1 = pageStyles.children['h1']!;
      const sections = pageStyles.children['sections']!;
      const intro = pageStyles.children['intro']!;
      const bullets = pageStyles.children['bullets']!;

      expect(pageStyles.padding.top).toBeCloseTo(24, 0);
      expect(pageStyles.padding.bottom).toBeCloseTo(24, 0);
      expect(pageStyles.rowGap).toBeCloseTo(24, 0);
      expect(sections.rowGap).toBeCloseTo(48, 0);
      expect(intro.rowGap).toBeCloseTo(16, 0);
      expect(bullets.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(bullets.padding.left).toBeCloseTo(24, 0);

      const typography = await measureTypography(pageBox, {
        h1: 'h1',
        introText: ':scope > div:nth-child(2) > div:first-child > p',
      });
      expect(h1.margin.top).toBe(0);
      expect(typography.children['h1']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h1']!.fontWeight).toBe('700');
      expect(typography.children['h1']!.fontSize).toBeCloseTo(28, 0);
      expect(typography.children['h1']!.lineHeight).toBeCloseTo(42, 0);
      expect(typography.children['introText']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['introText']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align intro block and avoid horizontal overflow at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/contact-us');
        const intro = page.locator('main > div > div > div:nth-child(2) > div:first-child');
        await expect(intro).toBeVisible();

        const layout = await measureLayout(intro, { listSelector: 'ul' });
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.items).toHaveLength(4);
      });
    }
  });

  test.describe('Contact Us Before You Call Section Layout', () => {
    test('Should have expected margin, padding, and step badge background color', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/contact-us');
      const section = page.locator('main section', { hasText: 'Before you call' });
      await expect(section).toBeVisible();

      const expectedBlue = await resolveCssColor(page, '--theme-blue-90');
      const styles = await measureStyles(section, {
        steps: 'ol',
        badge: 'ol > li > span[aria-hidden="true"]',
        stepTitle: 'ol h3',
        entries: 'ol ul',
        entry: 'ol ul > li',
      });
      const steps = styles.children['steps']!;
      const badge = styles.children['badge']!;
      const stepTitle = styles.children['stepTitle']!;
      const entries = styles.children['entries']!;
      const entry = styles.children['entry']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.rowGap).toBeCloseTo(16, 0);
      expect(steps.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(steps.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(badge.width).toBe(40);
      expect(badge.height).toBe(40);
      expect(badge.backgroundColor).toBe(expectedBlue);
      expect(stepTitle.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(entries.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(entries.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(entry.padding.top).toBeCloseTo(8, 0);
    });

    test('Should apply BC Sans font properties to section heading, step badges, titles, and entries', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/contact-us');
      const section = page.locator('main section', { hasText: 'Before you call' });
      await expect(section).toBeVisible();

      const typography = await measureTypography(section, {
        h2: 'h2',
        badge: 'ol > li > span[aria-hidden="true"]',
        stepTitle: 'ol h3',
        guideLink: 'ol a',
        haveReadyItem: 'ol > li:nth-child(2) ul > li',
      });
      const h2 = typography.children['h2']!;
      const badge = typography.children['badge']!;
      const stepTitle = typography.children['stepTitle']!;
      const guideLink = typography.children['guideLink']!;
      const haveReadyItem = typography.children['haveReadyItem']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(badge.fontFamily).toMatch(/BC Sans/i);
      expect(badge.fontWeight).toBe('700');
      expect(badge.color).not.toBe(badge.backgroundColor);
      expect(stepTitle.fontFamily).toMatch(/BC Sans/i);
      expect(stepTitle.fontWeight).toBe('700');
      expect(guideLink.fontFamily).toMatch(/BC Sans/i);
      expect(guideLink.fontWeight).toBe('400');
      expect(haveReadyItem.fontFamily).toMatch(/BC Sans/i);
      expect(haveReadyItem.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align edges and responsive 2-step grid at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/contact-us');
        const section = page.locator('main section', { hasText: 'Before you call' });
        await expect(section).toBeVisible();

        const layout = await measureLayout(section, {
          childSelectors: { h2: 'h2' },
          listSelector: 'ol',
        });
        const steps = layout.listRect!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.children['h2']!.rect.bottom).toBeLessThanOrEqual(steps.top);
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(2);

        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 2);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 2 : 1);
      });
    }
  });

  test.describe('Contact Us Contact Information Section Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/contact-us');
      const container = page.locator('.container-contact-information');
      await expect(container).toBeVisible();

      const expectedBlue = await resolveCssColor(page, '--theme-blue-90');
      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(container, {
        h2: 'h2',
        body: 'h2 + div',
        list: 'h2 + div > ul',
        firstItem: 'h2 + div > ul > li',
        badge: 'h2 + div > ul > li span[aria-hidden="true"]',
        entry: 'h2 + div > ul > li ul > li',
      });
      const h2 = styles.children['h2']!;
      const body = styles.children['body']!;
      const list = styles.children['list']!;
      const firstItem = styles.children['firstItem']!;
      const badge = styles.children['badge']!;
      const entry = styles.children['entry']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(h2.minHeight).toBe(48);
      expect(h2.padding.top).toBeCloseTo(4, 0);
      expect(h2.padding.left).toBeCloseTo(16, 0);
      expect(h2.backgroundColor).toBe(expectedBlue);
      expect(body.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(body.rowGap).toBeCloseTo(16, 0);
      expect(body.backgroundColor).toBe(expectedWhite);
      expect(list.margin.top).toBe(0);
      expect(list.padding.left).toBe(0);
      expect(firstItem.padding.top).toBeCloseTo(16, 0);
      expect(firstItem.padding.left).toBe(0);
      expect(entry.padding.top).toBeCloseTo(8, 0);
      expect(badge.width).toBe(40);
      expect(badge.height).toBe(40);
      expect(badge.backgroundColor).toBe(expectedBlue);
    });

    test('Should apply BC Sans font properties to heading, description, labels, and contact entries', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/contact-us');
      const container = page.locator('.container-contact-information');
      await expect(container).toBeVisible();

      const typography = await measureTypography(container, {
        h2: 'h2',
        body: 'h2 + div',
        bodyDesc: 'h2 + div > p',
        itemLabel: 'h2 + div > ul > li p',
        entry: 'h2 + div > ul > li ul > li',
        entryLink: 'h2 + div > ul > li ul > li a',
      });
      const h2 = typography.children['h2']!;
      const body = typography.children['body']!;
      const bodyDesc = typography.children['bodyDesc']!;
      const itemLabel = typography.children['itemLabel']!;
      const entry = typography.children['entry']!;
      const entryLink = typography.children['entryLink']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(h2.color).not.toBe(h2.backgroundColor);
      expect(bodyDesc.fontFamily).toMatch(/BC Sans/i);
      expect(bodyDesc.fontWeight).toBe('400');
      expect(bodyDesc.color).not.toBe(body.backgroundColor);
      expect(itemLabel.fontFamily).toMatch(/BC Sans/i);
      expect(itemLabel.fontWeight).toBe('700');
      expect(itemLabel.color).not.toBe(body.backgroundColor);
      expect(entry.fontFamily).toMatch(/BC Sans/i);
      expect(entry.fontWeight).toBe('400');
      expect(entry.color).not.toBe(body.backgroundColor);
      expect(entryLink.fontFamily).toMatch(/BC Sans/i);
      expect(entryLink.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align panel edges, 16px inset, and responsive 3-column grid at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/contact-us');
        const container = page.locator('.container-contact-information');
        await expect(container).toBeVisible();

        const layout = await measureLayout(container, {
          childSelectors: { h2: 'h2', bodyDesc: 'h2 + div > p' },
          listSelector: 'h2 + div > ul',
        });
        const h2 = layout.children['h2']!;
        const bodyDesc = layout.children['bodyDesc']!;
        const list = layout.listRect!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(h2.rect.bottom).toBeLessThanOrEqual(bodyDesc.rect.top);
        expect(bodyDesc.rect.bottom).toBeLessThanOrEqual(list.top);
        expect(bodyDesc.rect.left - layout.section.left).toBeCloseTo(17, 0);
        expect(list.left).toBeCloseTo(bodyDesc.rect.left, 0);
        expect(list.right).toBeCloseTo(bodyDesc.rect.right, 0);
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(3);

        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 3);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 3 : 1);
      });
    }
  });
});
