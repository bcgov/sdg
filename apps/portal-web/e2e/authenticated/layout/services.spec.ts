import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockServices } from '../../mock-services';
import { measureLayout, measureStyles, measureTypography, resolveCssColor, VIEWPORTS } from '../../setup/utils-layout';

test.beforeEach(({ page }) => mockServices(page));

test.describe('Services Page Layout Testing Suite', () => {
  test.describe('Services Page Layout', () => {
    test('Should have expected layout padding, header spacing, and Services heading typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible();
      await expect(main.getByRole('tab', { name: 'All Services' })).toBeVisible();

      const primary = main.locator('> div > div');
      const styles = await measureStyles(primary, {
        header: 'header',
        h1: 'h1',
        description: 'header > p',
      });
      const header = styles.children['header']!;
      const h1 = styles.children['h1']!;
      const description = styles.children['description']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding.top).toBeCloseTo(24, 0);
      expect(styles.padding.bottom).toBeCloseTo(24, 0);
      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(header.rowGap).toBeCloseTo(16, 0);
      expect(header.padding.bottom).toBe(0);
      expect(h1.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(description.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(description.padding.top).toBeCloseTo(4, 0);

      const typography = await measureTypography(primary, {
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
      test(`Should align primary column and search controls at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/services');
        const primary = page.locator('main > div > div');
        await expect(primary).toBeVisible();

        const layout = await measureLayout(primary, {
          childSelectors: { search: 'search' },
        });
        const search = layout.children['search']!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(search.rect.left).toBeCloseTo(layout.section.left, 0);
        expect(search.rect.right).toBeCloseTo(layout.section.right, 0);
      });
    }
  });

  test.describe('Services Page Results and Pagination Layout', () => {
    test('Should have expected results gap, service card background color, and pagination padding and typography', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/services');
      await expect(page.getByRole('tab', { name: 'All Services' })).toBeVisible();
      const results = page.locator('[data-testid="service-cards"]').locator('..');
      await expect(results).toBeVisible();

      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(results, {
        card: '[data-testid="service-cards"] > article',
        pagination: 'nav[aria-label="Pagination"]',
        count: 'nav[aria-label="Pagination"] p',
      });
      const card = styles.children['card']!;
      const pagination = styles.children['pagination']!;
      const count = styles.children['count']!;

      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(card.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(card.backgroundColor).toBe(expectedWhite);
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
      test(`Should adapt service card grid and pagination bounds at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/services');
        await expect(page.getByRole('tab', { name: 'All Services' })).toBeVisible();
        const results = page.locator('[data-testid="service-cards"]').locator('..');
        await expect(results).toBeVisible();

        const layout = await measureLayout(results, {
          childSelectors: { pagination: 'nav[aria-label="Pagination"]' },
          listSelector: '[data-testid="service-cards"]',
        });
        const grid = layout.listRect!;
        const pagination = layout.children['pagination']!;

        expect(layout.listDisplay).toBe('grid');
        expect(layout.items.length).toBeGreaterThan(0);
        expect(layout.items.length).toBeLessThanOrEqual(12);
        const expectedCols = viewport.width <= 768 ? 1 : viewport.width <= 1024 ? 2 : 3;
        const expectedRows = Math.ceil(layout.items.length / expectedCols);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(expectedCols);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(expectedRows);
        expect(pagination.rect.top).toBeGreaterThanOrEqual(grid.bottom);
        expect(pagination.rect.left).toBeCloseTo(layout.section.left, 0);
        expect(pagination.rect.right).toBeCloseTo(layout.section.right, 0);
      });
    }
  });

  test.describe('Services Page Still Looking Panel Layout', () => {
    test('Should have expected margin, padding, background colors, and BC Sans typography', async ({ page }) => {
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
      test(`Should align panel edges with primary column at ${viewport.width}x${viewport.height}`, async ({ page }) => {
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
