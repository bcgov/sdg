import { authzCutover, identities, principalRoles, principals, roleAssignmentEvents } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { RoleAssignmentsService, type RoleActor } from './role-assignments.service.js';
import { roleTuple } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000001a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000001b';

const ADA_ACTOR: RoleActor = { kind: 'principal', principalId: ADA, name: 'Ada Admin' };
const BOB_ACTOR: RoleActor = { kind: 'principal', principalId: BOB, name: 'Bob Admin' };

// The console admin rules (R8) hold the same whether OpenFGA (before cutover) or the tables (after) say who is admin.
describe.each([
  ['before cutover', false],
  ['after cutover', true],
])('RoleAssignmentsService console admin rules (R8), %s', (_, cutOver) => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let service: RoleAssignmentsService;

  const rows = () => database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);
  const writes = () => fga.calls.filter(({ operation }) => operation === 'write');
  /** Existing admins: OpenFGA's tuples, and after cutover their synced rows too (as `authz-copy` leaves them). */
  const seedAdmins = async (...ids: string[]) => {
    for (const id of ids) fga.add(roleTuple('console-admin', id));
    if (!cutOver) return;
    await database.db
      .insert(principalRoles)
      .values(ids.map((principalId) => ({ principalId, role: 'console-admin' as const, sync: 'synced' as const })))
      .onConflictDoNothing();
  };

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(principals).values([
      { id: ADA, displayName: 'Ada Admin' },
      { id: BOB, displayName: 'Bob Admin' },
    ]);
    const now = new Date();
    await database.db.insert(identities).values([
      { principalId: ADA, issuer: 'idir', subject: 'ada', consoleSignedInAt: now },
      { principalId: BOB, issuer: 'idir', subject: 'bob', consoleSignedInAt: now },
    ]);
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    fga = new FakeAuthzClient();
    service = new RoleAssignmentsService(database.db, fga);
    if (cutOver) await database.db.insert(authzCutover).values({ role: 'console-admin', holderCount: 1 });
    await seedAdmins(ADA);
  });

  afterEach(async () => {
    await Promise.all([
      database.db.delete(roleAssignmentEvents),
      database.db.delete(principalRoles),
      database.db.delete(authzCutover),
    ]);
  });

  it('Should refuse revoking your own admin before reading anything', async () => {
    await seedAdmins(BOB);

    expect(await service.revoke({ role: 'console-admin', principalId: ADA, actor: ADA_ACTOR, reason: 'x' })).toEqual({
      outcome: 'refused',
      reason: 'self-revoke',
    });
    expect(fga.calls).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it('Should refuse revoking the last admin, writing nothing', async () => {
    expect(await service.revoke({ role: 'console-admin', principalId: ADA, actor: BOB_ACTOR, reason: 'x' })).toEqual({
      outcome: 'refused',
      reason: 'last-admin',
    });
    expect(writes()).toEqual([]);
    expect(await rows()).toEqual([]);
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
  });

  it('Should save an active synced row, write the tuple and settle the history applied when granting', async () => {
    const result = await service.grant({
      role: 'console-admin',
      principalId: BOB,
      actor: ADA_ACTOR,
      reason: 'on call',
    });

    expect(result).toMatchObject({ outcome: 'changed', event: { status: 'applied' } });
    expect(await rows()).toMatchObject([{ action: 'grant', status: 'applied', settledAt: expect.any(Date) }]);
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(true);
    expect(await database.db.select().from(principalRoles)).toContainEqual(
      expect.objectContaining({ principalId: BOB, role: 'console-admin', state: 'active', sync: 'synced' }),
    );
    expect(await service.holders('console-admin')).toEqual({
      status: 'ok',
      principalIds: expect.arrayContaining([ADA, BOB]),
    });
  });

  it('Should refuse an admin whose own removal is pending, though OpenFGA still admits them (R4)', async () => {
    await seedAdmins(BOB);
    await database.db
      .insert(principalRoles)
      .values({ principalId: BOB, role: 'console-admin', state: 'revoked' })
      .onConflictDoUpdate({
        target: [principalRoles.principalId, principalRoles.role],
        set: { state: 'revoked', sync: 'pending' },
      });

    expect(await service.grant({ role: 'console-admin', principalId: BOB, actor: BOB_ACTOR, reason: 'x' })).toEqual({
      outcome: 'refused',
      reason: 'actor-role-required',
    });
    expect(await rows()).toEqual([]);
  });

  it('Should record the reason with a grant and with a revoke', async () => {
    const granted = await service.grant({
      role: 'console-admin',
      principalId: BOB,
      actor: ADA_ACTOR,
      reason: 'on call',
    });
    const revoked = await service.revoke({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'done' });

    expect(granted).toMatchObject({ outcome: 'changed', event: { action: 'grant', reason: 'on call' } });
    expect(revoked).toMatchObject({ outcome: 'changed', event: { action: 'revoke', reason: 'done' } });
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
  });

  it('Should answer in-progress while another console admin change is in flight', async () => {
    await database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: ADA,
      relation: 'admin',
      objectType: 'console',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
    });

    expect(await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' })).toEqual({
      outcome: 'in-progress',
    });
    expect(fga.calls).toEqual([]);
  });
});
