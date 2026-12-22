import { Logger } from '@nestjs/common';
import { roleAssignmentEvents, workspaceMembers } from '@repo/database';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { roleTuple } from '../../authz/roles.js';
import { createTestApp, type SignedIn, type TestApp } from '../../testing/app.js';
import {
  createWorkspace,
  grantMember,
  resetWorkspaces,
  setSelfService,
  signInStaff,
  WORKSPACES,
} from '../../testing/workspaces.js';

const refusal = (reason: string) => expect.objectContaining({ reason });

describe('Workspace members /api/v1/console/workspaces/:workspaceId/members (R17–R21, R32, KTD17)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let priya: SignedIn;
  let alex: SignedIn;
  let housing: string;

  const members = (path = '') => `${WORKSPACES}/${housing}/members${path}`;
  const as = (token: string) => ({
    list: (query = '') => t.http().get(members(query)).set('Authorization', `Bearer ${token}`),
    add: (body: object) => t.http().post(members()).set('Authorization', `Bearer ${token}`).send(body),
    change: (principalId: string, role: string) =>
      t
        .http()
        .put(members(`/${principalId}`))
        .set('Authorization', `Bearer ${token}`)
        .send({ role }),
    remove: (principalId: string) =>
      t
        .http()
        .delete(members(`/${principalId}`))
        .set('Authorization', `Bearer ${token}`),
    leave: () => t.http().post(members('/leave')).set('Authorization', `Bearer ${token}`),
  });
  const history = (principalId: string) =>
    t.database.db
      .select()
      .from(roleAssignmentEvents)
      .where(and(eq(roleAssignmentEvents.subjectPrincipalId, principalId), eq(roleAssignmentEvents.objectId, housing)))
      .orderBy(roleAssignmentEvents.id);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'idir-members-admin' });
    [priya, alex] = await Promise.all([
      signInStaff(t, 'idir-members-priya', 'Priya Sharma'),
      signInStaff(t, 'idir-members-alex', 'Alex Chen'),
    ]);
    housing = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should add Alex as a viewer by default and list Alex as viewer, synced, without the platform admin (R19, R20)', async () => {
    const added = await as(priya.token).add({ principalId: alex.principalId });
    expect([added.status, added.body]).toEqual([
      201,
      {
        changed: true,
        member: expect.objectContaining({ principalId: alex.principalId, role: 'viewer', pending: null }),
      },
    ]);
    expect(t.authz.has(roleTuple('workspace-viewer', alex.principalId, housing))).toBe(true);

    const list = await as(alex.token).list();
    expect(list.status).toBe(200);
    expect(list.body).toEqual({
      items: [
        {
          principalId: alex.principalId,
          displayName: 'Alex Chen',
          email: 'idir-members-alex@example.com',
          role: 'viewer',
          pending: null,
        },
        expect.objectContaining({ principalId: priya.principalId, role: 'admin', pending: null }),
      ],
      total: 2,
      limit: 20,
      offset: 0,
      readOnly: false,
    });
    expect((await as(priya.token).list('?sort=role&q=priya')).body.items).toEqual([
      expect.objectContaining({ principalId: priya.principalId }),
    ]);
  });

  it('Should answer 409 already-member when adding a member again, whatever the role', async () => {
    await grantMember(t, housing, alex.principalId, 'workspace-viewer');
    const again = await as(priya.token).add({ principalId: alex.principalId, role: 'editor' });
    expect([again.status, again.body]).toEqual([409, refusal('already-member')]);
    expect(await history(alex.principalId)).toHaveLength(1);
  });

  it('Should refuse adding someone who never signed in to the console with 409 not-console-principal (R20)', async () => {
    const resident = await t.signInResident({ sub: 'resident-members' });
    const res = await as(priya.token).add({ principalId: resident.principalId, role: 'viewer' });
    expect([res.status, res.body]).toEqual([409, refusal('not-console-principal')]);
  });

  it('Should change Alex from viewer to editor as one change, pushed once (R17)', async () => {
    await grantMember(t, housing, alex.principalId, 'workspace-viewer');
    const writes = t.authz.calls.filter(({ operation }) => operation === 'write').length;

    const res = await as(priya.token).change(alex.principalId, 'editor');
    expect([res.status, res.body.changed, res.body.member.role]).toEqual([200, true, 'editor']);
    expect(t.authz.calls.filter(({ operation }) => operation === 'write')).toHaveLength(writes + 1);
    expect(t.authz.has(roleTuple('workspace-viewer', alex.principalId, housing))).toBe(false);
    expect(t.authz.has(roleTuple('workspace-editor', alex.principalId, housing))).toBe(true);
    // The change records the old role's revoke and the new role's grant, both applied with the one push (U3).
    expect((await history(alex.principalId)).slice(1).map(({ action, relation }) => [action, relation])).toEqual([
      ['revoke', 'viewer'],
      ['grant', 'editor'],
    ]);
    expect((await as(priya.token).change(alex.principalId, 'editor')).body).toMatchObject({ changed: false });
    expect((await as(priya.token).change(admin.principalId, 'editor')).status).toBe(404);
  });

  it('Should refuse the sole admin demoting herself, leaving, or being removed by a platform admin (AE3, R21)', async () => {
    const responses = [
      await as(priya.token).change(priya.principalId, 'editor'),
      await as(priya.token).leave(),
      await as(admin.token).remove(priya.principalId),
    ];
    expect(responses.map((res) => [res.status, res.body])).toEqual(responses.map(() => [409, refusal('last-admin')]));
    expect(await history(priya.principalId)).toHaveLength(1);
  });

  it('Should let one of two admins leave, recorded as a revoke by that person (R32)', async () => {
    await grantMember(t, housing, alex.principalId, 'workspace-admin');
    const left = await as(alex.token).leave();
    expect([left.status, left.body]).toEqual([200, { changed: true, member: null }]);
    expect((await history(alex.principalId)).at(-1)).toMatchObject({
      action: 'revoke',
      relation: 'admin',
      status: 'applied',
      actorKind: 'principal',
      actorPrincipalId: alex.principalId,
    });
    expect((await as(alex.token).list()).body).toEqual(refusal('workspace-not-member'));
    expect((await as(admin.token).leave()).status).toBe(404);
  });

  it('Should let the admin remove a member, and the platform admin too', async () => {
    const taylor = await signInStaff(t, 'idir-members-taylor', 'Taylor Wong');
    await grantMember(t, housing, alex.principalId, 'workspace-editor');
    await grantMember(t, housing, taylor.principalId, 'workspace-viewer');
    const removed = [await as(priya.token).remove(alex.principalId), await as(admin.token).remove(taylor.principalId)];
    expect(removed.map((res) => [res.status, res.body])).toEqual(
      removed.map(() => [200, { changed: true, member: null }]),
    );
    expect((await as(priya.token).list()).body.total).toBe(1);
    expect((await as(priya.token).remove(alex.principalId)).status).toBe(404);
  });

  it('Should refuse a viewer with workspace-role-insufficient and another workspace’s admin with workspace-not-member', async () => {
    const taylor = await signInStaff(t, 'idir-members-taylor', 'Taylor Wong');
    await grantMember(t, housing, alex.principalId, 'workspace-viewer');
    await createWorkspace(t, admin.token, 'Parks Permits', taylor.principalId);
    const viewer = await as(alex.token).add({ principalId: taylor.principalId });
    const other = await as(taylor.token).add({ principalId: taylor.principalId, role: 'admin' });
    expect([viewer.status, viewer.body]).toEqual([403, refusal('workspace-role-insufficient')]);
    expect([other.status, other.body]).toEqual([403, refusal('workspace-not-member')]);
    expect((await as(taylor.token).list()).status).toBe(403);
  });

  it('Should list an add as access pending and a removal as removal pending while OpenFGA fails (AE6, AE8, R4)', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const taylor = await signInStaff(t, 'idir-members-taylor', 'Taylor Wong');
    await grantMember(t, housing, taylor.principalId, 'workspace-viewer');
    t.authz.queueWrites('refused', 'refused');

    const added = await as(priya.token).add({ principalId: alex.principalId });
    expect([added.status, added.body]).toEqual([
      201,
      { changed: true, member: expect.objectContaining({ role: 'viewer', pending: 'access' }) },
    ]);
    const removed = await as(priya.token).remove(taylor.principalId);
    expect([removed.status, removed.body]).toEqual([
      200,
      { changed: true, member: expect.objectContaining({ role: 'viewer', pending: 'removal' }) },
    ]);

    const list = await as(priya.token).list();
    expect(
      list.body.items.map(({ displayName, pending }: { displayName: string; pending: string }) => [
        displayName,
        pending,
      ]),
    ).toEqual([
      ['Alex Chen', 'access'],
      ['Priya Sharma', null],
      ['Taylor Wong', 'removal'],
    ]);
    expect((await as(alex.token).list()).status).toBe(403);
    expect((await as(taylor.token).list()).status).toBe(200);
  });

  it('Should refuse an admin whose own removal is pending on every change and on people search (R4, KTD13)', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const taylor = await signInStaff(t, 'idir-members-taylor', 'Taylor Wong');
    await grantMember(t, housing, alex.principalId, 'workspace-admin');
    t.authz.queueWrites('refused');
    await as(priya.token).remove(alex.principalId);
    const [row] = await t.database.db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.principalId, alex.principalId));
    expect(row).toMatchObject({ state: 'revoked', sync: 'pending' });

    const responses = [
      await as(alex.token).add({ principalId: taylor.principalId }),
      await as(alex.token).change(priya.principalId, 'viewer'),
      await as(alex.token).remove(priya.principalId),
      await t.http().post(members('/people')).set('Authorization', `Bearer ${alex.token}`).send({ query: 'taylor' }),
    ];
    expect(responses.map((res) => [res.status, res.body])).toEqual(
      responses.map(() => [403, refusal('workspace-role-insufficient')]),
    );
    expect((await as(alex.token).list()).status).toBe(200);
  });

  it('Should let a platform admin read an archived workspace’s members read-only, and refuse changes', async () => {
    await t.http().post(`${WORKSPACES}/${housing}/archive`).set('Authorization', `Bearer ${admin.token}`);
    const list = await as(admin.token).list();
    expect([list.status, list.body.readOnly, list.body.total]).toEqual([200, true, 1]);
    const add = await as(admin.token).add({ principalId: alex.principalId });
    expect([add.status, add.body]).toEqual([403, refusal('workspace-archived')]);
  });
});
