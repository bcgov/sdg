import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockFeatureFlagsAdmin, mockSession, type MockFlag } from './support/mock-console-api';

const FLAGS = '**/api/v1/shared/flags';
const HELLO_WORLD = '**/api/v1/shared/hello-world';

/** Fakes the evaluated flags console-api forwards from core-api. */
async function mockFlags(page: Page, flags: Record<string, true>): Promise<void> {
  await page.route(FLAGS, (route) => route.fulfill({ json: flags }));
}

// The flag provider and the dashboard's hello-world demo, with console-api answered in the browser.
test.describe('console-web feature flags', () => {
  test('shows "Hello, world!" on the dashboard when hello_world is on for the console user (AE9)', async ({ page }) => {
    await mockSession(page, () => true);
    await mockFlags(page, { hello_world: true });
    await page.route(HELLO_WORLD, (route) => route.fulfill({ json: { message: 'Hello, world!' } }));
    await page.goto('/');
    await expect(page.getByRole('main').getByText('Hello, world!')).toBeVisible();
  });
});

const ON_OVERRIDES: MockFlag['overrides'] = ['Ada', 'Bob', 'Cy'].map((name, i) => ({
  principalId: `00000000-0000-4000-8000-00000000000${i}`,
  name,
  email: null,
  kind: 'resident',
  enabled: true,
}));

const helloWorld = (fields: Partial<MockFlag> = {}): MockFlag => ({
  key: 'hello_world',
  description: 'The demo',
  enabled: true,
  rolloutPct: 50,
  audience: 'portal',
  overrideCounts: { on: 3, off: 0 },
  overrides: ON_OVERRIDES,
  ...fields,
});

const at = (minute: number) => `2026-11-10T17:0${minute}:00.000Z`;

/** No `<style>` beyond react-aria's hashed `@layer` ones: the edge CSP would block it. */
async function expectNoInlineStyles(page: Page) {
  const styles = await page.evaluate(() =>
    [...document.querySelectorAll('style')]
      .map((style) => style.textContent ?? '')
      .filter((text) => !text.trim().startsWith('@layer {')),
  );
  expect(styles).toEqual([]);
}

// The Feature Flags pages (R14–R21), with console-api's feature-flag routes answered in the browser.
test.describe('console-web Feature Flags pages', () => {
  test('lists the flags and creates one from the dialog, starting at 0% for the portal (R15, KTD12)', async ({
    page,
  }) => {
    const requests = await mockFeatureFlagsAdmin(page, [helloWorld()]);
    await page.goto('/settings/feature-flags');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText('Feature flags');
    const table = page.getByRole('grid', { name: 'Feature flags' });
    await expect(table.getByRole('row').filter({ has: page.getByRole('rowheader') })).toHaveText([
      'hello_worldPortalOn50%3 on, 0 off',
    ]);

    await page.getByRole('button', { name: 'Create feature flag' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create a feature flag' });
    await expect(dialog.getByRole('textbox', { name: /Rollout percentage/ })).toHaveValue('0');
    await expect(dialog.getByRole('radio', { name: 'Portal', exact: true })).toBeChecked();
    await expectNoInlineStyles(page);
    await dialog.getByRole('textbox', { name: /Key/ }).fill('Hello');
    await dialog.getByRole('button', { name: 'Create feature flag' }).click();
    await expect(dialog).toContainText('Use 2 to 63 lower-case letters');
    await dialog.getByRole('textbox', { name: /Key/ }).fill('new_search');
    await dialog.getByRole('button', { name: 'Create feature flag' }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('status', { name: 'Feature flag updates' })).toHaveText('Created new_search.');
    await expect(table.getByRole('row').filter({ hasText: 'new_search' })).toContainText('Off0%');
    expect(requests.creates).toEqual([{ key: 'new_search', enabled: false, rolloutPct: 0, audience: 'portal' }]);
  });

  test('opens a flag from a press on its row, edits it in a dialog, turns it off from its overview, and shows R21', async ({
    page,
  }) => {
    const requests = await mockFeatureFlagsAdmin(page, [helloWorld()]);
    await page.goto('/settings/feature-flags');
    // The whole row is the link: a press on its middle, away from the key, opens the flag.
    await page.getByRole('row').filter({ hasText: 'hello_world' }).click();
    await expect(page).toHaveURL(/\/settings\/feature-flags\/hello_world$/);
    await expect(page.getByRole('heading', { level: 1, name: 'hello_world' })).toBeVisible();

    await page.getByRole('button', { name: 'Edit settings' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit hello_world' });
    await edit.getByRole('textbox', { name: /Rollout percentage/ }).fill('80');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    const updates = page.getByRole('status', { name: 'Feature flag updates' });
    await expect(updates).toHaveText('Saved hello_world.');
    await expect(edit).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Rollout' })).toContainText('80%');

    // The switch's input is visually hidden; toggle it the way a keyboard user does. Off asks first.
    const toggle = page.getByRole('region', { name: 'Switch' }).getByRole('switch', { name: 'On' });
    await toggle.focus();
    await page.keyboard.press('Space');
    const turnOff = page.getByRole('alertdialog', { name: 'Turn hello_world off?' });
    await expect(turnOff).toContainText('Everyone stops getting hello_world, including the 3 people');
    await turnOff.getByRole('button', { name: 'Turn off' }).click();
    await expect(toggle).not.toBeChecked();
    await expect(updates).toHaveText('Saved hello_world.');
    expect(requests.patches).toEqual([{ rolloutPct: 80 }, { enabled: false }]);
    await page.getByRole('tab', { name: /^Overrides/ }).click();
    await expect(page.getByRole('region', { name: 'Overrides' })).toContainText(
      'hello_world is off, so its overrides have no effect until it’s turned on.',
    );
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByRole('grid', { name: /Changes to hello_world/ }).getByRole('rowheader')).toHaveCount(2);
  });

  test("shows a deleted flag's history and nothing to change (R19, AE7)", async ({ page }) => {
    const actor = { principalId: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', name: 'Ada Lovelace' };
    await mockFeatureFlagsAdmin(
      page,
      [],
      [
        { id: 1, flagKey: 'old_flag', action: 'created', actor, subject: null, changes: {}, createdAt: at(1) },
        {
          id: 2,
          flagKey: 'old_flag',
          action: 'deleted',
          actor,
          subject: null,
          changes: { overridesRemoved: 1 },
          createdAt: at(2),
        },
      ],
    );
    await page.goto('/settings/feature-flags/old_flag');
    await expect(page.getByRole('main')).toContainText('This flag was deleted.');
    const history = page
      .getByRole('grid', { name: 'Changes to old_flag, newest first' })
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader') });
    await expect(history).toHaveCount(2);
    await expect(history.first().getByRole('gridcell')).toHaveText(['Ada Lovelace', 'Deleted', '1 override removed']);
    await expect(page.getByRole('button', { name: /Save|Delete/ })).toHaveCount(0);
  });
});

const mockFlag = (key: string, fields: Partial<MockFlag> = {}): MockFlag => ({
  key,
  description: null,
  enabled: false,
  rolloutPct: 0,
  audience: 'portal',
  overrideCounts: { on: 0, off: 0 },
  overrides: [],
  ...fields,
});

/** The flags `manyFlags` gives the console: the console ones and `check_one`, for both apps. */
const CONSOLE_KEYS = [
  'check_one',
  ...[1, 4, 7, 10, 13, 16, 19, 22, 25].map((n) => `flag_${String(n).padStart(2, '0')}`),
];

/** 25 flags `flag_01`…`flag_25`, every third for the console, with `flag_07` the most forced on; and `check_one`. */
const manyFlags = (): MockFlag[] => [
  ...Array.from({ length: 25 }, (_, index) =>
    mockFlag(`flag_${String(index + 1).padStart(2, '0')}`, {
      audience: index % 3 === 0 ? 'console' : 'portal',
      overrideCounts: { on: index === 6 ? 9 : index % 4, off: 0 },
    }),
  ),
  mockFlag('check_one', { audience: 'both' }),
];

// The flag list and history as DataTables (R5–R8, R15–R20) against mocked pages of console-api's list conventions.
test.describe('console-web feature flag tables', () => {
  test('pages, searches, filters and sorts the flag list in the URL, and Enter opens a row (AE1, AE3, AE6)', async ({
    page,
  }) => {
    await mockFeatureFlagsAdmin(page, manyFlags());
    await page.goto('/settings/feature-flags');
    const table = page.getByRole('grid', { name: 'Feature flags' });
    const pager = page.getByRole('navigation', { name: 'Pagination' });
    const keys = table.getByRole('rowheader');
    await expect(pager.getByText('Showing 1–20 of 26')).toBeVisible();
    await expect(pager.getByText('Page 1 of 2')).toBeVisible();

    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL(/\/settings\/feature-flags\?page=2$/);
    await expect(pager.getByText('Showing 21–26 of 26')).toBeVisible();

    await page.getByRole('searchbox', { name: 'Search' }).fill('check');
    await expect(page).toHaveURL(/\/settings\/feature-flags\?q=check$/);
    await expect(keys).toHaveText(['check_one']);
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page).toHaveURL(/\/settings\/feature-flags$/);

    await page.getByRole('button', { name: /Audience/ }).click();
    await expectNoInlineStyles(page);
    await page.getByRole('option', { name: 'Console' }).click();
    await expect(page).toHaveURL(/\/settings\/feature-flags\?audience=console$/);
    await expect(keys).toHaveText(CONSOLE_KEYS);

    await table.getByRole('columnheader', { name: /Overrides/ }).click();
    await expect(page).toHaveURL(/\?audience=console&sort=overridesOn&order=desc$/);
    await expect(table.getByRole('columnheader', { name: /Overrides/ })).toHaveAttribute('aria-sort', 'descending');
    await expect(keys.first()).toHaveText('flag_07');

    await table.getByRole('row').filter({ hasText: 'flag_07' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/settings\/feature-flags\/flag_07\?audience=console&sort=overridesOn&order=desc$/);
    await expect(page.getByRole('heading', { level: 1, name: 'flag_07' })).toBeVisible();
  });

  test('pages a flag history older and newer, from a reloaded URL, back to the newest (AE5)', async ({ page }) => {
    const actor = { principalId: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', name: 'Ada Lovelace' };
    const events = Array.from({ length: 75 }, (_, index) => ({
      id: index + 1,
      flagKey: 'hello_world',
      action: 'updated',
      actor,
      subject: null,
      changes: { rollout_pct: { from: index, to: index + 1 } },
      createdAt: new Date(Date.parse('2026-11-10T17:00:00.000Z') + index * 60_000).toISOString(),
    }));
    await mockFeatureFlagsAdmin(page, [helloWorld()], events);
    await page.goto('/settings/feature-flags/hello_world?tab=history');
    const history = page.getByRole('grid', { name: 'Changes to hello_world, newest first' });
    const pager = page.getByRole('tabpanel', { name: 'History' }).getByRole('navigation', { name: 'Pagination' });
    const firstChange = history.getByRole('row').nth(1).getByRole('gridcell').last();
    await expect(firstChange).toHaveText('Rollout: 74% → 75%');

    await pager.getByRole('button', { name: 'Older' }).click();
    await expect(firstChange).toHaveText('Rollout: 54% → 55%');
    await pager.getByRole('button', { name: 'Older' }).click();
    await expect(page).toHaveURL(/\/settings\/feature-flags\/hello_world\?tab=history&h\.before=36$/);
    await page.reload();
    await expect(firstChange).toHaveText('Rollout: 34% → 35%');

    await pager.getByRole('button', { name: 'Newer' }).click();
    await expect(firstChange).toHaveText('Rollout: 54% → 55%');
    await pager.getByRole('button', { name: 'Newer' }).click();
    await expect(firstChange).toHaveText('Rollout: 74% → 75%');
    await expect(page).toHaveURL(/\/settings\/feature-flags\/hello_world\?tab=history$/);
    await expect(pager.getByRole('button', { name: 'Newer' })).toBeDisabled();
    await expect(pager.getByRole('button', { name: 'Newest' })).toBeDisabled();
  });

  test('keeps the page scrolled to the overrides while their table changes', async ({ page }) => {
    const overrides = Array.from({ length: 25 }, (_, index) => ({
      principalId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      name: `Person ${String(index + 1).padStart(2, '0')}`,
      email: null,
      kind: 'resident',
      enabled: index % 2 === 0,
    }));
    await mockFeatureFlagsAdmin(page, [helloWorld({ overrides, overrideCounts: { on: 13, off: 12 } })]);
    // Short enough that the page still scrolls once the filter leaves 12 rows.
    await page.setViewportSize({ width: 1280, height: 400 });
    await page.goto('/settings/feature-flags/hello_world?tab=overrides');
    const region = page.getByRole('region', { name: 'Overrides' });
    const pager = region.getByRole('navigation', { name: 'Pagination' });
    await pager.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);

    await pager.getByRole('button', { name: 'Next' }).click();
    await expect(page).toHaveURL(/\?tab=overrides&o\.page=2$/);
    await expect(region.getByRole('rowheader').first()).toHaveText('Person 21');
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    await region.getByRole('button', { name: /Override/ }).click();
    await page.getByRole('option', { name: 'Off' }).click();
    await expect(page).toHaveURL(/\?tab=overrides&o\.enabled=false$/);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });
});
