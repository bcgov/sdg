import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { person } from '../../test-support/fake-feature-flags-api';
import { fakePlatformWorkspaces } from '../../test-support/fake-platform-workspaces';
import { GRANTS, HOUSING, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';

const WORKSPACES = '/api/v1/console/workspaces';
const ME = '/api/v1/console/me/workspaces';
const PRIYA = person('Priya Patel', 'console-user');
const RITA = person('Rita Resident', 'resident');

afterEach(() => {
  vi.restoreAllMocks();
});

async function grid() {
  const table = await screen.findByRole('grid', { name: 'Workspaces' });
  await waitFor(() => expect(table.closest('[aria-busy="true"]')).toBeNull());
  return table;
}
const names = async () =>
  within(await grid())
    .queryAllByRole('rowheader')
    .map((cell) => cell.textContent);
const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('[role="row"]');

async function openCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Create workspace' }));
  return screen.findByRole('dialog', { name: 'Create workspace' });
}

async function fillCreate(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, name: string) {
  await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), name);
  await user.type(within(dialog).getByRole('searchbox', { name: /Add people/ }), 'pri');
  await user.click(await within(dialog).findByRole('button', { name: /Priya Patel/ }));
  expect(within(dialog).getByRole('button', { name: /Role for Priya Patel/ })).toHaveTextContent('Admin');
}

describe('Platform › Workspaces (R26)', () => {
  it('lists every workspace with its admins, member count and status, each row opening its detail', async () => {
    const api = fakePlatformWorkspaces({
      workspaces: [
        workspaceRead(HOUSING, { admins: [{ principalId: PRIYA.principalId, displayName: 'Priya Patel' }] }),
        workspaceRead(PARKS, { status: 'archived', memberCount: 4 }),
      ],
    });
    renderAt('/workspaces');
    expect(await screen.findByRole('heading', { level: 1, name: 'Workspaces' })).toBeInTheDocument();
    expect(await names()).toEqual([HOUSING.name, PARKS.name]);
    expect(rowOf(HOUSING.name)).toHaveTextContent('Priya Patel');
    expect(rowOf(HOUSING.name)).toHaveTextContent('Active');
    expect(rowOf(PARKS.name)).toHaveTextContent('Archived');
    expect(rowOf(PARKS.name)).toHaveTextContent('4');
    expect(rowOf(PARKS.name)).toHaveAttribute('data-href', `/workspaces/${PARKS.id}`);
    expect(api.callsTo('GET', WORKSPACES).map((call) => call.path)).toEqual([
      `${WORKSPACES}?limit=20&offset=0&sort=name&order=asc`,
    ]);
  });

  it('filters by status and searches by name through the URL', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({
      workspaces: [workspaceRead(HOUSING), workspaceRead(GRANTS), workspaceRead(PARKS, { status: 'archived' })],
    });
    const { router } = renderAt('/workspaces?status=archived');
    expect(await names()).toEqual([PARKS.name]);
    expect(api.callsTo('GET', WORKSPACES).at(-1)?.path).toContain('status=archived');

    await user.click(screen.getByRole('button', { name: /Status/ }));
    await user.click(await screen.findByRole('option', { name: 'Any' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'hous');
    await waitFor(async () => expect(await names()).toEqual([HOUSING.name]));
    expect(router.state.location.search).toEqual({ q: 'hous' });
  });

  it('shows "Archive pending" while an archive is not yet in OpenFGA (R4, KTD3)', async () => {
    fakePlatformWorkspaces({ workspaces: [workspaceRead(PARKS, { status: 'archived', sync: 'pending' })] });
    renderAt('/workspaces');
    await grid();
    expect(rowOf(PARKS.name)).toHaveTextContent('Archive pending');
  });

  it('says "Changes pending", not "Restore pending", for an active workspace OpenFGA does not have yet (R4)', async () => {
    fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING, { sync: 'pending' })] });
    renderAt('/workspaces');
    await grid();
    expect(rowOf(HOUSING.name)).toHaveTextContent('Changes pending');
    expect(rowOf(HOUSING.name)).not.toHaveTextContent('Restore pending');
  });

  it('offers Create workspace on an empty list (R29)', async () => {
    fakePlatformWorkspaces();
    renderAt('/workspaces');
    expect(await within(await grid()).findByText(/No workspaces yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create workspace' })).toBeInTheDocument();
  });
});

describe('Create workspace (R14, F2)', () => {
  it('creates with a name and a first admin, closes the dialog, lists it and refreshes the switcher', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ people: [PRIYA, RITA], workspaces: [workspaceRead(GRANTS)] });
    renderAt('/workspaces');
    await grid();
    const meCalls = api.consoleApi.callsTo('GET', ME).length;
    const dialog = await openCreate(user);
    await fillCreate(user, dialog, 'Housing Supports');
    await user.type(within(dialog).getByRole('textbox', { name: /Description/ }), 'Rent help');
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Created Housing Supports.')).toBeInTheDocument();
    await waitFor(async () => expect(await names()).toEqual([HOUSING.name, GRANTS.name].toSorted()));
    expect(api.callsTo('POST', WORKSPACES)[0]?.body).toEqual({
      name: 'Housing Supports',
      description: 'Rent help',
      firstAdminPrincipalId: PRIYA.principalId,
    });
    await waitFor(() => expect(api.consoleApi.callsTo('GET', ME).length).toBeGreaterThan(meCalls));
  });

  it('offers only console users (KTD18)', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({ people: [PRIYA, RITA] });
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    await user.type(within(dialog).getByRole('searchbox', { name: /Add people/ }), 'ri');
    expect(await within(dialog).findByRole('button', { name: /Priya Patel/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Rita Resident/ })).toBeNull();
  });

  it('says so when the first admin access is still pending (R4)', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ people: [PRIYA] });
    api.firstAdminAccess = 'pending';
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    await fillCreate(user, dialog, 'Housing Supports');
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
    expect(await screen.findByText(/Access is pending for Priya Patel/)).toBeInTheDocument();
  });

  it('shows a taken name as a field error and keeps the dialog open', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({ people: [PRIYA], workspaces: [workspaceRead(HOUSING)] });
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    await fillCreate(user, dialog, 'housing supports');
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
    const name = within(dialog).getByRole('textbox', { name: /^Name/ });
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(/A workspace with this name already exists/);
    expect(name).toHaveValue('housing supports');
  });

  it('needs a name, then an admin, before sending anything', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ people: [PRIYA] });
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    const create = within(dialog).getByRole('button', { name: 'Create workspace' });
    expect(create).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /^Name/ }), 'Housing Supports');
    await user.click(create);
    expect(await within(dialog).findByText('Add at least one person to be the admin.')).toBeInTheDocument();
    expect(api.callsTo('POST', WORKSPACES)).toEqual([]);
  });

  it('adds everyone else after the first admin, each with their role, and names whoever could not be added', async () => {
    const user = userEvent.setup();
    const pat = person('Pat Prince', 'console-user');
    const sam = person('Sam Price', 'console-user');
    const api = fakePlatformWorkspaces({ people: [PRIYA, pat, sam] });
    const added: unknown[] = [];
    api.addMember = (body) => {
      added.push(body);
      return body['principalId'] === sam.principalId
        ? nestError(503, 'OpenFGA is unavailable', 'Service Unavailable')
        : Response.json({ changed: true, member: { ...pat, role: 'viewer', pending: 'access' } }, { status: 201 });
    };
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    await fillCreate(user, dialog, 'Housing Supports');
    const search = within(dialog).getByRole('searchbox', { name: /Add people/ });
    expect(search).toHaveFocus();
    expect(search).toHaveValue('');
    const addPerson = async (name: string) => {
      await user.type(search, 'pri{Enter}');
      const found = within(await within(dialog).findByRole('list', { name: 'People found' }));
      expect(found.queryByRole('button', { name: /Priya Patel/ })).toBeNull();
      await user.click(found.getByRole('button', { name: new RegExp(name) }));
      expect(within(dialog).getByRole('button', { name: new RegExp(`Role for ${name}`) })).toHaveTextContent('Editor');
    };
    await addPerson('Pat Prince');
    await addPerson('Sam Price');
    expect(api.callsTo('POST', WORKSPACES)).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: /Role for Pat Prince/ }));
    await user.click(await screen.findByRole('option', { name: 'Viewer' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));

    const updates = await screen.findByText(/Created Housing Supports\./);
    expect(updates).toHaveTextContent('Access is pending for Pat Prince');
    expect(updates).toHaveTextContent("Sam Price couldn't be added");
    expect(added).toEqual([
      { principalId: pat.principalId, role: 'viewer' },
      { principalId: sam.principalId, role: 'editor' },
    ]);
  });

  it('needs an admin among the people added, and a removed person can be added again', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ people: [PRIYA] });
    renderAt('/workspaces');
    const dialog = await openCreate(user);
    await fillCreate(user, dialog, 'Housing Supports');
    await user.click(within(dialog).getByRole('button', { name: /Role for Priya Patel/ }));
    await user.click(await screen.findByRole('option', { name: 'Editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));
    expect(await within(dialog).findByText('Make at least one person an admin.')).toBeInTheDocument();
    expect(api.callsTo('POST', WORKSPACES)).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: 'Remove Priya Patel' }));
    expect(within(dialog).getByText(/No one added yet/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('searchbox', { name: /Add people/ }), 'pri');
    expect(await within(dialog).findByRole('button', { name: /Priya Patel/ })).toBeInTheDocument();
  });
});
