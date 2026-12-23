import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Route as HelpRoute } from '../../routes/_app/w.$workspaceId.help';
import { fakeConsoleApi } from '../../test-support/fake-console-api';
import { organization } from '../../test-support/fake-organizations';
import { GRANTS, HOUSING, mine, workspaceRead } from '../../test-support/fake-workspaces';
import { emptyContent, service, version } from '../../test-support/service-fixtures';
import { renderShell } from '../../test-support/shell';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

const crumbs = () =>
  within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent?.replace(/\/$/, ''));

describe('the breadcrumb', () => {
  it.each([
    ['/dashboard', ['Platform', 'Dashboard']],
    ['/settings/role-history', ['Platform', 'Settings', 'Role history']],
    ['/settings/feature-flags/hello_world', ['Platform', 'Settings', 'Feature flags', 'hello_world']],
  ])('on %s is %j, the last one the current page', async (path, trail) => {
    await renderShell(path);
    await waitFor(() => expect(crumbs()).toEqual(trail));
    const nav = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(nav.getAllByRole('listitem').at(-1)).toHaveAttribute('aria-current', 'page');
  });

  it('starts with the workspace, by name, on a page inside it', async () => {
    const api = fakeConsoleApi({
      myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(GRANTS, 'editor')] },
      workspaces: [workspaceRead(GRANTS)],
    });
    await renderShell(`/w/${GRANTS.id}/members`, api);
    await waitFor(() => expect(crumbs()).toEqual([GRANTS.name, 'Members']));
  });

  it('ends with the name of the workspace a Platform detail page shows', async () => {
    await renderShell(`/workspaces/${HOUSING.id}`, fakeConsoleApi({ workspaces: [workspaceRead(HOUSING)] }));
    await waitFor(() => expect(crumbs()).toEqual(['Platform', 'Workspaces', HOUSING.name]));
  });

  it('ends with the name of the organization a Platform detail page shows', async () => {
    const parks = organization('org-1', 'BC Parks');
    await renderShell('/organizations/org-1', fakeConsoleApi({ organizations: [parks] }));
    await waitFor(() => expect(crumbs()).toEqual(['Platform', 'Organizations', 'BC Parks']));
  });

  it('leads from a service to its workspace’s Services', async () => {
    const api = housingServices('viewer', [
      service('svc-1', HOUSING.id, { open: version('v-1', emptyContent('Rent help')) }),
    ]);
    await renderShell(`${servicesPath}/svc-1`, api);
    await waitFor(() => expect(crumbs()).toEqual([HOUSING.name, 'Services', 'Rent help']));
    const nav = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(nav.getByRole('link', { name: 'Services' })).toHaveAttribute('href', servicesPath);
  });

  it('links each parent, none of them marked current, and not the page itself', async () => {
    await renderShell('/settings/role-history');
    const nav = within(await screen.findByRole('navigation', { name: 'Breadcrumb' }));
    expect(await nav.findByRole('link', { name: 'Platform' })).toHaveAttribute('href', '/dashboard');
    expect(nav.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    for (const link of nav.getAllByRole('link')) expect(link).not.toHaveAttribute('aria-current');
    expect(nav.getAllByRole('link')).toHaveLength(2);
  });

  describe('with a parent inside the workspace', () => {
    const { staticData } = HelpRoute.options;
    beforeEach(() => {
      HelpRoute.options.staticData = {
        title: 'Get help',
        parents: [{ label: 'Members', to: '/w/$workspaceId/members' }],
      };
    });
    afterEach(() => {
      HelpRoute.options.staticData = staticData;
    });

    it.each([GRANTS, HOUSING])("links it within the page's own workspace, $name", async (workspace) => {
      const api = fakeConsoleApi({
        myWorkspaces: { isPlatformAdmin: false, workspaces: [mine(GRANTS, 'editor'), mine(HOUSING, 'editor')] },
        workspaces: [workspaceRead(GRANTS), workspaceRead(HOUSING)],
      });
      await renderShell(`/w/${workspace.id}/help`, api);
      await waitFor(() => expect(crumbs()).toEqual([workspace.name, 'Members', 'Get help']));
      const nav = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
      expect(nav.getByRole('link', { name: 'Members' })).toHaveAttribute('href', `/w/${workspace.id}/members`);
    });
  });
});
