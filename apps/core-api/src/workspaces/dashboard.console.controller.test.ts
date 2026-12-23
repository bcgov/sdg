import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { createWorkspace, resetWorkspaces, setSelfService, signInStaff, WORKSPACES } from '../testing/workspaces.js';
import { DASHBOARD_ROLE_CHANGES } from './dashboard.console.controller.js';

const DASHBOARD = '/api/v1/console/dashboard';

describe('Platform dashboard /api/v1/console/dashboard (R33)', () => {
  let t: TestApp;
  let admin: SignedIn;

  const dashboard = (token = admin.token) => t.http().get(DASHBOARD).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    admin = await t.signInConsoleAdmin({ sub: 'idir-dashboard-admin' });
  });

  it('Should count active and archived workspaces, console users and portal users, with the latest 10 role changes, newest first', async () => {
    const staff = await Promise.all(Array.from({ length: 4 }, (_, i) => signInStaff(t, `idir-dashboard-${i}`)));
    const residents = await Promise.all(['a', 'b'].map((id) => t.signInResident({ sub: `resident-dashboard-${id}` })));
    const ids = await Promise.all(
      ['Housing', 'Parks', 'Grants'].map((name, i) => createWorkspace(t, admin.token, name, staff[i]!.principalId)),
    );
    await t.http().post(`${WORKSPACES}/${ids[1]}/archive`).set('Authorization', `Bearer ${admin.token}`);

    const res = await dashboard();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      workspaces: { active: 2, archived: 1 },
      consoleUsers: 5,
      portalUsers: residents.length,
    });
    const changes: { id: number }[] = res.body.recentRoleChanges;
    expect(changes).toHaveLength(DASHBOARD_ROLE_CHANGES);
    expect(changes.map(({ id }) => id)).toEqual(changes.map(({ id }) => id).toSorted((a, b) => b - a));
    expect(changes[0]).toMatchObject({ role: 'workspace-admin', action: 'grant' });
  });

  it('Should refuse staff with platform-admin-required (R11)', async () => {
    await setSelfService(t, true);
    const staff = await signInStaff(t, 'idir-dashboard-staff');
    const res = await dashboard(staff.token);
    expect([res.status, res.body.reason]).toEqual([403, 'platform-admin-required']);
  });
});
