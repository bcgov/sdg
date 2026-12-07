import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { measureLayout, measureStyles, measureTypography, resolveCssColor, VIEWPORTS } from './utils';

test.describe('Services Page Layout Testing Suite', () => {
  test.describe('Services Page Layout', () => {
    test('has expected layout padding, header spacing, and Services heading typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible();

      const layoutRoot = main.locator('> div > div');
      const styles = await measureStyles(layoutRoot, {
        primary: ':scope > div',
        header: 'header',
        h1: 'h1',
        description: 'header > p',
      });
      const primary = styles.children['primary']!;
      const header = styles.children['header']!;
      const h1 = styles.children['h1']!;
      const description = styles.children['description']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(primary.padding.top).toBeCloseTo(24, 0);
      expect(primary.padding.bottom).toBeCloseTo(24, 0);
      expect(primary.rowGap).toBeCloseTo(24, 0);
      expect(header.rowGap).toBeCloseTo(16, 0);
      expect(header.padding.bottom).toBeCloseTo(24, 0);
      expect(h1.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(description.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(description.padding.top).toBeCloseTo(4, 0);

      const typography = await measureTypography(layoutRoot, {
        h1: 'h1',
        description: 'header > p',
      });
      expect(typography.children['h1']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h1']!.fontWeight).toBe('700');
      expect(typography.children['h1']!.fontSize).toBeCloseTo(28, 0);
      expect(typography.children['h1']!.lineHeight).toBeCloseTo(42, 0);
      expect(typography.children['description']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['description']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`aligns sidebar/primary column and search controls at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/services');
        const layoutRoot = page.locator('main > div > div');
        await expect(layoutRoot).toBeVisible();

        const isWide = viewport.width >= 1025;
        const sidebar = page.getByRole('complementary', { name: 'Search tools' });
        const toolsTrigger = page.getByRole('button', { name: 'Search tools' });

        if (isWide) {
          await expect(sidebar).toBeVisible();
          await expect(toolsTrigger).toBeHidden();
        } else {
          await expect(sidebar).toBeHidden();
          await expect(toolsTrigger).toBeVisible();
        }

        const layout = await measureLayout(layoutRoot, {
          childSelectors: { primary: ':scope > div', search: 'search' },
        });
        const primary = layout.children['primary']!;
        const search = layout.children['search']!;

        if (viewport.width >= 375) {
          expect(layout.scrollWidth).toBe(layout.clientWidth);
        }
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(primary.rect.right).toBeCloseTo(layout.rootRight, 0);
        if (!isWide) {
          expect(primary.rect.left).toBeCloseTo(layout.rootLeft, 0);
        }
        expect(search.rect.left).toBeCloseTo(primary.rect.left, 0);
        expect(search.rect.right).toBeCloseTo(primary.rect.right, 0);
      });
    }
  });

  test.describe('Services Page Search Tools Sidebar and Sheet Layout', () => {
    test('has expected sidebar padding, typography, and collapses to expand the card grid to 3 columns', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      const sidebar = page.getByRole('complementary', { name: 'Search tools' });
      await expect(sidebar).toBeVisible();

      const styles = await measureStyles(sidebar, {
        title: 'h2',
        filterTitle: 'h3',
      });
      expect(styles.width).toBeCloseTo(261, 0);
      expect(styles.padding.top).toBeCloseTo(16, 0);
      expect(styles.padding.right).toBeCloseTo(16, 0);
      expect(styles.children['filterTitle']!.minHeight).toBe(32);

      const typography = await measureTypography(sidebar, {
        title: 'h2',
        filterTitle: 'h3',
      });
      expect(typography.children['title']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['title']!.fontWeight).toBe('700');
      expect(typography.children['filterTitle']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['filterTitle']!.fontWeight).toBe('700');

      const beforeCollapse = await measureLayout(page.locator('main > div > div'), {
        listSelector: '[data-testid="service-placeholders"]',
      });
      expect(new Set(beforeCollapse.items.map((item) => Math.round(item.rect.left))).size).toBe(2);

      await page.getByRole('button', { name: 'Hide sidebar' }).click();
      const afterCollapse = await measureLayout(page.locator('main > div > div'), {
        listSelector: '[data-testid="service-placeholders"]',
      });
      expect(new Set(afterCollapse.items.map((item) => Math.round(item.rect.left))).size).toBe(3);
    });

    test('opens Search tools as a right-edge sheet at 900px and bottom sheet at 375px', async ({ page }) => {
      await page.setViewportSize({ width: 900, height: 1024 });
      await page.goto('/services');
      await page.getByRole('button', { name: 'Search tools' }).click();
      const dialog = page.getByRole('dialog', { name: 'Search tools' });
      await expect(dialog).toBeVisible();

      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const mediumStyles = await measureStyles(dialog);
      expect(mediumStyles.backgroundColor).toBe(expectedWhite);
      expect(mediumStyles.width).toBeCloseTo(320, 0);

      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);

      await page.setViewportSize({ width: 375, height: 800 });
      await page.getByRole('button', { name: 'Search tools' }).click();
      await expect(dialog).toBeVisible();
      const narrowBox = await dialog.boundingBox();
      expect(narrowBox!.width).toBeCloseTo(375, 0);
      expect(narrowBox!.y).toBeCloseTo(56, 0);
    });
  });

  test.describe('Services Page Results and Pagination Layout', () => {
    test('has expected results gap, placeholder background color, and pagination padding and typography', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      const results = page.locator('[data-testid="service-placeholders"]').locator('..');
      await expect(results).toBeVisible();

      const expectedGray = await resolveCssColor(page, '--surface-color-background-light-gray');
      const styles = await measureStyles(results, {
        placeholder: '[data-testid="service-placeholders"] > div',
        pagination: 'nav[aria-label="Pagination"]',
        count: 'nav[aria-label="Pagination"] p',
      });
      const placeholder = styles.children['placeholder']!;
      const pagination = styles.children['pagination']!;
      const count = styles.children['count']!;

      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(placeholder.height).toBeCloseTo(203, 0);
      expect(placeholder.backgroundColor).toBe(expectedGray);
      expect(pagination.padding.top).toBeCloseTo(24, 0);
      expect(pagination.padding.bottom).toBeCloseTo(16, 0);
      expect(count.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });

      const typography = await measureTypography(results, {
        count: 'nav[aria-label="Pagination"] p',
      });
      expect(typography.children['count']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['count']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`adapts placeholder card grid and pagination bounds at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/services');
        const results = page.locator('[data-testid="service-placeholders"]').locator('..');
        await expect(results).toBeVisible();

        const layout = await measureLayout(results, {
          childSelectors: { pagination: 'nav[aria-label="Pagination"]' },
          listSelector: '[data-testid="service-placeholders"]',
        });
        const grid = layout.listRect!;
        const pagination = layout.children['pagination']!;

        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(12);
        const expectedCols = viewport.width <= 768 ? 1 : 2;
        const expectedRows = viewport.width <= 768 ? 12 : 6;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(expectedCols);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(expectedRows);
        expect(pagination.rect.top).toBeGreaterThanOrEqual(grid.bottom);
        expect(pagination.rect.left).toBeCloseTo(layout.section.left, 0);
        expect(pagination.rect.right).toBeCloseTo(layout.section.right, 0);
      });
    }
  });

  test.describe('Services Page Still Looking Panel Layout', () => {
    test('has expected margin, padding, background colors, and BC Sans typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      const panel = page.getByRole('region', { name: 'Still can’t find what you’re looking for?' });
      await expect(panel).toBeVisible();

      const expectedLightBlue = await resolveCssColor(page, '--surface-color-background-light-blue');
      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(panel, {
        h2: 'h2',
        body: 'h2 + div',
      });
      const h2 = styles.children['h2']!;
      const body = styles.children['body']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(h2.minHeight).toBe(48);
      expect(h2.padding.top).toBeCloseTo(8, 0);
      expect(h2.padding.left).toBeCloseTo(24, 0);
      expect(h2.backgroundColor).toBe(expectedLightBlue);
      expect(body.padding).toEqual({ top: 24, right: 24, bottom: 24, left: 24 });
      expect(body.rowGap).toBeCloseTo(16, 0);
      expect(body.backgroundColor).toBe(expectedWhite);

      const typography = await measureTypography(panel, {
        h2: 'h2',
        desc: 'h2 + div > p',
      });
      expect(typography.children['h2']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h2']!.fontWeight).toBe('700');
      expect(typography.children['desc']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['desc']!.fontWeight).toBe('400');

      const link = panel.getByRole('link', { name: 'Find ways to contact us (opens in a new tab)' });
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await link.hover();
      await expect(link).toHaveCSS('text-decoration-line', 'none');
    });

    for (const viewport of VIEWPORTS) {
      test(`aligns panel edges with primary column at ${viewport.width}x${viewport.height}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/services');
        const panel = page.getByRole('region', { name: 'Still can’t find what you’re looking for?' });
        await expect(panel).toBeVisible();

        const layout = await measureLayout(panel, {
          childSelectors: { h2: 'h2', desc: 'h2 + div > p' },
        });
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        if (viewport.width <= 1024) {
          expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        }
        expect(layout.children['h2']!.rect.bottom).toBeLessThanOrEqual(layout.children['desc']!.rect.top);
        expect(layout.children['desc']!.rect.left - layout.section.left).toBeCloseTo(25, 0);
      });
    }
  });
});
