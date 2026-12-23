import { describe, expect, it } from 'vitest';

import { hrefOf, navFor, parentTarget } from './nav-items';

const WORKSPACE = '7f6d3c1e-2a4b-4c8d-9e0f-1a2b3c4d5e6f';
const labels = (items: readonly { label: string }[]) => items.map((item) => item.label);

describe('the shell navigation (KTD20)', () => {
  it('in Platform mode lists Dashboard, Users, Workspaces, Organizations and Settings, and the palette adds Get help and the Settings pages (R25)', () => {
    const nav = navFor({ mode: 'platform' });
    expect(nav.mainLabel).toBe('Platform');
    expect(labels(nav.main)).toEqual(['Dashboard', 'Users', 'Workspaces', 'Organizations', 'Settings']);
    expect(labels(nav.palette)).toEqual([
      'Dashboard',
      'Users',
      'Workspaces',
      'Organizations',
      'Settings',
      'Get help',
      'Service Accounts',
      'Feature Flags',
      'Role History',
    ]);
  });

  it('in a workspace lists its Overview, Services and Members, and Settings only for those who can manage it (R27)', () => {
    const viewer = navFor({ mode: 'workspace', workspaceId: WORKSPACE, canManage: false });
    expect(viewer.mainLabel).toBe('Workspace');
    expect(labels(viewer.main)).toEqual(['Overview', 'Services', 'Members']);
    expect(viewer.main.map(hrefOf)).toEqual([
      `/w/${WORKSPACE}/overview`,
      `/w/${WORKSPACE}/services`,
      `/w/${WORKSPACE}/members`,
    ]);
    expect(labels(viewer.palette)).toEqual(['Overview', 'Services', 'Members', 'Get help']);
    expect(viewer.secondary.map(hrefOf)).toEqual([`/w/${WORKSPACE}/help`]);
    expect(navFor({ mode: 'platform' }).secondary.map(hrefOf)).toEqual(['/help']);

    const admin = navFor({ mode: 'workspace', workspaceId: WORKSPACE, canManage: true });
    expect(labels(admin.main)).toEqual(['Overview', 'Services', 'Members', 'Settings']);
    expect(hrefOf(admin.main[3]!)).toBe(`/w/${WORKSPACE}/settings`);
  });

  it('never lists a Platform page outside Platform mode (R11)', () => {
    const platformPaths = new Set(navFor({ mode: 'platform' }).main.map(hrefOf));
    for (const nav of [
      navFor({ mode: 'none' }),
      navFor({ mode: 'workspace', workspaceId: WORKSPACE, canManage: true }),
    ]) {
      expect(nav.palette.map(hrefOf).filter((href) => platformPaths.has(href) || href.startsWith('/settings'))).toEqual(
        [],
      );
    }
    expect(navFor({ mode: 'none' })).toEqual({
      mainLabel: null,
      main: [],
      secondary: [expect.objectContaining({ to: '/help' })],
      palette: [expect.objectContaining({ label: 'Get help' })],
    });
  });

  it('fills a parent crumb inside a workspace with the page’s own, and drops it on a page in none', () => {
    const members = { label: 'Members', to: '/w/$workspaceId/members' } as const;
    const target = parentTarget(members, { workspaceId: WORKSPACE });
    expect(target && hrefOf(target)).toBe(`/w/${WORKSPACE}/members`);
    expect(parentTarget(members, {})).toBeNull();
    expect(parentTarget({ label: 'Users', to: '/users' }, {})).toEqual({ label: 'Users', to: '/users' });
  });
});
