import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeConsoleApi, nestError } from '../../test-support/fake-console-api';
import { GRANTS, HOUSING, mine, minePlatform, PARKS, workspaceRead } from '../../test-support/fake-workspaces';
import { stubViewport } from '../../test-support/match-media';
import { renderAt } from '../../test-support/render';
import { renderMobileShell, renderShell, tabTo } from '../../test-support/shell';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

type User = ReturnType<typeof userEvent.setup>;

const ME = '/api/v1/console/me/workspaces';
const noAnswer = () => {};
const switcherIn = (container: HTMLElement) => within(container).findByRole('button', { name: /^Switch workspace/ });
/** Each option's visible text, without its decorative initials tile. */
const options = (dialog: HTMLElement) =>
  within(dialog)
    .queryAllByRole('option')
    .map((option) => {
      const copy = option.cloneNode(true);
      if (!(copy instanceof HTMLElement)) return null;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
      return copy.textContent;
    });
const linkNames = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);

async function openSwitcher(user: User, container: HTMLElement) {
  await user.click(await switcherIn(container));
  return screen.findByRole('dialog', { name: 'Switch workspace' });
}

function staffIn(...workspaces: Parameters<typeof mine>[]) {
  return fakeConsoleApi({
    myWorkspaces: { isPlatformAdmin: false, workspaces: workspaces.map(([w, role]) => mine(w, role)) },
    workspaces: workspaces.map(([w]) => workspaceRead(w)),
  });
}

describe('the workspace switcher (R23, R24)', () => {
  it('lists staff their two workspaces with their roles, and no Platform entry, nav item or palette entry (R11)', async () => {
    const user = userEvent.setup();
    const api = staffIn([GRANTS, 'editor'], [PARKS, 'viewer']);
    const { sidebar } = await renderShell(`/w/${GRANTS.id}/overview`, api);
    expect(await switcherIn(sidebar)).toHaveAccessibleName(`Switch workspace: ${GRANTS.name}, Editor`);

    const dialog = await openSwitcher(user, sidebar);
    expect(within(dialog).getByRole('searchbox', { name: 'Find a workspace' })).toHaveFocus();
    expect(options(dialog)).toEqual([`${GRANTS.name}Editor`, `${PARKS.name}Viewer`]);
    expect(within(dialog).queryByRole('button', { name: /Platform/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Create workspace' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(linkNames(within(sidebar).getByRole('navigation', { name: 'Main' }))).toEqual([
      'Overview',
      'Services',
      'Members',
    ]);
    await user.click(within(sidebar).getByRole('button', { name: 'Search' }));
    const palette = await screen.findByRole('dialog', { name: 'Search' });
    const entries = within(palette)
      .getAllByRole('menuitem')
      .map((item) => item.textContent);
    expect(entries).toEqual(['Overview', 'Services', 'Members', 'Get help']);
  });

  it('shows "Admin (platform)" for an admin who also holds editor in a workspace', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: true, workspaces: [minePlatform(HOUSING, 'editor')] },
      workspaces: [workspaceRead(HOUSING)],
    });
    const { sidebar } = await renderShell(`/w/${HOUSING.id}/overview`, api);
    expect(await switcherIn(sidebar)).toHaveAccessibleName(`Switch workspace: ${HOUSING.name}, Admin (platform)`);
    const dialog = await openSwitcher(user, sidebar);
    expect(options(dialog)).toEqual([`${HOUSING.name}Admin (platform)`]);
    await user.keyboard('{Escape}');
    expect(linkNames(within(sidebar).getByRole('navigation', { name: 'Main' }))).toEqual([
      'Overview',
      'Services',
      'Members',
      'Settings',
    ]);
  });

  it('turns the sidebar to Platform mode when Platform is chosen, and back when a workspace is', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: true, workspaces: [minePlatform(HOUSING, 'admin')] },
      workspaces: [workspaceRead(HOUSING)],
    });
    const { router, sidebar } = await renderShell(`/w/${HOUSING.id}/overview`, api);
    await waitFor(() => expect(sidebar).toHaveAttribute('data-mode', 'workspace'));

    let dialog = await openSwitcher(user, sidebar);
    await user.click(within(dialog).getByRole('button', { name: /Platform administration/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard'));
    expect(sidebar).toHaveAttribute('data-mode', 'platform');
    expect(await switcherIn(sidebar)).toHaveAccessibleName('Switch workspace: Platform administration');
    expect(linkNames(within(sidebar).getByRole('navigation', { name: 'Main' }))).toEqual([
      'Dashboard',
      'Users',
      'Workspaces',
      'Organizations',
      'Settings',
    ]);

    dialog = await openSwitcher(user, sidebar);
    await user.click(within(dialog).getByRole('option', { name: /Housing Supports/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${HOUSING.id}/overview`));
    expect(sidebar).toHaveAttribute('data-mode', 'workspace');
  });

  it.each([
    ['in a workspace', [minePlatform(HOUSING, 'admin')], `/w/${HOUSING.id}/overview`],
    ['with no workspace yet', [], '/dashboard'],
    ['already on Workspaces', [], '/workspaces'],
  ])('offers a platform admin %s Create workspace, which opens its dialog on Workspaces', async (_, workspaces, at) => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: true, workspaces },
      workspaces: [workspaceRead(HOUSING)],
    });
    const { router, sidebar } = await renderShell(at, api);
    const dialog = await openSwitcher(user, sidebar);
    await user.click(within(dialog).getByRole('button', { name: 'Create workspace' }));

    const create = await screen.findByRole('dialog', { name: 'Create workspace' });
    expect(router.state.location.pathname).toBe('/workspaces');
    await waitFor(() => expect(create.contains(document.activeElement)).toBe(true));
    await user.click(within(create).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toEqual({});
  });

  it('is fully usable by keyboard: search on open, filter, arrows and Enter, Escape back to the trigger', async () => {
    const user = userEvent.setup();
    const api = staffIn([GRANTS, 'editor'], [HOUSING, 'admin'], [PARKS, 'viewer']);
    const { router, sidebar } = await renderShell(`/w/${GRANTS.id}/overview`, api);
    const trigger = await switcherIn(sidebar);
    await tabTo(user, trigger);
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Switch workspace' });
    const search = within(dialog).getByRole('searchbox');
    expect(search).toHaveFocus();

    await user.keyboard('zzz');
    expect(within(dialog).getByText('No workspaces match')).toBeInTheDocument();
    await user.clear(search);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Switch workspace' });
    await user.keyboard('parks{ArrowDown}{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${PARKS.id}/overview`));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens from the icon in the collapsed rail, whose trigger keeps its accessible name', async () => {
    const user = userEvent.setup();
    const api = staffIn([GRANTS, 'editor']);
    stubViewport('medium');
    const { sidebar } = await renderShell(`/w/${GRANTS.id}/overview`, api);
    expect(sidebar).toHaveAttribute('data-state', 'collapsed');
    const trigger = await switcherIn(sidebar);
    expect(trigger).toHaveAccessibleName(`Switch workspace: ${GRANTS.name}, Editor`);
    await user.click(trigger);
    expect(await screen.findByRole('dialog', { name: 'Switch workspace' })).toBeInTheDocument();
  });

  it('works in the mobile panel, and choosing a workspace closes the panel', async () => {
    const user = userEvent.setup();
    const api = staffIn([GRANTS, 'editor'], [PARKS, 'viewer']);
    const { router, menuButton } = await renderMobileShell(`/w/${GRANTS.id}/overview`, api);
    await user.click(menuButton);
    const panel = await screen.findByRole('dialog', { name: 'Navigation' });
    const dialog = await openSwitcher(user, panel);
    expect(within(dialog).getByRole('searchbox')).toHaveFocus();
    await user.keyboard('parks{ArrowDown}{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/w/${PARKS.id}/overview`));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('pins a workspace a console admin opens without belonging to it, marked "Not a member"', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: true, workspaces: [minePlatform(HOUSING, 'admin')] },
      workspaces: [workspaceRead(HOUSING), workspaceRead(GRANTS)],
    });
    const { sidebar } = await renderShell(`/w/${GRANTS.id}/overview`, api);
    await waitFor(async () =>
      expect(await switcherIn(sidebar)).toHaveAccessibleName(`Switch workspace: ${GRANTS.name}, Admin (platform)`),
    );
    const dialog = await openSwitcher(user, sidebar);
    expect(options(dialog)).toEqual([
      `${GRANTS.name}Admin (platform) · Not a member`,
      `${HOUSING.name}Admin (platform)`,
    ]);
    expect(within(dialog).getByRole('option', { name: /Small Business Grants/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('the switcher while console/me/workspaces is loading or failing (KTD20)', () => {
  it('shows a skeleton switcher and no nav items until the answer lands', async () => {
    const api = fakeConsoleApi();
    let answer: (response: Response) => void = noAnswer;
    api.refuseNext('GET', ME, () => new Promise<Response>((resolve) => (answer = resolve)));
    const { sidebar } = await renderShell('/settings', api);
    expect(within(sidebar).getByRole('status')).toHaveTextContent('Loading workspaces');
    expect(within(sidebar).queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    await act(async () => answer(Response.json({ isPlatformAdmin: true, workspaces: [] })));
    expect(await switcherIn(sidebar)).toBeInTheDocument();
    expect(within(sidebar).getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('shows a retry message on a 503 and stays put, then recovers on Retry', async () => {
    const user = userEvent.setup();
    const api = fakeConsoleApi();
    api.refuseNext('GET', ME, () => nestError(503, 'Service Unavailable'));
    const { router, sidebar } = await renderShell('/settings', api);
    const alert = await within(sidebar).findByRole('alert');
    expect(alert).toHaveTextContent("Your workspaces couldn't be loaded.");
    expect(router.state.location.pathname).toBe('/settings');
    await user.click(within(sidebar).getByRole('button', { name: 'Retry' }));
    expect(await switcherIn(sidebar)).toBeInTheDocument();
  });

  it('does not land anywhere while the query fails: / offers the retry in place', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = fakeConsoleApi();
    api.refuseNext('GET', ME, () => nestError(503, 'Service Unavailable'));
    const { router } = renderAt('/');
    const main = await screen.findByRole('main');
    expect(await within(main).findByText(/Your workspaces couldn't be loaded/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('the switcher and Platform-mode styles (R30)', () => {
  it.each(['workspace-switcher.module.css', 'sidebar.module.css'])(
    '%s uses tokens, never hex or rgb colours',
    (file) => {
      const css = readFileSync(join(import.meta.dirname, file), 'utf8');
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(css).not.toMatch(/\b(rgb|hsl)a?\(/i);
    },
  );
});
