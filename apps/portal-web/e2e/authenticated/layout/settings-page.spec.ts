import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { measureLayout, measureStyles, measureTypography, resolveCssColor, VIEWPORTS } from '../../setup/utils-layout';

test.describe('Settings Page Layout Testing Suite', () => {
  test.describe('Settings Page Layout', () => {
    test('Should have expected layout padding, header spacing, and Settings heading typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/settings');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

      const pageRoot = main.locator('> div > div');
      const styles = await measureStyles(pageRoot, {
        header: ':scope > div:first-child',
        h1: 'h1',
      });
      const header = styles.children['header']!;
      const h1 = styles.children['h1']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding.top).toBeCloseTo(24, 0);
      expect(styles.padding.bottom).toBeCloseTo(24, 0);
      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(header.rowGap).toBeCloseTo(8, 0);
      expect(h1.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });

      const typography = await measureTypography(pageRoot, { h1: 'h1' });
      expect(typography.children['h1']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h1']!.fontWeight).toBe('700');
      expect(typography.children['h1']!.fontSize).toBeCloseTo(28, 0);
      expect(typography.children['h1']!.lineHeight).toBeCloseTo(42, 0);
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align page column, header, and sections without overflow at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/settings');
        const pageRoot = page.locator('main > div > div');
        await expect(pageRoot.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

        const layout = await measureLayout(pageRoot, {
          childSelectors: { header: ':scope > div:first-child', h1: 'h1' },
        });
        const header = layout.children['header']!;
        const h1 = layout.children['h1']!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(header.rect.left).toBeCloseTo(layout.rootLeft, 0);
        expect(header.rect.right).toBeCloseTo(layout.rootRight, 0);
        expect(h1.rect.left).toBeCloseTo(layout.rootLeft, 0);
      });
    }
  });

  test.describe('Settings Page Profile Section Layout', () => {
    test('Should have expected section spacing, photograph placeholder, and typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/settings');
      const section = page.getByRole('region', { name: 'Profile' });
      await expect(section.getByText('Full Name')).toBeVisible();

      const expectedBarBg = await resolveCssColor(page, '--theme-primary-gold');
      const expectedGray = await resolveCssColor(page, '--surface-color-background-light-gray');
      const styles = await measureStyles(section, {
        bar: 'span[aria-hidden="true"]',
        photograph: 'dl > div:first-child dd > span',
        label: 'dl > div:nth-child(2) dt',
        value: 'dl > div:nth-child(2) dd',
      });
      const bar = styles.children['bar']!;
      const photograph = styles.children['photograph']!;
      const label = styles.children['label']!;
      const value = styles.children['value']!;

      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(bar.width).toBe(36);
      expect(bar.height).toBe(4);
      expect(bar.backgroundColor).toBe(expectedBarBg);
      expect(photograph.width).toBe(200);
      expect(photograph.height).toBe(200);
      expect(photograph.backgroundColor).toBe(expectedGray);
      expect(label.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(value.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });

      const typography = await measureTypography(section, {
        h2: 'h2',
        description: 'p',
        label: 'dl > div:nth-child(2) dt',
        value: 'dl > div:nth-child(2) dd',
      });
      expect(typography.children['h2']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h2']!.fontWeight).toBe('700');
      expect(typography.children['description']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['description']!.fontWeight).toBe('400');
      expect(typography.children['description']!.fontSize).toBeCloseTo(18, 0);
      expect(typography.children['label']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['label']!.fontWeight).toBe('700');
      expect(typography.children['value']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['value']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align profile details rows and adapt columns at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/settings');
        const section = page.getByRole('region', { name: 'Profile' });
        await expect(section.getByText('Full Name')).toBeVisible();

        const layout = await measureLayout(section, {
          childSelectors: {
            label: 'dl > div:nth-child(2) dt',
            value: 'dl > div:nth-child(2) dd',
            changeLink: 'a',
          },
          listSelector: 'dl',
        });
        const dl = layout.listRect!;
        const label = layout.children['label']!;
        const value = layout.children['value']!;
        const changeLink = layout.children['changeLink']!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(dl.left).toBeCloseTo(layout.rootLeft, 0);
        expect(dl.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.items).toHaveLength(4);

        const isNarrow = viewport.width <= 768;
        if (isNarrow) {
          expect(value.rect.top).toBeGreaterThanOrEqual(label.rect.bottom);
          expect(value.rect.left).toBeCloseTo(label.rect.left, 0);
        } else {
          expect(value.rect.top).toBeCloseTo(label.rect.top, 0);
          expect(value.rect.left).toBeGreaterThan(label.rect.right - 1);
        }
        expect(changeLink.rect.right).toBeLessThanOrEqual(dl.right + 1);
      });
    }
  });

  test.describe('Settings Page Communication Section Layout', () => {
    test('Should have expected section spacing, cell padding, and BC Sans typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/settings');
      const section = page.getByRole('region', { name: 'Communication' });
      await expect(section.getByText('Email')).toBeVisible();

      const styles = await measureStyles(section, {
        label: 'dl > div:first-child dt',
        value: 'dl > div:first-child dd',
      });
      const label = styles.children['label']!;
      const value = styles.children['value']!;

      expect(styles.rowGap).toBeCloseTo(24, 0);
      expect(label.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
      expect(value.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });

      const typography = await measureTypography(section, {
        h2: 'h2',
        description: 'p',
        label: 'dl > div:first-child dt',
        value: 'dl > div:first-child dd',
      });
      expect(typography.children['h2']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['h2']!.fontWeight).toBe('700');
      expect(typography.children['description']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['description']!.fontWeight).toBe('400');
      expect(typography.children['label']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['label']!.fontWeight).toBe('700');
      expect(typography.children['value']!.fontFamily).toMatch(/BC Sans/i);
      expect(typography.children['value']!.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align communication details rows and adapt columns at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/settings');
        const section = page.getByRole('region', { name: 'Communication' });
        await expect(section.getByText('Email')).toBeVisible();

        const layout = await measureLayout(section, {
          childSelectors: {
            label: 'dl > div:first-child dt',
            value: 'dl > div:first-child dd',
          },
          listSelector: 'dl',
        });
        const dl = layout.listRect!;
        const label = layout.children['label']!;
        const value = layout.children['value']!;

        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(dl.left).toBeCloseTo(layout.rootLeft, 0);
        expect(dl.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.items).toHaveLength(2);

        const isNarrow = viewport.width <= 768;
        if (isNarrow) {
          expect(value.rect.top).toBeGreaterThanOrEqual(label.rect.bottom);
          expect(value.rect.left).toBeCloseTo(label.rect.left, 0);
        } else {
          expect(value.rect.top).toBeCloseTo(label.rect.top, 0);
          expect(value.rect.left).toBeGreaterThan(label.rect.right - 1);
        }
      });
    }
  });
});
