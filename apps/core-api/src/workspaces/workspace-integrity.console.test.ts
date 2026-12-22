import { Logger } from '@nestjs/common';
import { roleAssignmentEvents, workspaceEvents, workspaceMembers, workspaces } from '@repo/database';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { roleTuple } from '../authz/roles.js';
import { archivedTuple } from '../authz/sync-workspace.js';
import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import {
  createWorkspace,
  grantMember,
  resetWorkspaces,
  setSelfService,
  signInStaff,
  WORKSPACES,
} from '../testing/workspaces.js';

const refusal = (reason: string) => expect.objectContaining({ reason });
const members = (workspaceId: string, path = '') => `${WORKSPACES}/${workspaceId}/members${path}`;

// The workspace's lock decides every change, whatever case its ids arrive in and whatever OpenFGA has caught up on.
describe('Workspace changes under the workspace lock (ids, archived status, removals)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let priya: SignedIn;
  let alex: SignedIn;
  let taylor: SignedIn;
  let housing: string;

  const call = (token: string) => {
    const auth = (request: ReturnType<ReturnType<TestApp['http']>['get']>) =>
      request.set('Authorization', `Bearer ${token}`);
    return {
      edit: (workspaceId = housing) => auth(t.http().patch(`${WORKSPACES}/${workspaceId}`)).send({ name: 'Renamed' }),
      add: (principalId: string, workspaceId = housing) =>
        auth(t.http().post(members(workspaceId))).send({ principalId }),
      change: (principalId: string, role: string) =>
        auth(t.http().put(members(housing, `/${principalId}`))).send({ role }),
      remove: (principalId: string) => auth(t.http().delete(members(housing, `/${principalId}`))),
      leave: () => auth(t.http().post(members(housing, '/leave'))),
      restore: () => auth(t.http().post(`${WORKSPACES}/${housing}/restore`)),
    };
  };
  const memberRows = () =>
    t.database.db
      .select({ principalId: workspaceMembers.principalId, role: workspaceMembers.role, state: workspaceMembers.state })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, housing))
      .orderBy(workspaceMembers.principalId);
  const historyCount = async () => (await t.database.db.select().from(roleAssignmentEvents)).length;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'idir-integrity-admin' });
    [priya, alex, taylor] = await Promise.all([
      signInStaff(t, 'idir-integrity-priya', 'Priya Sharma'),
      signInStaff(t, 'idir-integrity-alex', 'Alex Chen'),
      signInStaff(t, 'idir-integrity-taylor', 'Taylor Wong'),
    ]);
    housing = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should refuse demoting the sole admin named by an uppercased id with 409 last-admin', async () => {
    const res = await call(priya.token).change(priya.principalId.toUpperCase(), 'editor');
    expect([res.status, res.body]).toEqual([409, refusal('last-admin')]);
    expect(await memberRows()).toEqual([{ principalId: priya.principalId, role: 'admin', state: 'active' }]);
    expect(t.authz.has(roleTuple('workspace-admin', priya.principalId, housing))).toBe(true);
  });

  it('Should write the tuple of the workspace and person whose ids arrive uppercased', async () => {
    const res = await call(priya.token).add(alex.principalId.toUpperCase(), housing.toUpperCase());
    expect(res.status).toBe(201);
    expect(t.authz.has(roleTuple('workspace-viewer', alex.principalId, housing))).toBe(true);
    const objects = t.authz.calls.flatMap(({ operation, argument }) =>
      operation === 'write' && 'writes' in argument ? (argument.writes ?? []).map(({ object }) => object) : [],
    );
    expect(objects.filter((object) => object !== object.toLowerCase())).toEqual([]);
  });

  it('Should refuse every change to an archived workspace whose archive push is pending, and still restore it', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await grantMember(t, housing, alex.principalId, 'workspace-admin');
    await grantMember(t, housing, taylor.principalId, 'workspace-viewer');
    t.authz.queueWrites('refused');
    const archived = await t
      .http()
      .post(`${WORKSPACES}/${housing}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(archived.status).toBe(200);
    expect(t.authz.has(archivedTuple(housing))).toBe(false);
    const [rows, history, events] = [await memberRows(), await historyCount(), await workspaceEventCount(t)];

    const responses = [
      await call(priya.token).edit(),
      await call(admin.token).edit(),
      await call(priya.token).add(admin.principalId),
      await call(priya.token).change(taylor.principalId, 'editor'),
      await call(priya.token).remove(taylor.principalId),
      await call(alex.token).leave(),
    ];
    expect(responses.map((res) => [res.status, res.body])).toEqual(
      responses.map(() => [403, refusal('workspace-archived')]),
    );
    expect([await memberRows(), await historyCount(), await workspaceEventCount(t)]).toEqual([rows, history, events]);
    const [row] = await t.database.db.select().from(workspaces).where(eq(workspaces.id, housing));
    expect(row?.name).toBe('Housing Supports');

    const restored = await call(admin.token).restore();
    expect([restored.status, restored.body.status]).toEqual([200, 'active']);
    expect((await call(priya.token).remove(taylor.principalId)).status).toBe(200);
  });

  it('Should remove a member whose role changed after the request and before the removal took the lock', async () => {
    await grantMember(t, housing, alex.principalId, 'workspace-viewer');
    const original = t.roles.revokeWith.bind(t.roles);
    vi.spyOn(t.roles, 'revokeWith').mockImplementation(async (...args) => {
      await grantMember(t, housing, alex.principalId, 'workspace-editor');
      return original(...args);
    });

    const res = await call(priya.token).remove(alex.principalId);
    expect([res.status, res.body]).toEqual([200, { changed: true, member: null }]);
    expect(await memberRows()).toEqual([{ principalId: priya.principalId, role: 'admin', state: 'active' }]);
    expect(t.authz.has(roleTuple('workspace-editor', alex.principalId, housing))).toBe(false);
  });
});

async function workspaceEventCount(t: TestApp): Promise<number> {
  return (await t.database.db.select().from(workspaceEvents)).length;
}
