import { expect, type Page } from '@playwright/test';
import { test } from '@repo/playwright-config';

import { mockServiceForm } from './support/mock-service-form';
import { HOUSING } from './support/mock-workspace-members';

const SERVICE = `/w/${HOUSING.id}/services/bikes`;
const text = (en: string) => ({ en });

/** Moves on with Tab, as someone without a mouse does, until the control named `name` has focus. */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  const wanted = page
    .locator(':focus')
    .and(
      page
        .getByRole('textbox', { name })
        .or(page.getByRole('searchbox', { name }))
        .or(page.getByRole('button', { name }))
        .or(page.getByRole('radio', { name }))
        .or(page.getByRole('checkbox', { name })),
    );
  for (let presses = 0; presses < 40; presses += 1) {
    // oxlint-disable-next-line no-await-in-loop -- each press depends on where the last one went
    await page.keyboard.press('Tab');
    // oxlint-disable-next-line no-await-in-loop -- as above
    if ((await wanted.count()) > 0) return;
  }
  throw new Error(`Tab never reached ${String(name)}`);
}

async function fill(page: Page, name: string | RegExp, value: string): Promise<void> {
  await tabTo(page, name);
  // Tab selects what a field holds; this adds to it.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(value);
}

async function press(page: Page, name: string | RegExp, key = 'Enter'): Promise<void> {
  await tabTo(page, name);
  await page.keyboard.press(key);
}

/** The list has gone and focus is back on the select that opened it, which takes a moment. */
async function closed(page: Page): Promise<void> {
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.locator('button:focus')).toHaveAttribute('aria-haspopup', 'listbox');
}

/** Opens a select with the keyboard and chooses by typing the start of an entry. */
async function choose(page: Page, name: string | RegExp, option: string): Promise<void> {
  await press(page, name);
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.type(option);
  await expect(page.getByRole('option', { name: option })).toBeFocused();
  await page.keyboard.press('Enter');
  await closed(page);
}

/** Chooses an answer that lists rows: the group's first radio button. */
async function answerListed(page: Page, name: string): Promise<void> {
  await press(page, name, 'Space');
  await expect(page.getByRole('radio', { name, exact: true })).toBeChecked();
}

async function writeFirstHalf(page: Page): Promise<void> {
  await fill(page, 'Name', ' lockers');
  await fill(page, 'Description', 'Rent a locker.');
  await press(page, /Choose organizations/);
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.type('Ministry of H');
  await expect(page.getByRole('option', { name: 'Ministry of Housing' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await closed(page);
  await press(page, 'Everyone', 'Space');
  await press(page, 'Add a way to access it');
  await page.keyboard.press('Shift+Tab');
  await choose(page, /Type$/, 'Online');
  await fill(page, 'Web address (optional)', 'https://bikes.example');
  await answerListed(page, 'There are requirements');
  await press(page, 'Add a requirement');
  await page.keyboard.press('Shift+Tab');
  await choose(page, /Type$/, 'Age');
  await answerListed(page, 'Documents are needed');
  await press(page, 'Add a document');
  await page.keyboard.press('Shift+Tab');
  await choose(page, /Document$/, 'Another document');
  await fill(page, 'Name of the document', 'Proof you own the bike');
  await answerListed(page, 'There is a cost');
  await press(page, 'Add a cost');
  await page.keyboard.type('12.50');
}

async function writeSecondHalf(page: Page): Promise<void> {
  await fill(page, 'Number', '2');
  await choose(page, /Unit$/, 'Weeks');
  await press(page, 'Add a result');
  await page.keyboard.press('Shift+Tab');
  await choose(page, /Type$/, 'Permit');
  await fill(page, 'Name', 'Locker permit');
  await press(page, 'Add a contact');
  await page.keyboard.type('Locker help');
  await page.keyboard.press('Tab');
  await page.keyboard.type('250-555-0100');
  await press(page, 'Kootenay', 'Space');
  await press(page, 'Add a law');
  await page.keyboard.type('Bike Act');
  await press(page, 'Moving', 'Space');
  await fill(page, 'Find a published service to add', 'bike');
  await expect(page.getByRole('button', { name: 'Add Bike lane requests' })).toBeVisible();
  await press(page, 'Add Bike lane requests');
}

test.describe('the service form', () => {
  test('writes and saves a guide that uses every section by keyboard alone (R7)', async ({ page }) => {
    test.slow();
    const draft = await mockServiceForm(page);
    await page.goto(`${SERVICE}/edit`);
    await expect(page.getByRole('heading', { level: 1, name: 'Edit Bike storage' })).toBeVisible();
    await writeFirstHalf(page);
    await writeSecondHalf(page);
    await press(page, 'Save draft');
    await expect(page.getByText(/^Saved at .* – it has everything it needs to be published\.$/)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit Bike storage lockers' })).toBeVisible();
    expect(draft.saves).toEqual([
      {
        versionId: 'bikes-1',
        revision: 1,
        content: {
          name: text('Bike storage lockers'),
          description: text('Rent a locker.'),
          hasCompetentAuthority: ['org-2'],
          addressee: ['everyone'],
          hasChannel: [
            {
              type: 'online',
              description: null,
              openingHours: null,
              sdg: { accessURL: 'https://bikes.example' },
            },
          ],
          holdsRequirement: [{ type: 'age', description: null }],
          hasInputType: [{ type: null, description: null, sdg: { customName: text('Proof you own the bike') } }],
          hasCost: [{ hasValue: 12.5, description: null }],
          processingTime: 'P14D',
          produces: [{ type: 'permit', name: text('Locker permit'), description: null }],
          contactPoint: [
            {
              hasTelephone: '250-555-0100',
              hasEmail: null,
              contactPage: null,
              openingHours: null,
              sdg: { purpose: text('Locker help') },
            },
          ],
          spatial: ['kootenay'],
          hasLegalResource: [{ name: text('Bike Act'), url: null }],
          isGroupedBy: ['moving'],
          relatedService: ['svc-9'],
          sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
        },
      },
    ]);
  });

  test('opens at the section the service’s page links to (R8)', async ({ page }) => {
    await mockServiceForm(page);
    await page.goto(`${SERVICE}/edit#hasCost`);
    const cost = page.getByRole('region', { name: 'Cost', exact: true });
    await expect(cost).toBeFocused();
    await expect(cost.getByText('There is no cost')).toBeInViewport();
  });

  test('asks before closing the tab only while something isn’t saved (R35)', async ({ page }) => {
    await mockServiceForm(page);
    const asked: string[] = [];
    page.on('dialog', (dialog) => {
      asked.push(dialog.type());
      void dialog.accept();
    });
    await page.goto(`${SERVICE}/edit`);
    const name = page.getByRole('textbox', { name: 'Name' });
    await name.fill('Bike lockers');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/^Saved at/)).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue('Bike lockers');
    expect(asked).toEqual([]);
    await name.fill('Bike cages');
    await expect(page.getByText('Unsaved changes')).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue('Bike lockers');
    expect(asked).toEqual(['beforeunload']);
  });

  test('keeps the text when the session ends, and saves after signing in again (KTD14)', async ({ page }) => {
    const draft = await mockServiceForm(page);
    await page.goto(`${SERVICE}/edit`);
    const name = page.getByRole('textbox', { name: 'Name' });
    await name.fill('Bike lockers');
    draft.signedIn = false;
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('link', { name: 'Sign in again in a new tab' })).toBeInViewport();
    await expect(name).toHaveValue('Bike lockers');
    draft.signedIn = true;
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/^Saved at/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in again in a new tab' })).toHaveCount(0);
    expect(draft.saves).toHaveLength(1);
  });
});
