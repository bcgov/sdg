import { Logger } from '@nestjs/common';
import { workspaceEvents, workspaceMembers } from '@repo/database';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { roleTuple } from '../authz/roles.js';
import { archivedTuple, platformTuple } from '../authz/sync-workspace.js';
import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { createWorkspace, resetWorkspaces, setSelfService, signInStaff, WORKSPACES } from '../testing/workspaces.js';

const refusal = (reason: string) => expect.objectContaining({ reason });

describe('Workspaces /api/v1/console/workspaces (R13–R16, R26, KTD17)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let priya: SignedIn;

  const call = (method: 'get' | 'post' | 'patch', path: string, token = admin.token) =>
    t.http()[method](`${WORKSPACES}${path}`).set('Authorization', `Bearer ${token}`);
  const create = (body: object, token = admin.token) => call('post', '', token).send(body);
  const edit = (id: string, body: object, token = admin.token) => call('patch', `/${id}`, token).send(body);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'idir-platform-admin' });
    priya = await signInStaff(t, 'idir-priya', 'Priya Sharma');
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should create an active workspace with its created event, naming Priya its first admin (F2, R14)', async () => {
    const res = await create({
      name: ' Housing Supports ',
      description: 'Rent help',
      firstAdminPrincipalId: priya.principalId,
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      firstAdminAccess: 'applied',
      workspace: expect.objectContaining({
        name: 'Housing Supports',
        description: 'Rent help',
        status: 'active',
        sync: 'synced',
        readOnly: false,
        admins: [{ principalId: priya.principalId, displayName: 'Priya Sharma' }],
        memberCount: 1,
        createdBy: { principalId: admin.principalId, displayName: expect.any(String) },
      }),
    });
    const { id } = res.body.workspace;
    expect(t.authz.has(roleTuple('workspace-admin', priya.principalId, id))).toBe(true);
    expect(t.authz.has(platformTuple(id))).toBe(true);
    const events = await t.database.db.select().from(workspaceEvents).where(eq(workspaceEvents.workspaceId, id));
    expect(events).toEqual([
      expect.objectContaining({ kind: 'created', actorPrincipalId: admin.principalId, after: 'Housing Supports' }),
    ]);
  });

  it('Should answer 409 with a name field error for a name in use, ignoring case, on create and on rename (R14)', async () => {
    await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    const parks = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);

    const created = await create({ name: 'housing supports', firstAdminPrincipalId: priya.principalId });
    const renamed = await edit(parks, { name: 'HOUSING SUPPORTS' });
    for (const res of [created, renamed]) {
      expect([res.status, res.body]).toEqual([
        409,
        expect.objectContaining({ reason: 'name-taken', fields: { name: expect.any(String) } }),
      ]);
    }
    expect((await call('get', '')).body.total).toBe(2);
  });

  it('Should refuse a first admin who never signed in to the console with 409 not-console-principal, creating nothing', async () => {
    const resident = await t.signInResident({ sub: 'resident-not-console' });
    const res = await create({ name: 'Small Business Grants', firstAdminPrincipalId: resident.principalId });
    expect([res.status, res.body]).toEqual([409, refusal('not-console-principal')]);
    expect((await call('get', '')).body.total).toBe(0);
    expect(await t.database.db.$count(workspaceEvents)).toBe(0);
  });

  it('Should refuse staff creating a workspace with 403 platform-admin-required (R14)', async () => {
    const res = await create({ name: 'Staff Made', firstAdminPrincipalId: priya.principalId }, priya.token);
    expect([res.status, res.body]).toEqual([403, refusal('platform-admin-required')]);
  });

  it('Should let the workspace admin rename it and change its description, recording an event for each (R16, R27)', async () => {
    const id = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    const res = await edit(id, { name: 'Housing Help', description: '' }, priya.token);
    expect([res.status, res.body.name, res.body.description]).toEqual([200, 'Housing Help', null]);
    const events = await t.database.db.select().from(workspaceEvents).where(eq(workspaceEvents.workspaceId, id));
    expect(events.map(({ kind, before, after }) => [kind, before, after])).toEqual([
      ['created', null, 'Housing Supports'],
      ['renamed', 'Housing Supports', 'Housing Help'],
      ['description-changed', 'About Housing Supports', null],
    ]);
    expect((await edit(id, {}, priya.token)).status).toBe(400);
  });

  it('Should archive read-only and restore (AE4, R15): events, the archived tuple, edits refused until restored', async () => {
    const id = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);

    const archived = await call('post', `/${id}/archive`);
    expect([archived.status, archived.body.status, archived.body.sync]).toEqual([200, 'archived', 'synced']);
    expect(t.authz.has(archivedTuple(id))).toBe(true);
    const detail = await call('get', `/${id}`);
    expect([detail.status, detail.body.readOnly]).toEqual([200, true]);
    const activity = await call('get', `/${id}/activity`);
    expect(activity.status).toBe(200);
    const edits = await Promise.all([admin.token, priya.token].map((token) => edit(id, { name: 'Parks' }, token)));
    expect(edits.map((res) => [res.status, res.body])).toEqual(edits.map(() => [403, refusal('workspace-archived')]));

    const restored = await call('post', `/${id}/restore`);
    expect([restored.status, restored.body.status, restored.body.readOnly]).toEqual([200, 'active', false]);
    expect(t.authz.has(archivedTuple(id))).toBe(false);
    expect((await edit(id, { name: 'Parks' }, priya.token)).status).toBe(200);
    const kinds = await t.database.db
      .select({ kind: workspaceEvents.kind })
      .from(workspaceEvents)
      .where(eq(workspaceEvents.workspaceId, id));
    expect(kinds.map(({ kind }) => kind)).toEqual(['created', 'archived', 'restored', 'renamed']);
  });

  it('Should leave an archive sync = pending when OpenFGA fails, and say so in the detail and the list (R4, KTD7)', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const id = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);
    t.authz.queueWrites('refused');

    const archived = await call('post', `/${id}/archive`);
    expect([archived.status, archived.body.status, archived.body.sync]).toEqual([200, 'archived', 'pending']);
    expect(t.authz.has(archivedTuple(id))).toBe(false);
    expect((await call('get', `/${id}`)).body).toMatchObject({ status: 'archived', sync: 'pending' });
    expect((await call('get', '')).body.items).toEqual([expect.objectContaining({ id, sync: 'pending' })]);
  });

  it('Should list every workspace with admins, member count and status, by name, filtered and searched (R26)', async () => {
    const alex = await signInStaff(t, 'idir-alex', 'Alex Chen');
    const parks = await createWorkspace(t, admin.token, 'Parks Permits', priya.principalId);
    const housing = await createWorkspace(t, admin.token, 'housing Supports', alex.principalId);
    await call('post', `/${parks}/archive`);

    const all = await call('get', '');
    expect(all.body).toMatchObject({ total: 2, limit: 20, offset: 0 });
    expect(all.body.items.map((item: { id: string; status: string }) => [item.id, item.status])).toEqual([
      [housing, 'active'],
      [parks, 'archived'],
    ]);
    expect(all.body.items[0]).toMatchObject({ memberCount: 1, admins: [{ displayName: 'Alex Chen' }] });
    expect((await call('get', '?status=archived')).body.items.map((i: { id: string }) => i.id)).toEqual([parks]);
    expect((await call('get', '?q=HOUSING')).body.items.map((i: { id: string }) => i.id)).toEqual([housing]);
    expect((await call('get', '?limit=1&offset=5')).body).toMatchObject({ offset: 1, items: [{ id: parks }] });
    expect((await call('get', '?status=gone')).status).toBe(400);
  });

  it("Should keep a workspace's members out of another workspace (R18): 403 workspace-not-member", async () => {
    const alex = await signInStaff(t, 'idir-alex', 'Alex Chen');
    await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    const parks = await createWorkspace(t, admin.token, 'Parks Permits', alex.principalId);
    for (const res of [
      await edit(parks, { name: 'Mine now' }, priya.token),
      await call('get', `/${parks}`, priya.token),
    ]) {
      expect([res.status, res.body]).toEqual([403, refusal('workspace-not-member')]);
    }
  });

  it('Should refuse a workspace admin on every workspace route with console-closed while self_service is off (AE1)', async () => {
    const id = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    await setSelfService(t, false);
    const responses = await Promise.all([
      call('get', `/${id}`, priya.token),
      edit(id, { name: 'Closed' }, priya.token),
      t.http().get('/api/v1/console/me/workspaces').set('Authorization', `Bearer ${priya.token}`),
    ]);
    expect(responses.map((res) => [res.status, res.body])).toEqual(
      responses.map(() => [403, refusal('console-closed')]),
    );
  });

  it('Should refuse an admin whose own removal is pending with workspace-role-insufficient on Edit details (R4, KTD13)', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const alex = await signInStaff(t, 'idir-alex', 'Alex Chen');
    const id = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    await t.roles.grant({
      role: 'workspace-admin',
      principalId: alex.principalId,
      objectId: id,
      actor: { kind: 'system' },
    });
    t.authz.queueWrites('refused');
    await t.roles.revoke({
      role: 'workspace-admin',
      principalId: alex.principalId,
      objectId: id,
      actor: { kind: 'system' },
    });
    const [row] = await t.database.db
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.principalId, alex.principalId));
    expect(row).toMatchObject({ state: 'revoked', sync: 'pending' });

    const res = await edit(id, { name: 'Still mine' }, alex.token);
    expect([res.status, res.body]).toEqual([403, refusal('workspace-role-insufficient')]);
    expect((await call('get', `/${id}`, alex.token)).status).toBe(200);
  });
});
