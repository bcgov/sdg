import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MyWorkspaces } from '../../api/workspaces';
import { LAST_WORKSPACE_KEY } from '../../landing';
import { fakeConsoleApi, nestError } from '../../test-support/fake-console-api';
import { GRANTS, HOUSING, mine, minePlatform, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { renderShell } from '../../test-support/shell';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const linkNames = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);

const refusal = (reason: string) => () => nestError(403, 'Refused on the workspace', 'Forbidden', reason);

function landAt(myWorkspaces: MyWorkspaces) {
  fakeConsoleApi({ myWorkspaces, workspaces: [workspaceRead(GRANTS), workspaceRead(HOUSING)] });
  return renderAt('/');
}

function openArchived() {
  return fakeConsoleApi({
    myWorkspaces: { isPlatformAdmin: true, workspaces: [minePlatform(HOUSING, 'admin')] },
    workspaces: [workspaceRead(HOUSING), workspaceRead(PARKS, { status: 'archived' })],
  });
}

function staffWith() {
  return fakeConsoleApi({
    myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(GRANTS, 'editor')] },
    workspaces: [workspaceRead(GRANTS), workspaceRead(PARKS)],
  });
}

describe('the landing at / (KTD19)', () => {
  it('sends staff with no workspace to the page asking them to have a workspace admin add them (R12)', async () => {
    const { router } = landAt({ isPlatformAdmin: false, workspaces: [] });
    expect(await screen.findByRole('heading', { level: 1, name: "You aren't in a workspace yet" })).toBeInTheDocument();
    expect(screen.getByText(/Ask a workspace admin to add you/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/no-workspace');
  });

  it('sends a platform admin with no workspace to Platform › Dashboard (R29)', async () => {
    const { router } = landAt({ isPlatformAdmin: true, workspaces: [] });
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('chooses the last-used workspace while it is active, and remembers each workspace opened', async () => {
    localStorage.setItem(LAST_WORKSPACE_KEY, HOUSING.id);
    const { router } = landAt({
      isPlatformAdmin: false,
      workspaces: [mine(GRANTS, 'editor'), mine(HOUSING, 'viewer')],
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${HOUSING.id}/overview`));
    await router.navigate({ to: '/w/$workspaceId/overview', params: { workspaceId: GRANTS.id } });
    await waitFor(() => expect(localStorage.getItem(LAST_WORKSPACE_KEY)).toBe(GRANTS.id));
  });

  it('falls back to the first workspace when the last-used one was archived (it left the list)', async () => {
    localStorage.setItem(LAST_WORKSPACE_KEY, PARKS.id);
    const { router } = landAt({
      isPlatformAdmin: false,
      workspaces: [mine(GRANTS, 'editor'), mine(HOUSING, 'viewer')],
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${GRANTS.id}/overview`));
  });

  it('gives a workspace its own Get help page, apart from the platform’s', async () => {
    const user = userEvent.setup();
    const { router, sidebar } = await renderShell(`/w/${GRANTS.id}/overview`, staffWith());
    const help = () => within(sidebar).getByRole('link', { name: 'Get help' });
    await waitFor(() => expect(help()).toHaveAttribute('href', `/w/${GRANTS.id}/help`));
    await user.click(help());
    expect(await screen.findByText('Help for workspaces is not written yet.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/w/${GRANTS.id}/help`);
    expect(help()).toHaveAttribute('aria-current', 'page');
  });

  it('sends staff who open a Platform page to their landing instead (R11)', async () => {
    fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(GRANTS, 'viewer')] },
      workspaces: [workspaceRead(GRANTS)],
    });
    const { router } = renderAt('/settings/feature-flags');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${GRANTS.id}/overview`));
  });
});

describe('an archived workspace opened by a platform admin (AE4, KTD13)', () => {
  it('shows the "Archived, read only" banner with Restore, Overview, Services and Members, and no Settings', async () => {
    const api = openArchived();
    const { sidebar } = await renderShell(`/w/${PARKS.id}/overview`, api);
    const banner = await screen.findByText('Archived, read only');
    expect(banner).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    await waitFor(() =>
      expect(linkNames(within(sidebar).getByRole('navigation', { name: 'Main' }))).toEqual([
        'Overview',
        'Services',
        'Members',
      ]),
    );
    expect(localStorage.getItem(LAST_WORKSPACE_KEY)).toBeNull();
  });

  it('restores it: the banner goes and Settings comes back', async () => {
    const user = userEvent.setup();
    const api = openArchived();
    const { sidebar } = await renderShell(`/w/${PARKS.id}/members`, api);
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.queryByText('Archived, read only')).not.toBeInTheDocument());
    expect(api.callsTo('POST', `/api/v1/console/workspaces/${PARKS.id}/restore`)).toHaveLength(1);
    expect(linkNames(within(sidebar).getByRole('navigation', { name: 'Main' }))).toEqual([
      'Overview',
      'Services',
      'Members',
      'Settings',
    ]);
  });
});

describe('a refused workspace page (R31)', () => {
  it('names the archive on a 403 workspace-archived and links to the next workspace', async () => {
    const api = staffWith();
    api.refuseNext('GET', `/api/v1/console/workspaces/${PARKS.id}`, refusal('workspace-archived'));
    const { router } = await renderShell(`/w/${PARKS.id}/overview`, api);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'This workspace has been archived' }),
    ).toBeInTheDocument();
    const next = await screen.findByRole('link', { name: `Go to ${GRANTS.name}` });
    expect(next).toHaveAttribute('href', `/w/${GRANTS.id}/overview`);
    expect(router.state.location.pathname).toBe(`/w/${PARKS.id}/overview`);
  });

  it.each([
    ['workspace-not-member', "You're not a member of this workspace"],
    ['workspace-role-insufficient', "Your role doesn't include this page"],
  ])('names %s in place', async (reason, title) => {
    const api = staffWith();
    api.refuseNext('GET', `/api/v1/console/workspaces/${PARKS.id}`, refusal(reason));
    await renderShell(`/w/${PARKS.id}/overview`, api);
    expect(await screen.findByRole('heading', { level: 2, name: title })).toBeInTheDocument();
  });

  it('says a missing workspace does not exist, and links staff with no other workspace to the R12 page', async () => {
    const api = fakeConsoleApi({ myWorkspaces: { isPlatformAdmin: false, workspaces: [] } });
    await renderShell(`/w/${PARKS.id}/overview`, api);
    expect(await screen.findByRole('heading', { level: 2, name: "This workspace doesn't exist" })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'See how to join a workspace' })).toHaveAttribute(
      'href',
      '/no-workspace',
    );
  });
});
