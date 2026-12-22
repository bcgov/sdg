import { setTimeout as sleep } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import { identities, principals, roleAssignmentEvents } from '@repo/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { RoleAssignmentsService, type RoleActor } from './role-assignments.service.js';
import { roleTuple } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';
const RESIDENT = '0b0e6a6e-0000-4000-8000-0000000000c0';
const NOBODY = '0b0e6a6e-0000-4000-8000-0000000000ff';

const ADA_ACTOR: RoleActor = { kind: 'principal', principalId: ADA, name: 'Ada Admin' };
const BOB_ACTOR: RoleActor = { kind: 'principal', principalId: BOB, name: 'Bob Admin' };
const SYSTEM: RoleActor = { kind: 'system' };

describe('RoleAssignmentsService', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let service: RoleAssignmentsService;

  const rows = () => database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);
  const writes = () => fga.calls.filter(({ operation }) => operation === 'write');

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
    await database.db.delete(roleAssignmentEvents);
  });

  it('Should write one applied row and the tuple when granting to a non-holder', async () => {
    const result = await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM, requestId: 'r1' });

    expect(result).toMatchObject({
      outcome: 'changed',
      event: {
        role: 'portal-user',
        object: 'portal:sdg',
        action: 'grant',
        status: 'applied',
        subject: { principalId: RESIDENT, name: 'Rita Resident' },
        actor: { kind: 'system', principalId: null, name: null },
        reason: null,
      },
    });
    expect(await rows()).toMatchObject([{ status: 'applied', actorKind: 'system', settledAt: expect.any(Date) }]);
    expect(fga.has(roleTuple('portal-user', RESIDENT))).toBe(true);
    expect(fga.calls[0]).toMatchObject({ operation: 'read', options: { retry: false } });
  });

  it('Should answer unchanged with no row when granting to a holder or revoking from a non-holder (R15)', async () => {
    fga.add(roleTuple('portal-user', RESIDENT));

    expect(await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM })).toEqual({
      outcome: 'unchanged',
    });
    expect(await service.revoke({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' })).toEqual({
      outcome: 'unchanged',
    });
    expect(await rows()).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it('Should make no OpenFGA write and fail when the pending row cannot be inserted (AE5)', async () => {
    await database.db.execute(sql`
      create function core.refuse_role_event() returns trigger language plpgsql as
        $$ begin raise exception 'history unavailable'; end $$
    `);
    await database.db.execute(sql`
      create trigger refuse_role_event before insert on core.role_assignment_events
        for each row execute function core.refuse_role_event()
    `);
    try {
      await expect(
        service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'on call' }),
      ).rejects.toThrow(/role_assignment_events/);
    } finally {
      await database.db.execute(sql`drop trigger refuse_role_event on core.role_assignment_events`);
      await database.db.execute(sql`drop function core.refuse_role_event()`);
    }
    expect(writes()).toEqual([]);
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
    expect(await rows()).toEqual([]);
  });

  it('Should mark the row failed when OpenFGA refuses the write', async () => {
    fga.queueWrites('refused');

    const result = await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

    expect(result).toEqual({ outcome: 'failed' });
    expect(await rows()).toMatchObject([{ status: 'failed', settledAt: expect.any(Date) }]);
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
  });

  it('Should mark the row applied when the write times out but a re-read shows the tuple', async () => {
    fga.queueWrites('landed');

    const result = await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

    expect(result).toMatchObject({ outcome: 'changed', event: { status: 'applied' } });
    expect(await rows()).toMatchObject([{ status: 'applied' }]);
  });

  it('Should mark the row failed and answer unavailable when the write times out and a re-read shows no change', async () => {
    fga.queueWrites('lost');

    const result = await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

    expect(result).toEqual({ outcome: 'unavailable' });
    expect(await rows()).toMatchObject([{ action: 'grant', status: 'failed', settledAt: expect.any(Date) }]);
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
  });

  it('Should mark a revoke failed and keep the holder when the delete times out and a re-read still shows them', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));
    fga.queueWrites('lost');

    const result = await service.revoke({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'left' });

    expect(result).toEqual({ outcome: 'unavailable' });
    expect(await rows()).toMatchObject([{ action: 'revoke', status: 'failed', settledAt: expect.any(Date) }]);
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(true);
  });

  it('Should leave the row pending, log it and answer unavailable when the write and re-read both fail', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(fga, 'write').mockImplementation(() => {
      fga.available = false;
      return Promise.resolve('unknown');
    });

    const result = await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM, requestId: 'r7' });

    expect(result).toEqual({ outcome: 'unavailable' });
    expect(await rows()).toMatchObject([{ status: 'pending', settledAt: null }]);
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ subject: RESIDENT, role: 'user', object: 'portal:sdg', requestId: 'r7' }),
    );
  });

  it('Should answer in-progress while a fresh pending row for the key stays unsettled', async () => {
    await database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: ADA,
      relation: 'admin',
      objectType: 'console',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
    });

    const result = await service.grant({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'x' });

    expect(result).toEqual({ outcome: 'in-progress' });
    expect(fga.calls).toEqual([]);
  });

  it('Should start again once an in-flight change settles during the wait', async () => {
    const [inFlight] = await database.db
      .insert(roleAssignmentEvents)
      .values({
        subjectPrincipalId: RESIDENT,
        relation: 'user',
        objectType: 'portal',
        objectId: 'sdg',
        action: 'grant',
        status: 'pending',
        actorKind: 'system',
      })
      .returning();
    const settled = (async () => {
      await sleep(200);
      fga.add(roleTuple('portal-user', RESIDENT));
      await database.db
        .update(roleAssignmentEvents)
        .set({ status: 'applied' })
        .where(eq(roleAssignmentEvents.id, inFlight?.id ?? 0));
    })();

    expect(await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM })).toEqual({
      outcome: 'unchanged',
    });
    await settled;
    expect(await rows()).toHaveLength(1);
  });

  it('Should settle a pending row older than 30 s from OpenFGA before deciding', async () => {
    fga.add(roleTuple('portal-user', RESIDENT));
    await database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: RESIDENT,
      relation: 'user',
      objectType: 'portal',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
      createdAt: new Date(Date.now() - 60_000),
    });

    expect(await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM })).toEqual({
      outcome: 'unchanged',
    });
    expect(await rows()).toMatchObject([{ status: 'applied', settledAt: expect.any(Date) }]);
  });

  it('Should refuse a self-revoke with no row and no OpenFGA call (AE4)', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));

    expect(await service.revoke({ role: 'console-admin', principalId: ADA, actor: ADA_ACTOR, reason: 'x' })).toEqual({
      outcome: 'refused',
      reason: 'self-revoke',
    });
    expect(fga.calls).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it('Should refuse revoking the last admin with no row and no OpenFGA write', async () => {
    fga.add(roleTuple('console-admin', ADA));

    expect(await service.revoke({ role: 'console-admin', principalId: ADA, actor: BOB_ACTOR, reason: 'x' })).toEqual({
      outcome: 'refused',
      reason: 'last-admin',
    });
    expect(writes()).toEqual([]);
    expect(await rows()).toEqual([]);
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
  });

  it('Should revoke one of two admins', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));

    const result = await service.revoke({ role: 'console-admin', principalId: BOB, actor: ADA_ACTOR, reason: 'left' });

    expect(result).toMatchObject({
      outcome: 'changed',
      event: { action: 'revoke', actor: { kind: 'principal', principalId: ADA, name: 'Ada Admin' }, reason: 'left' },
    });
    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
  });

  it('Should refuse console admin for someone who never signed in to the console, and not find an unknown id', async () => {
    const bootstrap: RoleActor = { kind: 'bootstrap', operator: 'oper' };

    expect(await service.grant({ role: 'console-admin', principalId: RESIDENT, actor: bootstrap })).toEqual({
      outcome: 'refused',
      reason: 'not-console-principal',
    });
    expect(await service.grant({ role: 'console-admin', principalId: NOBODY, actor: bootstrap })).toEqual({
      outcome: 'not-found',
    });
    expect(fga.calls).toEqual([]);
    expect(await rows()).toEqual([]);
  });

  it('Should record the bootstrap operator as the actor name', async () => {
    const result = await service.grant({
      role: 'console-admin',
      principalId: ADA,
      actor: { kind: 'bootstrap', operator: 'oper' },
      reason: 'first admin',
    });

    expect(result).toMatchObject({ event: { actor: { kind: 'bootstrap', principalId: null, name: 'oper' } } });
  });

  it('Should answer unavailable with no row when OpenFGA cannot be read', async () => {
    fga.available = false;

    expect(await service.grant({ role: 'portal-user', principalId: RESIDENT, actor: SYSTEM })).toEqual({
      outcome: 'unavailable',
    });
    expect(await rows()).toEqual([]);
  });

  it('Should list holders and one person’s roles from OpenFGA', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('portal-user', ADA));
    fga.add(roleTuple('console-admin', BOB));

    expect(await service.holders('console-admin')).toEqual({ status: 'ok', principalIds: [ADA, BOB] });
    expect(await service.rolesOf(ADA)).toEqual({ status: 'ok', roles: ['console-admin', 'portal-user'] });
    fga.available = false;
    expect(await service.rolesOf(ADA)).toEqual({ status: 'unavailable' });
  });
});
