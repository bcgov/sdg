import { Logger } from '@nestjs/common';
import {
  identities,
  principals,
  roleAssignmentEvents,
  workspaceMembers,
  workspaces,
  type WorkspaceRole,
} from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { RoleAssignmentsService, type RoleActor, type RoleChange } from './role-assignments.service.js';
import { roleTuple, workspaceRoleOf, type WorkspaceRoleName } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const PRIYA = '0b0e6a6e-0000-4000-8000-0000000000a1';
const ALEX = '0b0e6a6e-0000-4000-8000-0000000000a2';
const TAYLOR = '0b0e6a6e-0000-4000-8000-0000000000a3';
const ROOT = '0b0e6a6e-0000-4000-8000-0000000000a4';
const W = '7c1e0000-0000-4000-8000-000000000001';
const PEOPLE: Record<string, string> = { [PRIYA]: 'Priya', [ALEX]: 'Alex', [TAYLOR]: 'Taylor', [ROOT]: 'Root Admin' };

const as = (principalId: string): RoleActor => ({ kind: 'principal', principalId, name: PEOPLE[principalId] ?? '' });
const change = (role: WorkspaceRoleName, principalId: string, actor: string): RoleChange => ({
  role,
  principalId,
  objectId: W,
  actor: as(actor),
});

// Workspace roles: the tables decide, OpenFGA follows (KTD2–KTD5, R4, R17, R21).
describe('RoleAssignmentsService workspace roles', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let service: RoleAssignmentsService;

  const members = () => database.db.select().from(workspaceMembers);
  const history = () => database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);
  const canView = (principalId: string) =>
    fga.check({ user: `user:${principalId}`, relation: 'can_view', object: `workspace:${W}` });
  const seed = async (principalId: string, role: WorkspaceRole, state: 'active' | 'revoked' = 'active') => {
    await database.db
      .insert(workspaceMembers)
      .values({ workspaceId: W, principalId, role, state, sync: state === 'active' ? 'synced' : 'pending' });
    fga.add(roleTuple(workspaceRoleOf(role), principalId, W));
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db
      .insert(principals)
      .values(Object.entries(PEOPLE).map(([id, displayName]) => ({ id, displayName })));
    const now = new Date();
    await database.db
      .insert(identities)
      .values(
        Object.keys(PEOPLE).map((id) => ({ principalId: id, issuer: 'idir', subject: id, consoleSignedInAt: now })),
      );
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    fga = new FakeAuthzClient();
    service = new RoleAssignmentsService(database.db, fga);
    await database.db.insert(workspaces).values({ id: W, name: 'Housing Supports', createdByPrincipalId: ROOT });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await database.db.delete(roleAssignmentEvents);
    await database.db.delete(workspaceMembers);
    await database.db.delete(workspaces);
  });

  it('Should change editor to viewer in one push, recording the revoke and the grant, and settle the row synced', async () => {
    await seed(PRIYA, 'admin');
    await seed(ALEX, 'editor');

    const result = await service.grant(change('workspace-viewer', ALEX, PRIYA));

    expect(result).toMatchObject({
      outcome: 'changed',
      event: { action: 'grant', relation: 'viewer', status: 'applied' },
    });
    expect(fga.calls.filter(({ operation }) => operation === 'write')).toEqual([
      {
        operation: 'write',
        argument: {
          writes: [roleTuple('workspace-viewer', ALEX, W)],
          deletes: [roleTuple('workspace-admin', ALEX, W), roleTuple('workspace-editor', ALEX, W)],
        },
      },
    ]);
    expect(await history()).toMatchObject([
      { action: 'revoke', relation: 'editor', objectType: 'workspace', objectId: W, status: 'applied' },
      { action: 'grant', relation: 'viewer', objectType: 'workspace', objectId: W, status: 'applied' },
    ]);
    expect(await members()).toContainEqual(
      expect.objectContaining({ principalId: ALEX, role: 'viewer', sync: 'synced' }),
    );
    expect(await service.grant(change('workspace-viewer', ALEX, PRIYA))).toEqual({ outcome: 'unchanged' });
  });

  it('Should save a grant as access pending when OpenFGA is down, and keep refusing them (AE6)', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await seed(PRIYA, 'admin');
    fga.available = false;

    const result = await service.grant(change('workspace-viewer', ALEX, PRIYA));

    expect(result).toMatchObject({ outcome: 'pending', event: { action: 'grant', status: 'unconfirmed' } });
    expect(await members()).toContainEqual(
      expect.objectContaining({ principalId: ALEX, role: 'viewer', state: 'active', sync: 'pending' }),
    );
    expect(await history()).toMatchObject([{ action: 'grant', status: 'pending' }]);
    fga.available = true;
    expect(await canView(ALEX)).toBe('denied');
  });

  it('Should record a push that never reached OpenFGA as failed history, the grant saved and pending (AE6)', async () => {
    await seed(PRIYA, 'admin');
    vi.spyOn(fga, 'write').mockResolvedValueOnce('unavailable');

    const result = await service.grant(change('workspace-viewer', ALEX, PRIYA));

    expect(result).toMatchObject({ outcome: 'pending', event: { status: 'unconfirmed' } });
    expect(await history()).toMatchObject([{ action: 'grant', status: 'failed', settledAt: expect.any(Date) }]);
    expect(await members()).toContainEqual(expect.objectContaining({ principalId: ALEX, sync: 'pending' }));
    expect(await canView(ALEX)).toBe('denied');
  });

  it('Should keep a removal pending when OpenFGA is down, the member still admitted until it lands (AE8)', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await seed(PRIYA, 'admin');
    await seed(TAYLOR, 'viewer');
    fga.available = false;

    expect(await service.revoke(change('workspace-viewer', TAYLOR, PRIYA))).toMatchObject({ outcome: 'pending' });
    expect(await members()).toContainEqual(
      expect.objectContaining({ principalId: TAYLOR, role: 'viewer', state: 'revoked', sync: 'pending' }),
    );
    fga.available = true;
    expect(await canView(TAYLOR)).toBe('allowed');
  });

  it('Should delete a removed member’s row once OpenFGA confirms the removal', async () => {
    await seed(PRIYA, 'admin');
    await seed(TAYLOR, 'viewer');

    expect(await service.revoke(change('workspace-viewer', TAYLOR, PRIYA))).toMatchObject({ outcome: 'changed' });
    expect((await members()).map(({ principalId }) => principalId)).toEqual([PRIYA]);
    expect(await canView(TAYLOR)).toBe('denied');
  });

  it('Should refuse demoting, leaving or removing the sole active admin, whoever asks (AE3, R21)', async () => {
    await seed(PRIYA, 'admin');
    await seed(ALEX, 'viewer');
    fga.add(roleTuple('console-admin', ROOT));

    const lastAdmin = { outcome: 'refused', reason: 'last-admin' };
    expect(await service.grant(change('workspace-editor', PRIYA, PRIYA))).toEqual(lastAdmin);
    expect(await service.revoke(change('workspace-admin', PRIYA, PRIYA))).toEqual(lastAdmin);
    expect(await service.revoke(change('workspace-admin', PRIYA, ROOT))).toEqual(lastAdmin);
    expect(fga.calls.filter(({ operation }) => operation === 'write')).toEqual([]);
    expect(await history()).toEqual([]);
  });

  it('Should not count a second admin whose removal is pending toward the admin total (AE3)', async () => {
    await seed(PRIYA, 'admin');
    await seed(TAYLOR, 'admin', 'revoked');

    expect(await service.revoke(change('workspace-admin', PRIYA, PRIYA))).toEqual({
      outcome: 'refused',
      reason: 'last-admin',
    });
  });

  it('Should let a member leave, and a console admin manage a workspace they are not a member of (R19, R32)', async () => {
    await seed(PRIYA, 'admin');
    await seed(ALEX, 'viewer');
    fga.add(roleTuple('console-admin', ROOT));

    expect(await service.revoke(change('workspace-viewer', ALEX, ALEX))).toMatchObject({ outcome: 'changed' });
    expect(await service.grant(change('workspace-editor', TAYLOR, ROOT))).toMatchObject({ outcome: 'changed' });
  });

  it('Should refuse an actor whose own admin row is pending removal, though OpenFGA still admits them (R4)', async () => {
    await seed(PRIYA, 'admin');
    await seed(TAYLOR, 'admin', 'revoked');

    expect(await service.grant(change('workspace-viewer', ALEX, TAYLOR))).toEqual({
      outcome: 'refused',
      reason: 'actor-role-required',
    });
    expect(await service.grant(change('workspace-viewer', ALEX, ALEX))).toEqual({
      outcome: 'refused',
      reason: 'actor-role-required',
    });
    expect(await history()).toEqual([]);
  });

  it('Should answer unchanged to removing a role the member does not hold', async () => {
    await seed(PRIYA, 'admin');
    await seed(ALEX, 'viewer');

    expect(await service.revoke(change('workspace-editor', ALEX, PRIYA))).toEqual({ outcome: 'unchanged' });
    expect(await service.revoke(change('workspace-viewer', TAYLOR, PRIYA))).toEqual({ outcome: 'unchanged' });
  });
});
