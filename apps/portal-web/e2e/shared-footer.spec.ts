import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { LOADER_PATH, serveExternalSite } from './external-site';

const WIDTHS = [375, 768, 1280, 1600];

/** The left and right edges of the content box (inside the side padding) of the element's first content container. */
function contentBox(tag: string): { left: number; right: number } {
  const box = document.querySelector(tag)!.shadowRoot!.querySelector('[data-part="container"]')!;
  const { left, right } = box.getBoundingClientRect();
  const style = getComputedStyle(box);
  return { left: left + Number.parseFloat(style.paddingLeft), right: right - Number.parseFloat(style.paddingRight) };
}

async function contentEdges(page: Page) {
  await expect(page.locator('sdg-footer footer')).toBeVisible();
  const [header, footer, hostWidth] = await Promise.all([
    page.evaluate(contentBox, 'sdg-header'),
    page.evaluate(contentBox, 'sdg-footer'),
    page.evaluate(() => document.querySelector('sdg-footer')!.clientWidth),
  ]);
  return { header, footer, hostWidth };
}

test.describe('shared footer', () => {
  for (const width of WIDTHS) {
    test(`lines its contents up with the header at ${width}px on portal-web (AE4)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const m = await contentEdges(page);
      expect(m.footer.left).toBeCloseTo(m.header.left, 0);
      expect(m.footer.right).toBeCloseTo(m.header.right, 0);
      // Past the 1100px column both are capped and centered; below it they fill the width less the side padding.
      expect(m.footer.right - m.footer.left).toBeCloseTo(Math.min(1100, m.hostWidth - 32), 0);
    });

    test(`lines its contents up with a fluid header at ${width}px on another site (AE4, AE1)`, async ({
      page,
      baseURL,
    }) => {
      const cspErrors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' && /Content Security Policy|Refused/i.test(message.text())) {
          cspErrors.push(message.text());
        }
      });
      const external = await serveExternalSite({ page, baseURL, footer: true, fluid: true });
      await page.setViewportSize({ width, height: 800 });
      await page.goto(external);
      const m = await contentEdges(page);
      expect(m.footer.left).toBeCloseTo(m.header.left, 0);
      expect(m.footer.right).toBeCloseTo(m.header.right, 0);
      // Fluid: only the 16px side padding separates the contents from the element's edges.
      expect(m.footer.right - m.footer.left).toBeCloseTo(m.hostWidth - 32, 0);
      await expect(page.locator('sdg-footer').getByRole('link', { name: 'Terms' })).toBeVisible();
      expect(cspErrors).toEqual([]);
    });
  }

  test("places More Info and the copyright as BCDS's footer does", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('sdg-footer footer')).toBeVisible();
    const m = await page.evaluate(() => {
      const root = document.querySelector('sdg-footer')!.shadowRoot!;
      const rect = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
      return { links: rect('.links'), copyright: rect('.copyright'), main: rect('.main') };
    });
    // BCDS: a 320px link box at the contents' right edge, and the copyright on a 27px line with 32px below it.
    expect(m.links.width).toBeCloseTo(320, 0);
    expect(m.links.right).toBeCloseTo(m.copyright.right, 0);
    expect(m.copyright.height).toBeCloseTo(27, 0);
    expect(m.main.bottom - m.copyright.bottom).toBeCloseTo(32, 0);
  });

  test('keeps the scroll position at the bottom of the page across a reload', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.locator('sdg-footer footer')).toBeVisible();
    // The router records the position from the scroll event, so wait for it before reloading.
    const bottom = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          addEventListener('scroll', () => resolve(window.scrollY), { once: true });
          window.scrollTo(0, document.documentElement.scrollHeight);
        }),
    );
    expect(bottom).toBeGreaterThan(0);

    await page.reload();
    await expect(page.locator('sdg-footer footer')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(bottom);
  });

  test('hides the slotted links until the bundle defines the element (AE6)', async ({ page }) => {
    // Hold the loader script so the bundle never runs.
    await page.route(`**${LOADER_PATH}`, () => undefined);
    await page.goto('/');
    const links = page.locator('sdg-footer > a');
    await expect(links).toHaveCount(4);
    await expect(links.filter({ visible: true })).toHaveCount(0);
  });

  test('fits a 320px screen with no horizontal scroll or axe violations', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/');
    await expect(page.locator('sdg-footer footer')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    const results = await new AxeBuilder({ page })
      .include('sdg-footer')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
