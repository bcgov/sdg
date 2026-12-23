import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestError } from '../../test-support/fake-console-api';
import { member, PAT, PRIYA, settleMembers, TAYLOR } from '../../test-support/fake-members';
import { HOUSING } from '../../test-support/fake-workspaces';
import { renderShell, tabTo } from '../../test-support/shell';
import { housingWith, MEMBERS_API, membersPath } from '../../test-support/workspace-pages';
import { LAST_ADMIN_EXPLANATION, LAST_ADMIN_TOOLTIP } from './member-feedback';
import { SIGN_IN_FIRST } from './member-search';
import { PENDING_REFETCH_MS } from './use-members';

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

const row = (name: string) => screen.findByRole('row', { name: new RegExp(name) });
const navLinks = (sidebar: HTMLElement) =>
  within(within(sidebar).getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .map((link) => link.textContent);
const roleSelect = (name: string) => screen.getByRole('button', { name: new RegExp(`Role for ${name}`) });

async function chooseRole(user: ReturnType<typeof userEvent.setup>, name: string, role: string) {
  await user.click(roleSelect(name));
  await user.click(await screen.findByRole('option', { name: role }));
}

describe('the Members page for a viewer (R18, R27)', () => {
  it('shows Overview and Members only, no edit controls, and a Leave action', async () => {
    const api = housingWith('viewer', [member(PRIYA, 'admin')]);
    const { sidebar } = await renderShell(membersPath, api);
    const priya = await row('Priya Sharma');
    expect(within(priya).getByText('Admin')).toBeInTheDocument();
    expect(navLinks(sidebar)).toEqual(['Overview', 'Services', 'Members']);
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Role for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave workspace' })).toBeEnabled();
  });
});

describe('adding a member (R20)', () => {
  it('adds Pat as editor through the dialog, and Pat appears in the list', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', [member(PRIYA, 'viewer')]);
    await renderShell(membersPath, api);
    await user.click(await screen.findByRole('button', { name: 'Add member' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a member' });
    await user.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), 'pat');
    await user.click(await within(dialog).findByRole('button', { name: /Pat Morgan/ }));
    expect(within(dialog).getByRole('button', { name: /Viewer/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Role/ }));
    await user.click(await screen.findByRole('option', { name: 'Editor' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add member' }));

    expect(await screen.findByText('Pat Morgan was added as editor.')).toBeInTheDocument();
    expect(within(await row('Pat Morgan')).getByRole('button', { name: /Role for Pat Morgan/ })).toHaveTextContent(
      'Editor',
    );
    expect(api.callsTo('POST', MEMBERS_API).map(({ body }) => body)).toEqual([
      { principalId: PAT.principalId, role: 'editor' },
    ]);
  });

  it('shows an existing member as "Member", who cannot be picked', async () => {
    const user = userEvent.setup();
    await renderShell(membersPath, housingWith('admin', [member(PRIYA, 'viewer')]));
    await user.click(await screen.findByRole('button', { name: 'Add member' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a member' });
    await user.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), 'priya');
    const priya = await within(dialog).findByRole('button', { name: /Priya Sharma/ });
    expect(priya).toHaveTextContent('Member');
    expect(priya).toBeDisabled();
  });

  it('says a person must sign in to the console first when no one matches', async () => {
    const user = userEvent.setup();
    await renderShell(membersPath, housingWith('admin', []));
    await user.click(await screen.findByRole('button', { name: 'Add member' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a member' });
    await user.type(within(dialog).getByRole('searchbox', { name: /Find a person/ }), 'nobody');
    expect(await within(dialog).findByText(SIGN_IN_FIRST)).toBeInTheDocument();
  });
});

describe('the last admin (AE3, R21)', () => {
  it('turns off the sole admin’s role Select, Remove and Leave, with the reason in a tooltip', async () => {
    const user = userEvent.setup();
    await renderShell(membersPath, housingWith('admin', [member(PRIYA, 'editor')]));
    await row('Ada Lovelace');
    expect(screen.queryByText(/only admin/)).toBeNull();
    expect(roleSelect('Ada Lovelace')).toBeDisabled();
    const remove = screen.getByRole('button', { name: 'Remove Ada Lovelace' });
    const leave = screen.getByRole('button', { name: 'Leave workspace' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(leave).toHaveAttribute('aria-disabled', 'true');
    await user.click(remove);
    await user.click(leave);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    act(() => leave.blur());
    await tabTo(user, leave);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(LAST_ADMIN_TOOLTIP);
    expect(leave).toHaveAccessibleDescription(LAST_ADMIN_TOOLTIP);
    expect(roleSelect('Priya Sharma')).toBeEnabled();
  });

  it('reverts a role change refused with last-admin and shows the explanation', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', [member(PRIYA, 'admin')]);
    api.refuseNext('PUT', `${MEMBERS_API}/${PRIYA.principalId}`, () =>
      nestError(409, 'A workspace needs at least one admin', 'Conflict', 'last-admin'),
    );
    await renderShell(membersPath, api);
    await row('Priya Sharma');
    await chooseRole(user, 'Priya Sharma', 'Viewer');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(LAST_ADMIN_EXPLANATION);
    await waitFor(() => expect(roleSelect('Priya Sharma')).toHaveTextContent('Admin'));
  });
});

describe('member changes (R4, R17)', () => {
  it('changes a role at once and confirms it', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', [member(PRIYA, 'viewer')]);
    await renderShell(membersPath, api);
    await row('Priya Sharma');
    await chooseRole(user, 'Priya Sharma', 'Editor');
    expect(roleSelect('Priya Sharma')).toHaveTextContent('Editor');
    expect(await screen.findByText('Priya Sharma is now editor.')).toBeInTheDocument();
    expect(api.callsTo('PUT', `${MEMBERS_API}/${PRIYA.principalId}`)).toHaveLength(1);
  });

  it('removes a member after a confirmation', async () => {
    const user = userEvent.setup();
    const api = housingWith('admin', [member(PRIYA, 'viewer')]);
    await renderShell(membersPath, api);
    await user.click(within(await row('Priya Sharma')).getByRole('button', { name: 'Remove Priya Sharma' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Remove Priya Sharma?' });
    expect(api.callsTo('DELETE', `${MEMBERS_API}/${PRIYA.principalId}`)).toHaveLength(0);
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Priya Sharma was removed from the workspace.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('row', { name: /Priya Sharma/ })).not.toBeInTheDocument());
  });

  it('takes Settings away after the caller demotes themself (KTD20)', async () => {
    const user = userEvent.setup();
    const { sidebar } = await renderShell(membersPath, housingWith('admin', [member(PRIYA, 'admin')]));
    await waitFor(() => expect(navLinks(sidebar)).toEqual(['Overview', 'Services', 'Members', 'Settings']));
    await row('Ada Lovelace');
    await chooseRole(user, 'Ada Lovelace', 'Viewer');
    await waitFor(() => expect(navLinks(sidebar)).toEqual(['Overview', 'Services', 'Members']));
    expect(screen.queryByRole('button', { name: 'Add member' })).not.toBeInTheDocument();
  });
});

describe('pending changes (AE6, AE8, KTD3)', () => {
  it('shows the text badges at once, and clears them on the refetch after the sync lands', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    const api = housingWith('admin', [member(TAYLOR, 'viewer')]);
    api.syncFails = true;
    await renderShell(membersPath, api);
    await user.click(within(await row('Taylor Wong')).getByRole('button', { name: 'Remove Taylor Wong' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }));

    expect(await screen.findByText(/Taylor Wong's removal is pending/)).toBeInTheDocument();
    expect(within(await row('Taylor Wong')).getByText('Removal pending')).toBeInTheDocument();
    expect(roleSelect('Taylor Wong')).toBeDisabled();

    api.syncFails = false;
    settleMembers(api);
    await vi.advanceTimersByTimeAsync(PENDING_REFETCH_MS);
    await waitFor(() => expect(screen.queryByRole('row', { name: /Taylor Wong/ })).not.toBeInTheDocument());
  });

  it('lists a member whose access is pending with the "Access pending" badge', async () => {
    await renderShell(membersPath, housingWith('admin', [member(PAT, 'viewer', 'access')]));
    expect(within(await row('Pat Morgan')).getByText('Access pending')).toBeInTheDocument();
    expect(within(await row('Ada Lovelace')).queryByText(/pending/)).not.toBeInTheDocument();
  });
});

describe('leaving (R32)', () => {
  it('asks for confirmation, then lands on the next workspace', async () => {
    const user = userEvent.setup();
    const api = housingWith('viewer', [member(PRIYA, 'admin')]);
    const grants = { id: '8a7e4d2f-3b5c-4d9e-8f1a-2b3c4d5e6f7a', name: 'Small Business Grants' };
    api.myWorkspaces = {
      isPlatformAdmin: false,
      workspaces: [
        ...api.myWorkspaces.workspaces,
        { ...grants, role: 'editor', viaPlatform: false, memberRole: 'editor' },
      ],
    };
    const { router } = await renderShell(membersPath, api);
    await user.click(await screen.findByRole('button', { name: 'Leave workspace' }));
    const confirm = await screen.findByRole('alertdialog', { name: `Leave ${HOUSING.name}?` });
    expect(api.callsTo('POST', `${MEMBERS_API}/leave`)).toHaveLength(0);
    await user.click(within(confirm).getByRole('button', { name: 'Leave workspace' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${grants.id}/overview`));
    expect(api.callsTo('POST', `${MEMBERS_API}/leave`)).toHaveLength(1);
  });

  it('lands staff with no other workspace on the "ask a workspace admin" page (R12)', async () => {
    const user = userEvent.setup();
    const { router } = await renderShell(membersPath, housingWith('editor', [member(PRIYA, 'admin')]));
    await user.click(await screen.findByRole('button', { name: 'Leave workspace' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave workspace' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/no-workspace'));
  });
});
