import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { recordStep } from '../../test-support/fake-services';
import { HOUSING } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { readyContent, service, version, WREN } from '../../test-support/service-fixtures';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

const ID = 'svc-1';
const AT = `${servicesPath}/${ID}`;
const FIRST = version('v-1', readyContent('Rent help 2025'), { state: 'superseded' });
const SECOND = version('v-2', readyContent('Rent help'), { state: 'published' });

function withHistory() {
  const api = housingServices('viewer', [service(ID, HOUSING.id, { published: SECOND })]);
  api.earlierVersions = { [ID]: [FIRST] };
  recordStep(api, ID, 'created', { actor: { kind: 'principal', ...WREN } });
  recordStep(api, ID, 'returned', { reason: 'Say who qualifies.' });
  recordStep(api, ID, 'published', { author: WREN, versionId: 'v-1' });
  recordStep(api, ID, 'moved', { before: 'Parks Permits', after: 'Housing Supports' });
  recordStep(api, ID, 'published', {
    author: { id: '0b6f8d0e-5c43-4a8e-9a43-2f1a3d9e7c11', name: 'Ada Lovelace' },
    versionId: 'v-2',
  });
  return api;
}

async function rows() {
  const table = await screen.findByRole('grid', { name: 'History' });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('gridcell')
        .map((cell) => cell.textContent),
    );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a service’s History (R22)', () => {
  it('shows who did what, newest first, with the writer and publisher of each published version (AE2)', async () => {
    withHistory();
    renderAt(`${AT}?tab=history`);
    expect(await rows()).toEqual([
      ['Published', 'Ada Lovelace', 'Ada Lovelace', 'View version'],
      ['Moved from Parks Permits to Housing Supports', 'Ada Lovelace', '—', '—'],
      ['Published', 'Ada Lovelace', 'Wren Writer', 'View version'],
      ['Returned: “Say who qualifies.”', 'Ada Lovelace', '—', '—'],
      ['Created', 'Wren Writer', '—', '—'],
    ]);
  });

  it('says why a service was imported', async () => {
    const api = housingServices('viewer', [service(ID, HOUSING.id, { published: SECOND })]);
    recordStep(api, ID, 'imported', { reason: 'SDG-12: the portal’s former services' });
    renderAt(`${AT}?tab=history`);
    expect((await rows())[0]?.[0]).toBe('Imported: SDG-12: the portal’s former services');
  });

  it('opens an earlier published version, read only, and leads back to the service', async () => {
    const user = userEvent.setup();
    withHistory();
    const { router } = renderAt(`${AT}?tab=history`);
    await rows();
    await user.click(screen.getAllByRole('link', { name: /^View version/ })[1]!);
    await waitFor(() => expect(router.state.location.pathname).toBe(`${AT}/versions/v-1`));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rent help 2025' })).toBeInTheDocument();
    expect(screen.getByText('Earlier version')).toBeInTheDocument();
    expect(screen.getByText('Help with rent.')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
        .getAllByRole('link')
        .at(-1),
    ).toHaveAttribute('href', AT);
  });

  it('links no version for a discarded draft, whose version is gone', async () => {
    const api = withHistory();
    recordStep(api, ID, 'draft-discarded', { versionId: 'v-3' });
    renderAt(`${AT}?tab=history`);
    expect((await rows())[0]).toEqual(['Discarded the draft', 'Ada Lovelace', '—', '—']);
  });

  it('pages back through older steps', async () => {
    const user = userEvent.setup();
    const api = withHistory();
    for (let index = 0; index < 20; index += 1) recordStep(api, ID, 'submitted');
    renderAt(`${AT}?tab=history`);
    expect(await rows()).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: /Older/ }));
    await waitFor(async () => expect((await rows()).at(-1)?.[0]).toBe('Created'));
  });

  it('says when there is no such version', async () => {
    withHistory();
    renderAt(`${AT}/versions/v-9`);
    expect(await screen.findByText('There is no such version of this service.')).toBeInTheDocument();
  });
});
