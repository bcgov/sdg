import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConsoleService } from '../../api/services';
import { nestError } from '../../test-support/fake-console-api';
import { HOUSING, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, readyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, SERVICES_API, servicesPath } from '../../test-support/workspace-pages';

const live = version('v-live', readyContent('Rent help'), { state: 'published' });
const RENT = service('svc-rent', HOUSING.id, {
  published: live,
  open: version('v-rent', readyContent('Rent help and grants'), { returnComment: 'Say who qualifies.' }),
});
const BIKES = service('svc-bikes', HOUSING.id, {
  open: version('v-bikes', emptyContent('Bike storage'), {
    updatedAt: '2026-12-05T17:00:00.000Z',
    editedBy: { id: 'p-pat', name: 'Pat Morgan' },
  }),
});
const WAITING = service('svc-wait', HOUSING.id, {
  open: version('v-wait', readyContent('Home repairs'), { state: 'in_review' }),
});
const OFF = service('svc-off', HOUSING.id, { published: live, status: 'unpublished' });
const ELSEWHERE = service('svc-parks', PARKS.id, { published: version('v-parks', readyContent('Camping')) });
const ALL = [RENT, BIKES, WAITING, ELSEWHERE];

afterEach(() => {
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

async function names() {
  const table = await screen.findByRole('grid', { name: 'Services' });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return within(table)
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);
}
const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest<HTMLElement>('[role="row"]')!;
const badgesIn = (name: string) => within(rowOf(name)).getAllByRole('gridcell')[0]!.textContent;

const render = (role: Parameters<typeof housingServices>[0], services: ConsoleService[], search = '') => {
  const api = housingServices(role, services);
  return { api, ...renderAt(`${servicesPath}${search}`) };
};

async function openCreate(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Create service' }));
  return screen.findByRole('dialog', { name: 'Create service' });
}

describe('a workspace’s Services (R21, R24)', () => {
  it('lists this workspace’s services by name with state, last editor and date, each row opening its page', async () => {
    render('editor', ALL);
    expect(await screen.findByRole('heading', { level: 1, name: 'Services' })).toBeInTheDocument();
    expect(await names()).toEqual(['Bike storage', 'Home repairs', 'Rent help and grants']);
    expect(badgesIn('Bike storage')).toBe('Draft');
    expect(badgesIn('Home repairs')).toBe('In review');
    expect(rowOf('Bike storage')).toHaveTextContent('Pat Morgan');
    expect(rowOf('Bike storage')).toHaveTextContent('Dec 5, 2026');
    expect(rowOf('Bike storage')).toHaveAttribute('data-href', `${servicesPath}/svc-bikes`);
  });

  it('shows a published service with its returned draft as both, and an unpublished one as unpublished', async () => {
    render('viewer', [RENT, OFF]);
    expect(await names()).toEqual(['Rent help', 'Rent help and grants']);
    expect(badgesIn('Rent help and grants')).toBe('PublishedReturned');
    expect(badgesIn('Rent help')).toBe('Unpublished');
  });

  it('finds the services waiting for review with the state filter, kept in the address with the search', async () => {
    const user = userEvent.setup();
    const { router } = render('admin', ALL);
    await names();
    await user.click(screen.getByRole('button', { name: /State/ }));
    await user.click(await screen.findByRole('option', { name: 'In review' }));
    await waitFor(async () => expect(await names()).toEqual(['Home repairs']));
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'rent');
    expect(await screen.findByText('No services match the search or filter.', { selector: 'p' })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ q: 'rent', state: 'in_review' });
  });

  it('applies the sort in the address', async () => {
    const { api } = render('viewer', ALL, '?sort=updatedAt&order=desc');
    expect((await names())[0]).toBe('Bike storage');
    expect(api.callsTo('GET', SERVICES_API).at(-1)?.path).toContain('sort=updatedAt&order=desc');
  });

  it('offers viewers no Create service (R24)', async () => {
    render('viewer', ALL);
    await names();
    expect(screen.queryByRole('button', { name: 'Create service' })).toBeNull();
  });

  it('is read only in an archived workspace', async () => {
    const api = housingServices('platform', [BIKES]);
    api.workspaces = [workspaceRead(HOUSING, { status: 'archived' })];
    renderAt(servicesPath);
    expect(await names()).toEqual(['Bike storage']);
    expect(screen.queryByRole('button', { name: 'Create service' })).toBeNull();
  });
});

describe('Create service (R15)', () => {
  it('asks only for the name, then opens the new service’s form', async () => {
    const user = userEvent.setup();
    const { api, router } = render('editor', []);
    const dialog = await openCreate(user);
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(1);
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), ' Bike storage ');
    await user.click(within(dialog).getByRole('button', { name: 'Create service' }));
    const id = await waitFor(() => {
      expect(api.services).toHaveLength(1);
      return api.services[0]!.id;
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`${servicesPath}/${id}/edit`));
    expect(api.callsTo('POST', SERVICES_API).map(({ body }) => body)).toEqual([{ name: { en: 'Bike storage' } }]);
  });

  it('needs a name, and shows a refused one on the field with what was typed', async () => {
    const user = userEvent.setup();
    const { api } = render('editor', []);
    const dialog = await openCreate(user);
    const name = within(dialog).getByRole('textbox', { name: 'Name' });
    const submit = within(dialog).getByRole('button', { name: 'Create service' });
    await user.click(submit);
    expect(name).toHaveAccessibleDescription(/Enter a name/);
    expect(api.callsTo('POST', SERVICES_API)).toEqual([]);

    api.refuseNext('POST', SERVICES_API, () => nestError(400, ['name.en: Use 150 characters or fewer']));
    await user.type(name, 'Bikes');
    await user.click(submit);
    await waitFor(() => expect(name).toHaveAccessibleDescription(/Use 150 characters or fewer$/));
    expect(name).toHaveValue('Bikes');
  });
});
