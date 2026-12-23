import { expect } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockServices } from '../../mock-services';
import {
  VIEWPORTS,
  resolveCssColor,
  measureStyles,
  measureTypography,
  measureLayout,
  measureHome,
} from '../../setup/utils-layout';

test.beforeEach(({ page }) => mockServices(page));

test.describe('Home Page Layout Testing Suite', () => {
  test.describe('Home Page Layout', () => {
    for (const viewport of VIEWPORTS) {
      test(`Should run the hero edge to edge, flush under the header, at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        await expect(page.getByRole('search')).toBeVisible();

        const m = await measureHome(page);
        expect(m.scrollWidth).toBe(m.clientWidth);
        expect(m.hero.left).toBeCloseTo(0, 0);
        expect(m.hero.right).toBeCloseTo(m.clientWidth, 0);
        expect(m.hero.top).toBeCloseTo(m.header.bottom, 0);
        expect(m.hero.height).toBeCloseTo(200, 0);
        // Half over the blue, half below it; the text above stays clear of it.
        expect((m.search.top + m.search.bottom) / 2).toBeCloseTo(m.hero.bottom, 0);
        expect(m.lede.bottom).toBeLessThanOrEqual(m.search.top);
        expect(m.section.top).toBeGreaterThanOrEqual(m.search.bottom);
        // The field and button span the content column.
        expect(m.search.left).toBeCloseTo(m.container.left + m.containerPadding, 0);
        expect(m.search.right).toBeCloseTo(m.container.right - m.containerPadding, 0);
      });
    }

    test('Should lay the service cards out 3 x 2 on desktop, 2 x 3 at medium width and in one column on a phone', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/');
      await expect(page.getByRole('region', { name: 'Find a service' }).getByRole('article')).toHaveCount(6);
      let m = await measureHome(page);
      expect(m.cards).toHaveLength(6);
      expect(new Set(m.cards.map((c) => Math.round(c.top))).size).toBe(2);
      expect(new Set(m.cards.map((c) => Math.round(c.left))).size).toBe(3);

      await page.setViewportSize({ width: 900, height: 900 });
      m = await measureHome(page);
      expect(new Set(m.cards.map((c) => Math.round(c.top))).size).toBe(3);
      expect(new Set(m.cards.map((c) => Math.round(c.left))).size).toBe(2);

      await page.setViewportSize({ width: 375, height: 900 });
      m = await measureHome(page);
      expect(new Set(m.cards.map((c) => Math.round(c.left))).size).toBe(1);
    });

    test('Should show View all services without an underline', async ({ page }) => {
      await page.goto('/');
      const link = page
        .getByRole('region', { name: 'Find a service' })
        .getByRole('link', { name: 'View all services' });
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await link.hover();
      await expect(link).toHaveCSS('text-decoration-line', 'none');
    });

    test('Should search from the hero and lands on /services with the query', async ({ page }) => {
      await page.goto('/');
      const search = page.getByRole('search');
      await search.getByRole('textbox', { name: 'Search for services' }).fill('dog licence');
      await search.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page).toHaveURL(/\/services\?q=dog(\+|%20)licence$/);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Services');
    });
  });

  test.describe('Home Page Title Container Layout', () => {
    test('Should have expected margin, padding, and background color', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerTitle = page.locator('.container-title');
      await expect(containerTitle).toBeVisible();

      const expectedBg = await resolveCssColor(page, '--surface-color-background-light-blue');
      const styles = await measureStyles(containerTitle, { inner: ':scope > div' });
      const inner = styles.children['inner']!;

      expect(styles.margin.top).toBe(0);
      // Half of --home-search-height (48px)
      expect(styles.margin.bottom).toBeCloseTo(24, 0);
      // Negative inline margins pull the band full-bleed outside the centered 1100px container.
      expect(styles.margin.left).toBeLessThan(0);
      expect(styles.margin.right).toBeCloseTo(styles.margin.left, 0);
      expect(styles.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles.backgroundColor).toBe(expectedBg);
      expect(inner.maxWidth).toBe('1100px');
      expect(inner.padding.left).toBeGreaterThan(0);
      expect(inner.padding.right).toBe(inner.padding.left);
    });

    test('Should apply BC Sans font properties and primary text color to heading and lede', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerTitle = page.locator('.container-title');
      await expect(containerTitle).toBeVisible();

      const typography = await measureTypography(containerTitle, { h1: 'h1', lede: 'p' });
      const h1 = typography.children['h1']!;
      const lede = typography.children['lede']!;

      expect(h1.fontFamily).toMatch(/BC Sans/i);
      expect(h1.fontWeight).toBe('700');
      expect(h1.fontSize).toBeGreaterThan(lede.fontSize);
      expect(h1.textAlign).toBe('center');
      expect(h1.color).not.toBe(typography.backgroundColor);

      expect(lede.fontFamily).toMatch(/BC Sans/i);
      expect(lede.fontWeight).toBe('400');
      expect(lede.lineHeight).toBeCloseTo(30, 0);
      expect(lede.textAlign).toBe('center');
      expect(lede.color).toBe(h1.color);
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align edges, centered column, and child elements cleanly at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const containerTitle = page.locator('.container-title');
        await expect(containerTitle).toBeVisible();

        const layout = await measureLayout(containerTitle, {
          childSelectors: { inner: ':scope > div', h1: 'h1', lede: 'p', search: 'search' },
        });
        const inner = layout.children['inner']!;
        const h1 = layout.children['h1']!;
        const lede = layout.children['lede']!;
        const search = layout.children['search']!;

        // Responsive: no horizontal overflow and full-bleed edge alignment
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(0, 0);
        expect(layout.section.right).toBeCloseTo(layout.clientWidth, 0);
        expect(layout.section.top).toBeCloseTo(layout.headerBottom, 0);
        expect(layout.section.height).toBeCloseTo(200, 0);

        // Inner column aligns with the page's main content container (centered 1100px on wide screens)
        expect(inner.rect.left).toBeCloseTo(layout.rootContainer.left, 0);
        expect(inner.rect.right).toBeCloseTo(layout.rootContainer.right, 0);
        if (viewport.width >= 1280) {
          const contentWidth = inner.rect.width - inner.paddingLeft - inner.paddingRight;
          expect(contentWidth).toBeCloseTo(1100, 0);
        }

        // Children stay within padded column bounds and stack without overlapping
        const contentLeft = inner.rect.left + inner.paddingLeft;
        const contentRight = inner.rect.right - inner.paddingRight;
        expect(h1.rect.left).toBeGreaterThanOrEqual(contentLeft - 1);
        expect(h1.rect.right).toBeLessThanOrEqual(contentRight + 1);
        expect(lede.rect.left).toBeGreaterThanOrEqual(contentLeft - 1);
        expect(lede.rect.right).toBeLessThanOrEqual(contentRight + 1);
        expect(search.rect.left).toBeCloseTo(contentLeft, 0);
        expect(search.rect.right).toBeCloseTo(contentRight, 0);
        expect(h1.rect.bottom).toBeLessThanOrEqual(lede.rect.top);
        expect(lede.rect.bottom).toBeLessThanOrEqual(search.rect.top);
      });
    }
  });

  test.describe('Home Page Services Container Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerServices = page.getByRole('region', { name: 'Find a service' });
      await expect(containerServices.getByRole('article')).toHaveCount(6);

      const expectedBarBg = await resolveCssColor(page, '--theme-primary-gold');
      const expectedCardBg = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(containerServices, {
        bar: 'span[aria-hidden="true"]',
        card: 'article',
      });
      const bar = styles.children['bar']!;
      const card = styles.children['card']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.rowGap).toBeGreaterThan(0);
      expect(styles.backgroundColor).toBe('rgba(0, 0, 0, 0)');
      expect(bar.width).toBe(36);
      expect(bar.height).toBe(4);
      expect(bar.margin.bottom).toBeGreaterThan(0);
      expect(bar.backgroundColor).toBe(expectedBarBg);
      expect(card.backgroundColor).toBe(expectedCardBg);
      expect(card.padding).toEqual({ top: 16, right: 16, bottom: 16, left: 16 });
    });

    test('Should apply BC Sans font properties and hierarchy to section title and description', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerServices = page.getByRole('region', { name: 'Find a service' });
      await expect(containerServices.getByRole('article')).toHaveCount(6);

      const typography = await measureTypography(containerServices, { h2: 'h2', description: 'p' });
      const h2 = typography.children['h2']!;
      const description = typography.children['description']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(h2.fontSize).toBeGreaterThan(description.fontSize);

      expect(description.fontFamily).toMatch(/BC Sans/i);
      expect(description.fontWeight).toBe('400');
      expect(description.fontSize).toBeCloseTo(18, 0);
      expect(description.lineHeight).toBeCloseTo(30, 0);
      expect(description.color).not.toBe('rgba(0, 0, 0, 0)');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align edges, responsive card grid, and centered CTA at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const containerServices = page.getByRole('region', { name: 'Find a service' });
        await expect(containerServices.getByRole('article')).toHaveCount(6);

        const layout = await measureLayout(containerServices, {
          childSelectors: { h2: 'h2', description: 'p', cta: 'div:has(> article) + div a' },
          listSelector: 'div:has(> article)',
        });
        const h2 = layout.children['h2']!;
        const description = layout.children['description']!;
        const cta = layout.children['cta']!;
        const grid = layout.listRect!;

        // No horizontal overflow and edges align with the main content column
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(h2.rect.bottom).toBeLessThanOrEqual(description.rect.top);
        expect(description.rect.bottom).toBeLessThanOrEqual(grid.top);

        // Grid spans the section width and adapts columns by viewport
        expect(layout.listDisplay).toBe('grid');
        expect(grid.left).toBeCloseTo(layout.section.left, 0);
        expect(grid.right).toBeCloseTo(layout.section.right, 0);
        expect(layout.items).toHaveLength(6);
        for (const card of layout.items) {
          expect(card.rect.height).toBeGreaterThan(0);
        }

        const expectedColumns = viewport.width <= 768 ? 1 : viewport.width <= 1024 ? 2 : 3;
        const expectedRows = viewport.width <= 768 ? 6 : viewport.width <= 1024 ? 3 : 2;
        expect(new Set(layout.items.map((c) => Math.round(c.rect.left))).size).toBe(expectedColumns);
        expect(new Set(layout.items.map((c) => Math.round(c.rect.top))).size).toBe(expectedRows);

        // "View all services" button sits below the grid and is horizontally centered
        expect(cta.rect.top).toBeGreaterThanOrEqual(grid.bottom);
        const sectionCenter = (layout.section.left + layout.section.right) / 2;
        const ctaCenter = (cta.rect.left + cta.rect.right) / 2;
        expect(Math.abs(ctaCenter - sectionCenter)).toBeLessThanOrEqual(1);
      });
    }
  });

  test.describe('Home Page Account ContainerLayout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerAccount = page.locator('.container-account');
      await expect(containerAccount).toBeVisible();

      const expectedBandBg = await resolveCssColor(page, '--surface-color-background-light-gray');
      const expectedBarBg = await resolveCssColor(page, '--theme-primary-gold');
      const styles = await measureStyles(containerAccount, {
        bar: 'span[aria-hidden="true"]',
        list: 'ul',
        firstCard: 'ul > li',
      });
      const bar = styles.children['bar']!;
      const list = styles.children['list']!;
      const firstCard = styles.children['firstCard']!;

      expect(styles.margin.top).toBe(0);
      expect(styles.margin.bottom).toBe(0);
      // Negative inline margins + matching inline padding keep the band full-bleed while aligning content.
      expect(styles.margin.left).toBeLessThan(0);
      expect(styles.margin.right).toBeCloseTo(styles.margin.left, 0);
      expect(styles.padding.left).toBeCloseTo(-styles.margin.left, 0);
      expect(styles.padding.right).toBeCloseTo(-styles.margin.right, 0);
      expect(styles.padding.top).toBeCloseTo(48, 0);
      expect(styles.padding.bottom).toBeCloseTo(48, 0);
      expect(styles.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(styles.backgroundColor).toBe(expectedBandBg);
      expect(bar.backgroundColor).toBe(expectedBarBg);
      expect(list.margin.top).toBe(0);
      expect(list.padding.left).toBe(0);
      expect(firstCard.padding.top).toBe(0);
    });

    test('Should apply BC Sans font properties and hierarchy to section and card typography', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const containerAccount = page.locator('.container-account');
      await expect(containerAccount).toBeVisible();

      const typography = await measureTypography(containerAccount, {
        h2: 'h2',
        sectionDesc: ':scope > div > p',
        cardTitle: 'ul h3',
        cardDesc: 'ul p',
      });
      const h2 = typography.children['h2']!;
      const sectionDesc = typography.children['sectionDesc']!;
      const cardTitle = typography.children['cardTitle']!;
      const cardDesc = typography.children['cardDesc']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(h2.fontSize).toBeGreaterThan(sectionDesc.fontSize);
      expect(h2.color).not.toBe(typography.backgroundColor);

      expect(sectionDesc.fontFamily).toMatch(/BC Sans/i);
      expect(sectionDesc.fontWeight).toBe('400');
      expect(sectionDesc.fontSize).toBeCloseTo(18, 0);
      expect(sectionDesc.lineHeight).toBeCloseTo(30, 0);

      expect(cardTitle.fontFamily).toMatch(/BC Sans/i);
      expect(cardTitle.fontWeight).toBe('700');
      expect(cardTitle.fontSize).toBeGreaterThan(cardDesc.fontSize);
      expect(cardTitle.color).not.toBe(typography.backgroundColor);

      expect(cardDesc.fontFamily).toMatch(/BC Sans/i);
      expect(cardDesc.fontWeight).toBe('400');
      expect(cardDesc.color).not.toBe(typography.backgroundColor);
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align full-bleed band, responsive 3-card grid, and card title links at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const containerAccount = page.locator('.container-account');
        await expect(containerAccount.getByRole('link', { name: 'Discover Services' })).toBeVisible();
        await expect(containerAccount.getByRole('link', { name: 'Log in with BC Services Card Account' })).toHaveCount(
          0,
        );
        await expect(containerAccount.getByRole('link', { name: /Set up a BC Services Card Account/ })).toHaveCount(0);

        const layout = await measureLayout(containerAccount, { listSelector: 'ul', linksSelector: 'ul h3 a' });
        const list = layout.listRect!;

        // Full-bleed band with no horizontal overflow
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(0, 0);
        expect(layout.section.right).toBeCloseTo(layout.clientWidth, 0);

        // Inner card grid aligns with the main content column
        expect(layout.listDisplay).toBe('grid');
        expect(list.left).toBeCloseTo(layout.rootLeft, 0);
        expect(list.right).toBeCloseTo(layout.rootRight, 0);
        expect(layout.items).toHaveLength(3);

        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((c) => Math.round(c.rect.left))).size).toBe(isNarrow ? 1 : 3);
        expect(new Set(layout.items.map((c) => Math.round(c.rect.top))).size).toBe(isNarrow ? 3 : 1);
        for (const card of layout.items) {
          expect(card.paddingTop).toBe(isNarrow ? 8 : 0);
        }

        // Signed-in card titles link inside the grid bounds (no signed-out actions)
        expect(layout.links).toHaveLength(3);
        for (const link of layout.links) {
          expect(link.top).toBeGreaterThanOrEqual(list.top - 1);
          expect(link.bottom).toBeLessThanOrEqual(list.bottom + 1);
          expect(link.left).toBeGreaterThanOrEqual(list.left - 1);
          expect(link.right).toBeLessThanOrEqual(list.right + 1);
        }
      });
    }
  });

  test.describe('Home Page Find More Services Container Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const container = page.locator('.container-find-more-services');
      await expect(container).toBeVisible();

      const expectedLightBlue = await resolveCssColor(page, '--surface-color-background-light-blue');
      const expectedWhite = await resolveCssColor(page, '--surface-color-background-white');
      const styles = await measureStyles(container, {
        h2: 'h2',
        body: 'h2 + div',
        list: 'ul',
        badge: 'ul span[aria-hidden="true"]',
      });
      const h2 = styles.children['h2']!;
      const body = styles.children['body']!;
      const list = styles.children['list']!;
      const badge = styles.children['badge']!;

      expect(styles.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      expect(styles.padding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });

      expect(h2.minHeight).toBe(48);
      expect(h2.padding.top).toBeCloseTo(8, 0);
      expect(h2.padding.left).toBeCloseTo(24, 0);
      expect(h2.backgroundColor).toBe(expectedLightBlue);

      expect(body.padding.top).toBeCloseTo(24, 0);
      expect(body.padding.left).toBeCloseTo(24, 0);
      expect(body.rowGap).toBeCloseTo(24, 0);
      expect(body.backgroundColor).toBe(expectedWhite);

      expect(list.margin.top).toBe(0);
      expect(list.padding.left).toBe(0);
      expect(badge.width).toBe(40);
      expect(badge.height).toBe(40);
      expect(badge.backgroundColor).toBe(expectedLightBlue);
    });

    test('Should apply BC Sans font properties to panel heading, description, service titles, and links', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
      const container = page.locator('.container-find-more-services');
      await expect(container).toBeVisible();

      const typography = await measureTypography(container, {
        h2: 'h2',
        body: 'h2 + div',
        bodyDesc: 'h2 + div > p',
        serviceTitle: 'ul h3',
        serviceDesc: 'ul p',
        serviceLink: 'ul a',
      });
      const h2 = typography.children['h2']!;
      const body = typography.children['body']!;
      const bodyDesc = typography.children['bodyDesc']!;
      const serviceTitle = typography.children['serviceTitle']!;
      const serviceDesc = typography.children['serviceDesc']!;
      const serviceLink = typography.children['serviceLink']!;

      expect(h2.fontFamily).toMatch(/BC Sans/i);
      expect(h2.fontWeight).toBe('700');
      expect(h2.color).not.toBe(h2.backgroundColor);

      expect(bodyDesc.fontFamily).toMatch(/BC Sans/i);
      expect(bodyDesc.fontWeight).toBe('400');
      expect(bodyDesc.color).not.toBe(body.backgroundColor);

      expect(serviceTitle.fontFamily).toMatch(/BC Sans/i);
      expect(serviceTitle.fontWeight).toBe('700');
      expect(serviceTitle.fontSize).toBe(serviceDesc.fontSize);
      expect(serviceTitle.color).not.toBe(body.backgroundColor);

      expect(serviceDesc.fontFamily).toMatch(/BC Sans/i);
      expect(serviceDesc.fontWeight).toBe('400');
      expect(serviceLink.fontFamily).toMatch(/BC Sans/i);
      expect(serviceLink.fontWeight).toBe('400');
    });

    for (const viewport of VIEWPORTS) {
      test(`Should align panel edges, 24px inset, and responsive 3-column grid at ${viewport.width}x${viewport.height}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto('/');
        const container = page.locator('.container-find-more-services');
        await expect(container).toBeVisible();

        const layout = await measureLayout(container, {
          childSelectors: { h2: 'h2', bodyDesc: 'h2 + div > p' },
          listSelector: 'h2 + div > ul',
        });
        const h2 = layout.children['h2']!;
        const bodyDesc = layout.children['bodyDesc']!;
        const list = layout.listRect!;

        // No horizontal overflow and panel edges align with the main content column
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(h2.rect.bottom).toBeLessThanOrEqual(bodyDesc.rect.top);
        expect(bodyDesc.rect.bottom).toBeLessThanOrEqual(list.top);

        // Body description and grid share the 24px inset inside the panel border
        expect(bodyDesc.rect.left - layout.section.left).toBeCloseTo(25, 0);
        expect(list.left).toBeCloseTo(bodyDesc.rect.left, 0);
        expect(list.right).toBeCloseTo(bodyDesc.rect.right, 0);

        // 3-column grid on >768px, 1-column stack on <=768px
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(3);
        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 3);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 3 : 1);
        for (const item of layout.items) {
          expect(item.rect.left).toBeGreaterThanOrEqual(list.left - 1);
          expect(item.rect.right).toBeLessThanOrEqual(list.right + 1);
        }
      });
    }
  });

  test.describe('Home Page Contact Information Container Layout', () => {
    test('Should have expected margin, padding, and background colors', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/');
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

      expect(body.padding.top).toBeCloseTo(16, 0);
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
      await page.goto('/');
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
        await page.goto('/');
        const container = page.locator('.container-contact-information');
        await expect(container).toBeVisible();

        const layout = await measureLayout(container, {
          childSelectors: { h2: 'h2', bodyDesc: 'h2 + div > p' },
          listSelector: 'h2 + div > ul',
        });
        const h2 = layout.children['h2']!;
        const bodyDesc = layout.children['bodyDesc']!;
        const list = layout.listRect!;

        // No horizontal overflow and panel edges align with the main content column
        expect(layout.scrollWidth).toBe(layout.clientWidth);
        expect(layout.section.left).toBeCloseTo(layout.rootLeft, 0);
        expect(layout.section.right).toBeCloseTo(layout.rootRight, 0);
        expect(h2.rect.bottom).toBeLessThanOrEqual(bodyDesc.rect.top);
        expect(bodyDesc.rect.bottom).toBeLessThanOrEqual(list.top);

        // Body description and grid share the 16px inset inside the 1px panel border
        expect(bodyDesc.rect.left - layout.section.left).toBeCloseTo(17, 0);
        expect(list.left).toBeCloseTo(bodyDesc.rect.left, 0);
        expect(list.right).toBeCloseTo(bodyDesc.rect.right, 0);

        // 3-column grid on >768px, 1-column stack on <=768px
        expect(layout.listDisplay).toBe('grid');
        expect(layout.items).toHaveLength(3);
        const isNarrow = viewport.width <= 768;
        expect(new Set(layout.items.map((item) => Math.round(item.rect.left))).size).toBe(isNarrow ? 1 : 3);
        expect(new Set(layout.items.map((item) => Math.round(item.rect.top))).size).toBe(isNarrow ? 3 : 1);
        for (const item of layout.items) {
          expect(item.rect.left).toBeGreaterThanOrEqual(list.left - 1);
          expect(item.rect.right).toBeLessThanOrEqual(list.right + 1);
        }
      });
    }
  });
});
