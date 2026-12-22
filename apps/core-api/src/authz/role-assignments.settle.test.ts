import { Logger } from '@nestjs/common';
import { identities, principalRoles, principals, roleAssignmentEvents } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { RoleAssignmentsService, type RoleActor } from './role-assignments.service.js';
import { roleTuple } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';
const RESIDENT = '0b0e6a6e-0000-4000-8000-0000000000c0';

const ADA_ACTOR: RoleActor = { kind: 'principal', principalId: ADA, name: 'Ada Admin' };
const SYSTEM: RoleActor = { kind: 'system' };
const STALE = () => new Date(Date.now() - 60_000);

// Stale pending rows (older than 30 s) are settled from what OpenFGA holds before a new change decides (KTD8).
describe('RoleAssignmentsService settling stale rows', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let service: RoleAssignmentsService;

  const rows = () => database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(principals).values([
      { id: ADA, displayName: 'Ada Admin' },
      { id: BOB, displayName: 'Bob Admin' },
      { id: RESIDENT, displayName: 'Rita Resident' },
    ]);
    const now = new Date();
    await database.db.insert(identities).values([
      { principalId: ADA, issuer: 'idir', subject: 'ada', consoleSignedInAt: now },
      { principalId: BOB, issuer: 'idir', subject: 'bob', consoleSignedInAt: now },
      { principalId: RESIDENT, issuer: 'bcsc', subject: 'rita', portalSignedInAt: now },
    ]);
  });

  afterAll(() => database.close());

  beforeEach(() => {
    fga = new FakeAuthzClient();
    service = new RoleAssignmentsService(database.db, fga);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([database.db.delete(roleAssignmentEvents), database.db.delete(principalRoles)]);
  });

  it('Should mark the history failed and answer pending when the write never reached OpenFGA', async () => {
    fga.add(roleTuple('console-admin', ADA));
    vi.spyOn(fga, 'write').mockResolvedValueOnce('unavailable');

    const result = await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

    expect(result).toMatchObject({ outcome: 'pending', event: { status: 'unconfirmed' } });
    expect(await rows()).toMatchObject([{ status: 'failed', settledAt: expect.any(Date) }]);
  });

  it.each(['grant', 'revoke'] as const)(
    'Should leave a %s’s history pending and answer pending when the write times out and a re-read shows no change',
    async (action) => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      fga.add(roleTuple('console-admin', ADA));
      if (action === 'revoke') fga.add(roleTuple('console-admin', BOB));
      fga.queueWrites('lost');

      const result = await service[action]({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

      expect(result).toMatchObject({ outcome: 'pending', event: { action, status: 'unconfirmed' } });
      expect(await rows()).toMatchObject([{ action, status: 'pending', settledAt: null }]);
      expect(fga.has(roleTuple('console-admin', BOB))).toBe(action === 'revoke');
    },
  );

  it('Should record a grant whose unconfirmed write commits late as applied, not failed', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    fga.queueWrites('lost');
    expect(await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM })).toMatchObject({
      outcome: 'pending',
    });
    expect(await rows()).toMatchObject([{ status: 'pending' }]);

    // The write the client gave up on commits after the re-read, and the row stops being fresh.
    fga.add(roleTuple('portal-user', RESIDENT));
    await database.db.update(roleAssignmentEvents).set({ createdAt: STALE() });

    const result = await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM });

    expect(result).toEqual({ outcome: 'unchanged' });
    expect(await rows()).toMatchObject([{ action: 'grant', status: 'applied', settledAt: expect.any(Date) }]);
  });

  it('Should settle a stale grant OpenFGA never took as failed, then make the grant', async () => {
    await database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: RESIDENT,
      relation: 'user',
      objectType: 'portal',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
      createdAt: STALE(),
    });

    const result = await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM });

    expect(result).toMatchObject({ outcome: 'changed', event: { action: 'grant', status: 'applied' } });
    expect(await rows()).toMatchObject([
      { action: 'grant', status: 'failed', settledAt: expect.any(Date) },
      { action: 'grant', status: 'applied', settledAt: expect.any(Date) },
    ]);
    expect(fga.has(roleTuple('portal-user', RESIDENT))).toBe(true);
  });

  it('Should settle a stale revoke whose tuple is still held as failed, and another person’s stale grant as applied', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));
    const stale = { relation: 'admin', objectType: 'console', objectId: 'sdg', status: 'pending' } as const;
    await database.db.insert(roleAssignmentEvents).values([
      { ...stale, subjectPrincipalId: BOB, action: 'revoke', actorKind: 'system', createdAt: STALE() },
      { ...stale, subjectPrincipalId: ADA, action: 'grant', actorKind: 'system', createdAt: STALE() },
    ]);

    // console-admin locks the whole role, so both rows are settled before deciding on Ada's grant.
    expect(await service.grant({ role: 'console-admin', principalId: ADA, actor: ADA_ACTOR })).toEqual({
      outcome: 'unchanged',
    });
    expect(await rows()).toMatchObject([
      { subjectPrincipalId: BOB, action: 'revoke', status: 'failed', settledAt: expect.any(Date) },
      { subjectPrincipalId: ADA, action: 'grant', status: 'applied', settledAt: expect.any(Date) },
    ]);
    expect(fga.calls.filter(({ operation }) => operation === 'write')).toEqual([]);
  });
});
