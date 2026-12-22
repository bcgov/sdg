import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../../testing/app.js';
import {
  createWorkspace,
  grantMember,
  resetWorkspaces,
  setSelfService,
  signInStaff,
  WORKSPACES,
} from '../../testing/workspaces.js';

describe('Workspace people search POST /api/v1/console/workspaces/:workspaceId/members/people (R20, KTD18)', () => {
  let t: TestApp;
  let priya: SignedIn;
  let housing: string;

  const search = (body: object, token = priya.token) =>
    t.http().post(`${WORKSPACES}/${housing}/members/people`).set('Authorization', `Bearer ${token}`).send(body);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    const admin = await t.signInConsoleAdmin({ sub: 'idir-people-admin' });
    priya = await signInStaff(t, 'idir-people-priya', 'Priya Sharma');
    housing = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
  });

  it('Should find console principals named Pat, marking members, and never a resident named Pat', async () => {
    const [pat, patricia] = await Promise.all([
      signInStaff(t, 'idir-people-pat', 'Pat Lee'),
      signInStaff(t, 'idir-people-patricia', 'Patricia Gomez'),
    ]);
    t.idp.profiles['resident-pat'] = { name: 'Pat Resident', email: 'pat.resident@example.com' };
    await t.signInResident({ sub: 'resident-pat' });
    await grantMember(t, housing, patricia.principalId, 'workspace-editor');

    const res = await search({ query: ' pat ' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      results: [
        {
          principalId: pat.principalId,
          displayName: 'Pat Lee',
          email: 'idir-people-pat@example.com',
          member: false,
        },
        expect.objectContaining({ principalId: patricia.principalId, displayName: 'Patricia Gomez', member: true }),
      ],
      more: false,
    });
  });

  it('Should answer an empty list when nobody matches, so the page can say to sign in first', async () => {
    const res = await search({ query: 'nobody-by-this-name' });
    expect([res.status, res.body]).toEqual([200, { results: [], more: false }]);
  });

  it('Should refuse a query under 2 characters, and a viewer', async () => {
    const alex = await signInStaff(t, 'idir-people-alex', 'Alex Chen');
    await grantMember(t, housing, alex.principalId, 'workspace-viewer');
    expect((await search({ query: ' p ' })).status).toBe(400);
    const viewer = await search({ query: 'pat' }, alex.token);
    expect([viewer.status, viewer.body.reason]).toEqual([403, 'workspace-role-insufficient']);
  });
});
