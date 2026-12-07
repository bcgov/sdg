import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { VIEWPORTS, measureLayout, measureStyles, measureTypography, resolveCssColor } from './utils';

test.describe('Help Page Layout Testing Suite', () => {
  test.describe('Help Page Layout', () => {
    test('Should have expected page padding, section spacing, and Help heading typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();

      const pageBox = main.locator('> div > div');
      const pageStyles = await measureStyles(pageBox, {
        h1: 'h1',
        sections: ':scope > div:has(> #account-setup)',
        contentsList: 'nav ul',
      });
      const h1 = pageStyles.children['h1']!;
      const sections = pageStyles.children['sections']!;
      const contentsList = pageStyles.children['contentsList']!;

      expect(pageStyles.padding.top).toBeCloseTo(24, 0);
      expect(pageStyles.padding.bottom).toBeCloseTo(24, 0);
      expect(pageStyles.rowGap).toBeCloseTo(24, 0);
      expect(sections.rowGap).toBeCloseTo(48, 0);
      expect(contentsList.margin.top).toBe(0);
      expect(contentsList.padding.left).toBe(0);

      const typography = await measureTypography(pageBox, {
        h1: 'h1',
        contentsTitle: 'nav p',
      });
      expect(h1.margin.top).toBe(0);
      expect(typography.children['h1']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h1']!.fontWeight).toBe('700');
      expect(typography.children['h1']!.fontSize).toBeCloseTo(28, 0);
      expect(typography.children['h1']!.lineHeight).toBeCloseTo(42, 0);
      expect(typography.children['contentsTitle']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['contentsTitle']!.fontWeight).toBe('700');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should lay out "On this page" links cleanly and avoids horizontal overflow at ${viewport.width}px`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/help');
        const nav = page.locator('main nav');
        await expect(nav).toBeVisible();

        const layout = await measureLayout(nav, { listSelector: 'ul' });
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(5);

        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 2);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 5 : 3);
      });
    }

    test('Should render Browse all services without an underline and navigates to /services', async ({ page }) => {
      await page.goto('/help');
      const link = page.getByRole('link', { name: 'Browse all services' });
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await link.hover();
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await link.click();
      await expect(page).toHaveURL(/\/services$/);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Services');
    });
  });

  test.describe('Help Page Account Setup Section Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const section = page.locator('#account-setup section');
      await expect(section).toBeVisible();

      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const expectedBlue10 = await resolveCssColor(page, '--theme-blue-10');
      const styles = await measureStyles(section, {
        list: 'ul',
        topic: 'ul > li',
        badge: 'ul > li span[aria-hidden="true"]',
      });
      const list = styles.children['list']!;
      const topic = styles.children['topic']!;
      const badge = styles.children['badge']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.rowGap).toBeCloseTo(16, 0);
      expect(list.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(list.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(topic.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(topic.backgroundColor).toBe(expectedWhite);
      expect(badge.width).toBe(40);
      expect(badge.height).toBe(40);
      expect(badge.backgroundColor).toBe(expectedBlue10);
    });

    test('Should apply BC Sans font properties to section and topic card typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const section = page.locator('#account-setup section');
      await expect(section).toBeVisible();

      const typography = await measureTypography(section, {
        h2: 'h2',
        desc: ':scope > div > p',
        topicTitle: 'ul h3',
        topicDesc: 'ul p',
        topicLink: 'ul a',
      });
      const h2 = typography.children['h2']!;
      const desc = typography.children['desc']!;
      const topicTitle = typography.children['topicTitle']!;
      const topicDesc = typography.children['topicDesc']!;
      const topicLink = typography.children['topicLink']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(h2.fontSize).toBeGreaterThan(desc.fontSize);
      expect(desc.fontFamily).toMatch(/BC Sans/i);
      expect(desc.fontWeight).toBe('400');

      expect(topicTitle.fontFamily).toMatch(/BC Sans/i);
      expect(topicTitle.fontWeight).toBe('700');
      expect(topicTitle.fontSize).toBeGreaterThan(topicDesc.fontSize);
      expect(topicDesc.fontFamily).toMatch(/BC Sans/i);
      expect(topicDesc.fontWeight).toBe('400');
      expect(topicLink.fontFamily).toMatch(/BC Sans/i);
      expect(topicLink.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align edges and responsive 2-column topic grid at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/help');
        const section = page.locator('#account-setup section');
        await expect(section).toBeVisible();

        const layout = await measureLayout(section, {
          childSelectors: { h2: 'h2', desc: ':scope > div > p' },
          listSelector: ':scope > ul',
        });
        const list = layout.listRect!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.children['h2']!.rect.bottom).toBeLessThanOrEqual(layout.children['desc']!.rect.top);
        expect(layout.children['desc']!.rect.bottom).toBeLessThanOrEqual(list.top);

        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(7);
        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 2);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 7 : 4);
      });
    }
  });

  test.describe('Help Page Services and Platforms Section Layout', () => {
    test('Should have expected margin, padding, and table background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const section = page.locator('#services-and-platforms section');
      await expect(section).toBeVisible();

      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(section, {
        table: 'table',
        th: 'th',
        td: 'td',
      });
      const table = styles.children['table']!;
      const th = styles.children['th']!;
      const td = styles.children['td']!;

      expect(styles.rowGap).toBeCloseTo(16, 0);
      expect(table.backgroundColor).toBe(expectedWhite);
      expect(th.height).toBe(64);
      expect(th.padding.top).toBeCloseTo(16, 0);
      expect(td.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
    });

    test('Should apply BC Sans font properties to section heading, table headers, and cells', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const section = page.locator('#services-and-platforms section');
      await expect(section).toBeVisible();

      const typography = await measureTypography(section, {
        h2: 'h2',
        th: 'th',
        td: 'tbody td:nth-child(2)',
      });
      expect(typography.children['h2']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h2']!.fontWeight).toBe('700');
      expect(typography.children['th']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['th']!.fontWeight).toBe('700');
      expect(typography.children['td']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['td']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align table width, tag column, and Browse CTA at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/help');
        const section = page.locator('#services-and-platforms section');
        await expect(section).toBeVisible();

        const layout = await measureLayout(section, {
          childSelectors: { table: 'table', tagCol: 'th:first-child', cta: 'a' },
        });
        const table = layout.children['table']!;
        const tagCol = layout.children['tagCol']!;
        const cta = layout.children['cta']!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(table.rect.left).toBeCloseTo(layout.rootLeft, 0);
        expect(table.rect.right).toBeCloseTo(layout.rootRight, 0);
        if (viewport.width > 768) {
          expect(tagCol.rect.width).toBeCloseTo(240, 0);
        }
        expect(cta.rect.top).toBeGreaterThanOrEqual(table.rect.bottom);
        expect(cta.rect.left).toBeCloseTo(layout.rootLeft, 0);
      });
    }
  });

  test.describe('Help Page Data & Privacy Section Layout', () => {
    test('Should have expected spacing and BC Sans typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const section = page.locator('#data-and-privacy section');
      await expect(section).toBeVisible();

      const styles = await measureStyles(section, {
        paragraph: 'p',
        learnMore: 'div:has(> ul)',
        learnMoreList: 'ul',
      });
      expect(styles.rowGap).toBeCloseTo(16, 0);
      expect(styles.children['paragraph']!.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.children['learnMore']!.minHeight).toBe(40);
      expect(styles.children['learnMoreList']!.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });

      const typography = await measureTypography(section, {
        h2: 'h2',
        paragraph: 'p',
        link: 'ul a',
      });
      expect(typography.children['h2']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h2']!.fontWeight).toBe('700');
      expect(typography.children['paragraph']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['paragraph']!.fontWeight).toBe('400');
      expect(typography.children['link']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['link']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align edges and wrap Learn more links cleanly at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/help');
        const section = page.locator('#data-and-privacy section');
        await expect(section).toBeVisible();

        const layout = await measureLayout(section, { listSelector: 'ul' });
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.items).toHaveLength(4);
        for (const item of layout.items) {
          expect(item.rect.left).toBeGreaterThanOrEqual(layout.rootLeft - 1);
          expect(item.rect.right).toBeLessThanOrEqual(layout.rootRight + 1);
        }
      });
    }
  });

  test.describe('Help Page Contact Information Section Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/help');
      const wrapper = page.locator('#contact-information');
      await expect(wrapper).toBeVisible();

      const expectedBlue = await resolveCssColor(page, '--theme-blue-90');
      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(wrapper, {
        panel: 'section',
        h2: 'h2',
        body: 'h2 + div',
        badge: 'h2 + div > ul > li span[aria-hidden="true"]',
      });
      const panel = styles.children['panel']!;
      const h2 = styles.children['h2']!;
      const body = styles.children['body']!;
      const badge = styles.children['badge']!;

      expect(styles.margin.top).toBeCloseTo(24, 0);
      expect(styles.margin.bottom).toBeCloseTo(24, 0);
      expect(panel.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(h2.minHeight).toBe(48);
      expect(h2.backgroundColor).toBe(expectedBlue);
      expect(body.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(body.backgroundColor).toBe(expectedWhite);
      expect(badge.width).toBe(40);
      expect(badge.height).toBe(40);
      expect(badge.backgroundColor).toBe(expectedBlue);
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align panel edges and responsive 3-column grid at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/help');
        const panel = page.locator('#contact-information section');
        await expect(panel).toBeVisible();

        const layout = await measureLayout(panel, {
          childSelectors: { h2: 'h2', bodyDesc: 'h2 + div > p' },
          listSelector: 'h2 + div > ul',
        });
        const list = layout.listRect!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.children['bodyDesc']!.rect.left - layout.section.left).toBeCloseTo(17, 0);
        expect(list.left).toBeCloseTo(layout.children['bodyDesc']!.rect.left, 0);
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(3);

        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 3);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 3 : 1);
      });
    }
  });
});
