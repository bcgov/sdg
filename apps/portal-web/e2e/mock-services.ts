import type { Locator, Page } from '@playwright/test';

import { answerPublicServices, PUBLISHED_SERVICES } from '../src/test-support/published-services';

/** The mocked catalogue, in the order the portal lists it. */
export const SERVICES = PUBLISHED_SERVICES;

/** The links of these services' cards, in tab order: the title, then the details icon. */
export const cardLinks = (within: Locator, services: typeof SERVICES): Locator[] =>
  services.flatMap(({ name, sdg }) => [
    within.getByRole('link', { name: sdg.accessURL ? `${name.en} (opens in a new tab)` : name.en, exact: true }),
    within.getByRole('link', { name: `View details of ${name.en}`, exact: true }),
  ]);

/**
 * Answers the public services API with made-up published services and guides, so a page looks the same whatever the
 * environment's console has published, which may be nothing.
 */
export async function mockServices(page: Page): Promise<void> {
  await page.route(/\/api\/v1\/shared\/services(?:[/?]|$)/, (route) => {
    const { pathname, search } = new URL(route.request().url());
    return route.fulfill(answerPublicServices(`${pathname}${search}`));
  });
}
