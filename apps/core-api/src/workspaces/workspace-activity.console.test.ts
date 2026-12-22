import { roleAssignmentEvents, workspaceEvents } from '@repo/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { createWorkspace, resetWorkspaces, signInStaff, WORKSPACES } from '../testing/workspaces.js';

interface Item {
  source: 'workspace' | 'role';
  cursor: string;
  event: { kind?: string; action?: string; role?: string; status?: string; reason?: string | null };
}

const label = ({ source, event }: Item) => (source === 'workspace' ? event.kind : `${event.action} ${event.role}`);

describe('Workspace Activity /api/v1/console/workspaces/:workspaceId/activity (R28)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let workspaceId: string;
  let alexId: string;

  const activity = (query = '', id = workspaceId) =>
    t.http().get(`${WORKSPACES}/${id}/activity${query}`).set('Authorization', `Bearer ${admin.token}`);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await resetWorkspaces(t);
    admin = await t.signInConsoleAdmin({ sub: 'idir-activity-admin' });
    const [priya, alex] = await Promise.all([
      signInStaff(t, 'idir-activity-priya'),
      signInStaff(t, 'idir-activity-alex'),
    ]);
    alexId = alex.principalId;
    workspaceId = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    const rename = { name: 'Housing Help' };
    await t.http().patch(`${WORKSPACES}/${workspaceId}`).set('Authorization', `Bearer ${admin.token}`).send(rename);
    await t.roles.grant({
      role: 'workspace-editor',
      principalId: alex.principalId,
      objectId: workspaceId,
      actor: { kind: 'system' },
    });
  });

  it('Should interleave workspace events and role changes newest first, and page with before and after', async () => {
    const all = await activity();
    expect(all.status).toBe(200);
    expect(all.body.items.map(label)).toEqual([
      'grant workspace-editor',
      'renamed',
      'grant workspace-admin',
      'created',
    ]);
    expect([all.body.older, all.body.newer]).toEqual([null, null]);

    const first = await activity('?limit=2');
    expect(first.body.items.map(label)).toEqual(['grant workspace-editor', 'renamed']);
    expect(first.body.newer).toBeNull();
    const second = await activity(`?limit=2&before=${first.body.older}`);
    expect(second.body.items.map(label)).toEqual(['grant workspace-admin', 'created']);
    expect(second.body.older).toBeNull();
    const back = await activity(`?limit=2&after=${second.body.newer}`);
    expect(back.body.items.map(label)).toEqual(['grant workspace-editor', 'renamed']);
  });

  it('Should show a failed role change as unconfirmed and hide an abandoned one', async () => {
    const onWorkspace = { subjectPrincipalId: alexId, objectType: 'workspace', objectId: workspaceId } as const;
    await t.database.db.insert(roleAssignmentEvents).values([
      { ...onWorkspace, relation: 'viewer', action: 'grant', status: 'failed', actorKind: 'system' },
      { ...onWorkspace, relation: 'editor', action: 'revoke', status: 'abandoned', actorKind: 'system' },
    ]);

    const all = await activity();
    expect(all.body.items.map(label)).toEqual([
      'grant workspace-viewer',
      'grant workspace-editor',
      'renamed',
      'grant workspace-admin',
      'created',
    ]);
    expect(all.body.items[0].event.status).toBe('unconfirmed');
    const first = await activity('?limit=1');
    expect(first.body.newer).toBeNull();
    const back = await activity(`?limit=1&after=${all.body.items[1].cursor}`);
    expect(back.body.items.map(label)).toEqual(['grant workspace-viewer']);
    expect([back.body.older, back.body.newer]).toEqual([back.body.items[0].cursor, null]);
  });

  it('Should give a sync-repaired event the sync job as its reason, as on its history rows, and others none', async () => {
    await t.database.db.insert(workspaceEvents).values({
      workspaceId,
      kind: 'sync-repaired',
      actorKind: 'system',
      before: null,
      after: `workspace:${workspaceId}#platform@platform:sdg`,
    });

    const all = await activity();
    const reasons = all.body.items
      .filter((item: Item) => item.source === 'workspace')
      .map((item: Item) => [item.event.kind, item.event.reason]);
    expect(reasons).toEqual([
      ['sync-repaired', 'authz-reconcile --repair'],
      ['renamed', null],
      ['created', null],
    ]);
  });

  it('Should answer 400 to a malformed cursor or both cursors, and 404 for no such workspace', async () => {
    expect((await activity('?before=bm9wZQ')).status).toBe(400);
    expect((await activity('?before=a&after=b')).status).toBe(400);
    expect((await activity('', '00000000-0000-4000-8000-0000000000ff')).status).toBe(404);
  });
});
