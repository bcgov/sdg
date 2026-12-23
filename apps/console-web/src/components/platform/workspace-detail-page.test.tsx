import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { person } from '../../test-support/fake-feature-flags-api';
import { fakePlatformWorkspaces, workspaceRoleEvent } from '../../test-support/fake-platform-workspaces';
import { GRANTS, HOUSING, minePlatform, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { readyContent, service, version } from '../../test-support/service-fixtures';
import { PENDING_REFETCH_MS } from '../workspace/use-members';

const PRIYA = person('Priya Patel', 'console-user');
const PRIYA_ADMIN = { principalId: PRIYA.principalId, displayName: PRIYA.displayName };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

/** The header: the workspace's name, status and actions, a region named by the name. */
const header = (name: string) => screen.findByRole('region', { name });

async function confirm(user: User, action: 'Archive' | 'Restore') {
  await user.click(await screen.findByRole('button', { name: action }));
  const dialog = await screen.findByRole('alertdialog', { name: new RegExp(`^${action} `) });
  await user.click(within(dialog).getByRole('button', { name: action }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
}

describe('the platform workspace detail (R26, KTD21)', () => {
  it('shows the overview with Open workspace, Edit details and Archive for an active workspace', async () => {
    fakePlatformWorkspaces({
      workspaces: [workspaceRead(HOUSING, { description: 'Rent help', admins: [PRIYA_ADMIN], memberCount: 3 })],
    });
    renderAt(`/workspaces/${HOUSING.id}`);
    const overview = await screen.findByRole('tabpanel', { name: 'Overview' });
    expect(screen.getByRole('heading', { level: 1, name: HOUSING.name })).toBeInTheDocument();
    expect(overview).toHaveTextContent('Rent help');
    expect(overview).toHaveTextContent('Priya Patel');
    expect(overview).toHaveTextContent('3');
    const actions = await header(HOUSING.name);
    expect(within(actions).getByRole('link', { name: 'Open workspace' })).toHaveAttribute(
      'href',
      `/w/${HOUSING.id}/overview`,
    );
    expect(within(actions).getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Restore' })).toBeNull();
  });

  it('shows an archived workspace with Restore and Open workspace only, and its actions return after Restore (AE4)', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({ workspaces: [workspaceRead(PARKS, { status: 'archived' })] });
    renderAt(`/workspaces/${PARKS.id}`);
    const actions = await header(PARKS.name);
    expect(within(actions).getByRole('link', { name: 'Open workspace' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Edit details' })).toBeNull();
    expect(within(actions).queryByRole('button', { name: 'Archive' })).toBeNull();

    await confirm(user, 'Restore');
    expect(await within(actions).findByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(await screen.findByText(`Restored ${PARKS.name}.`)).toBeInTheDocument();
  });

  it('names the published services that block archiving, each a link, and archives once they are gone (R25, AE6)', async () => {
    const user = userEvent.setup();
    const content = readyContent('Rent help');
    const live = service('svc-rent', HOUSING.id, { published: version('v-1', content, { state: 'published' }) });
    const draft = service('svc-draft', HOUSING.id, { open: version('v-2', readyContent('Home repairs')) });
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING)] });
    api.consoleApi.services = [live, draft];
    renderAt(`/workspaces/${HOUSING.id}`);
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('alertdialog', { name: `Archive ${HOUSING.name}?` });
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    const blocker = await within(dialog).findByRole('link', { name: 'Rent help' });
    expect(blocker).toHaveAttribute('href', `/w/${HOUSING.id}/services/svc-rent`);
    expect(within(dialog).getAllByRole('link')).toHaveLength(1);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Unpublish or move');

    api.consoleApi.services = [draft];
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText(`Archived ${HOUSING.name}.`)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows "Archive pending" after an archive whose push failed, until the workspace is synced (R4)', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING)] });
    api.nextSync = 'pending';
    const { queryClient } = renderAt(`/workspaces/${HOUSING.id}`);
    await confirm(user, 'Archive');
    const actions = await header(HOUSING.name);
    expect(await within(actions).findByText('Archive pending')).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Restore' })).toBeInTheDocument();

    api.consoleApi.workspaces = api.workspaces.map((w) => Object.assign(w, { sync: 'synced' as const }));
    await queryClient.invalidateQueries();
    await waitFor(() => expect(within(actions).queryByText('Archive pending')).toBeNull());
    expect(within(actions).getByText('Archived')).toBeInTheDocument();
  });

  it('shows "Restore pending" in the header and the confirmation after a restore whose push failed (R4)', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(PARKS, { status: 'archived' })] });
    api.nextSync = 'pending';
    renderAt(`/workspaces/${PARKS.id}`);
    await confirm(user, 'Restore');
    expect(await screen.findByText(new RegExp(`^Restored ${PARKS.name}\\. Restore pending:`))).toBeInTheDocument();
    const actions = await header(PARKS.name);
    expect(await within(actions).findByText('Restore pending')).toBeInTheDocument();
    expect(within(actions).queryByText('Changes pending')).toBeNull();
  });

  it('edits the details, and shows a taken name as a field error', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING), workspaceRead(GRANTS)] });
    renderAt(`/workspaces/${HOUSING.id}`);
    await user.click(await screen.findByRole('button', { name: 'Edit details' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit details' });
    const name = within(dialog).getByRole('textbox', { name: /^Name/ });
    await user.clear(name);
    await user.type(name, GRANTS.name.toUpperCase());
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));

    await user.clear(name);
    await user.type(name, 'Housing Help');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('heading', { level: 1, name: 'Housing Help' })).toBeInTheDocument();
  });

  it('lists the members read only, with their pending state (KTD21)', async () => {
    const user = userEvent.setup();
    fakePlatformWorkspaces({
      workspaces: [workspaceRead(HOUSING)],
      members: {
        [HOUSING.id]: [
          { principalId: PRIYA.principalId, displayName: 'Priya Patel', email: null, role: 'admin', pending: null },
          { principalId: GRANTS.id, displayName: 'Alex Viewer', email: null, role: 'viewer', pending: 'access' },
        ],
      },
    });
    const { router } = renderAt(`/workspaces/${HOUSING.id}`);
    await user.click(await screen.findByRole('tab', { name: 'Members' }));
    const table = await screen.findByRole('grid', { name: 'Members' });
    await waitFor(() => expect(within(table).getAllByRole('rowheader')).toHaveLength(2));
    expect(router.state.location.search).toEqual({ tab: 'members' });
    expect(within(table).getByRole('rowheader', { name: 'Alex Viewer' }).closest('[role="row"]')).toHaveTextContent(
      'Access pending',
    );
    const panel = screen.getByRole('tabpanel', { name: 'Members' });
    expect(within(panel).queryByRole('button', { name: /Add|Remove|Change|Leave/ })).toBeNull();
    expect(within(panel).queryByRole('combobox')).toBeNull();
    expect(within(panel).getByRole('link', { name: /Manage members/ })).toHaveAttribute(
      'href',
      `/w/${HOUSING.id}/members`,
    );
  });

  it('refetches the members while one is pending, so the badge clears when the sync lands (AE6)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const viewer = { principalId: GRANTS.id, displayName: 'Alex Viewer', email: null, role: 'viewer' as const };
    const api = fakePlatformWorkspaces({
      workspaces: [workspaceRead(HOUSING)],
      members: { [HOUSING.id]: [{ ...viewer, pending: 'access' }] },
    });
    renderAt(`/workspaces/${HOUSING.id}?tab=members`);
    const table = await screen.findByRole('grid', { name: 'Members' });
    expect(await within(table).findByText('Access pending')).toBeInTheDocument();

    api.members[HOUSING.id] = [{ ...viewer, pending: null }];
    await vi.advanceTimersByTimeAsync(PENDING_REFETCH_MS);
    await waitFor(() => expect(within(table).queryByText('Access pending')).toBeNull());
  });

  it('shows Activity newest first: a rename and a role change (R28)', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING)] });
    api.record(HOUSING.id, 'renamed', 'Housing', HOUSING.name);
    api.recordRole(HOUSING.id, workspaceRoleEvent(7, PRIYA, { role: 'workspace-editor', status: 'unconfirmed' }));
    renderAt(`/workspaces/${HOUSING.id}?tab=activity`);
    const table = await screen.findByRole('grid', { name: 'Activity' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Granted Workspace editor to Priya Patel \(unconfirmed\).*Ada Lovelace/),
      expect.stringMatching(/Renamed from Housing to Housing Supports.*Ada Lovelace/),
    ]);
    await user.click(screen.getByRole('tab', { name: 'Overview' }));
    expect(await screen.findByRole('tabpanel', { name: 'Overview' })).toBeInTheDocument();
  });

  it('opens a workspace the admin is not a member of in admin mode (AE5)', async () => {
    const user = userEvent.setup();
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(GRANTS)] });
    api.consoleApi.myWorkspaces = { isPlatformAdmin: true, workspaces: [minePlatform(HOUSING, 'admin')] };
    const { router } = renderAt(`/workspaces/${GRANTS.id}`);
    await user.click(await screen.findByRole('link', { name: 'Open workspace' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${GRANTS.id}/overview`));
    expect(await screen.findByRole('button', { name: /^Switch workspace/ })).toHaveAccessibleName(
      `Switch workspace: ${GRANTS.name}, Admin (platform)`,
    );
    expect(api.callsTo('POST', `/api/v1/console/workspaces/${GRANTS.id}/members`)).toEqual([]);
  });
});
