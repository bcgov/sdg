import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import {
  createWorkspace,
  grantMember,
  resetWorkspaces,
  setSelfService,
  signInStaff,
  WORKSPACES,
} from '../testing/workspaces.js';

const MINE = '/api/v1/console/me/workspaces';

describe("The caller's workspaces /api/v1/console/me/workspaces (R23, KTD20)", () => {
  let t: TestApp;
  let admin: SignedIn;
  let priya: SignedIn;
  let alex: SignedIn;

  const mine = (token: string) => t.http().get(MINE).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'idir-mine-admin' });
    [priya, alex] = await Promise.all([signInStaff(t, 'idir-mine-priya'), signInStaff(t, 'idir-mine-alex')]);
  });

  it('Should list only the active workspaces where the caller holds a role, with that role, by name', async () => {
    const parks = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);
    const housing = await createWorkspace(t, admin.token, 'housing Supports', alex.principalId);
    const grants = await createWorkspace(t, admin.token, 'Grants', alex.principalId);
    await createWorkspace(t, admin.token, 'Not Hers', alex.principalId);
    await grantMember(t, housing, priya.principalId, 'workspace-viewer');
    await grantMember(t, grants, priya.principalId, 'workspace-editor');
    await t.http().post(`${WORKSPACES}/${grants}/archive`).set('Authorization', `Bearer ${admin.token}`);

    const res = await mine(priya.token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      isPlatformAdmin: false,
      workspaces: [
        { id: housing, name: 'housing Supports', role: 'viewer', viaPlatform: false, memberRole: 'viewer' },
        { id: parks, name: 'Parks Permits', role: 'admin', viaPlatform: false, memberRole: 'admin' },
      ],
    });
  });

  it('Should answer a console admin "admin (platform)" in their own workspaces, whatever role they hold, and isPlatformAdmin (R19, R23)', async () => {
    const housing = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);
    await grantMember(t, housing, admin.principalId, 'workspace-viewer');

    const res = await mine(admin.token);
    expect(res.body).toEqual({
      isPlatformAdmin: true,
      workspaces: [{ id: housing, name: 'Housing Supports', role: 'admin', viaPlatform: true, memberRole: 'viewer' }],
    });
  });

  it('Should answer staff with no workspace an empty list (R12)', async () => {
    expect((await mine(alex.token)).body).toEqual({ isPlatformAdmin: false, workspaces: [] });
  });
});
