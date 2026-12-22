import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import {
  createWorkspace,
  grantMember,
  resetWorkspaces,
  setSelfService,
  signInStaff,
  WORKSPACES,
} from '../testing/workspaces.js';

const refusal = (reason: string) => expect.objectContaining({ statusCode: 403, reason });

/** A response as `[status, 'ok']` when admitted, else `[status, body]`. */
const outcome = (res: { status: number; body: unknown }) => [res.status, res.status === 200 ? 'ok' : res.body];

describe('WorkspaceGuard: the console gate, then the workspace in the path (KTD13, R18, R31)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let priya: SignedIn;
  let viewer: SignedIn;
  let editor: SignedIn;
  let workspaceId: string;

  const detail = (token: string, id = workspaceId) =>
    t.http().get(`${WORKSPACES}/${id}`).set('Authorization', `Bearer ${token}`);
  const edit = (token: string, id = workspaceId) =>
    t.http().patch(`${WORKSPACES}/${id}`).set('Authorization', `Bearer ${token}`).send({ description: 'Edited' });

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'idir-guard-admin' });
    [priya, viewer, editor] = await Promise.all([
      signInStaff(t, 'idir-guard-priya'),
      signInStaff(t, 'idir-guard-viewer'),
      signInStaff(t, 'idir-guard-editor'),
    ]);
    workspaceId = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);
    await grantMember(t, workspaceId, viewer.principalId, 'workspace-viewer');
    await grantMember(t, workspaceId, editor.principalId, 'workspace-editor');
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should let every member and a console admin view it, and only its admin and a console admin edit it (R18, R19)', async () => {
    const views = await Promise.all([admin, priya, viewer, editor].map(({ token }) => detail(token)));
    expect(views.map(outcome)).toEqual(views.map(() => [200, 'ok']));
    const edits = await Promise.all([admin, priya, viewer, editor].map(({ token }) => edit(token)));
    expect(edits.map(outcome)).toEqual([
      [200, 'ok'],
      [200, 'ok'],
      [403, refusal('workspace-role-insufficient')],
      [403, refusal('workspace-role-insufficient')],
    ]);
  });

  it('Should refuse the viewer of an archived workspace with workspace-archived, and let a console admin read it read-only (AE4)', async () => {
    await t.http().post(`${WORKSPACES}/${workspaceId}/archive`).set('Authorization', `Bearer ${admin.token}`);
    expect(outcome(await detail(viewer.token))).toEqual([403, refusal('workspace-archived')]);
    const read = await detail(admin.token);
    expect([read.status, read.body.readOnly]).toEqual([200, true]);
  });

  it('Should refuse someone who has left with workspace-not-member', async () => {
    const left = await t.roles.revoke({
      role: 'workspace-viewer',
      principalId: viewer.principalId,
      objectId: workspaceId,
      actor: { kind: 'principal', principalId: viewer.principalId, name: 'Viewer' },
    });
    expect(left.outcome).toBe('changed');
    expect(outcome(await detail(viewer.token))).toEqual([403, refusal('workspace-not-member')]);
  });

  it('Should answer 404 for no such workspace, 400 for a malformed id, and 503 when OpenFGA cannot answer', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    expect((await detail(priya.token, '00000000-0000-4000-8000-0000000000ff')).status).toBe(404);
    expect((await detail(priya.token, 'not-a-uuid')).status).toBe(400);
    expect((await detail(priya.token, workspaceId.toUpperCase())).status).toBe(200);
    t.authz.available = false;
    expect((await detail(priya.token)).status).toBe(503);
  });

  it('Should run the console gate first: self-service-not-enabled for a member the flag is not enabled for (R10)', async () => {
    await setSelfService(t, true, 0);
    expect(outcome(await detail(viewer.token))).toEqual([403, refusal('self-service-not-enabled')]);
    expect(outcome(await detail(admin.token))).toEqual([200, 'ok']);
  });
});
