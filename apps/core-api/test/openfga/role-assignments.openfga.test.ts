import { randomUUID } from 'node:crypto';

import { identities, principals, roleAssignmentEvents } from '@repo/database/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { OpenfgaClient } from '../../src/authz/openfga.client.js';
import { RoleAssignmentsService } from '../../src/authz/role-assignments.service.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

// Two core-api pods racing on real Postgres advisory locks (PGlite has one connection, so the default suite can't).
describe('RoleAssignmentsService across two pods, against a real OpenFGA', () => {
  let database: MigratedDatabase;
  let client: OpenfgaClient;
  let podA: RoleAssignmentsService;
  let podB: RoleAssignmentsService;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
    podA = new RoleAssignmentsService(database.connect(), client);
    podB = new RoleAssignmentsService(database.connect(), client);
  });

  afterEach(() => database.drop());

  async function seedPerson(name: string, app: 'console' | 'portal'): Promise<string> {
    const id = randomUUID();
    await database.db.insert(principals).values({ id, displayName: name });
    const signedIn = app === 'console' ? { consoleSignedInAt: new Date() } : { portalSignedInAt: new Date() };
    await database.db
      .insert(identities)
      .values({ principalId: id, issuer: app === 'console' ? 'idir' : 'bcsc', subject: id, ...signedIn });
    return id;
  }

  it('leaves one admin when the only two revoke each other at once; the second is refused as last-admin (AE8)', async () => {
    const [ada, bob] = await Promise.all([seedPerson('Ada', 'console'), seedPerson('Bob', 'console')]);
    await client.write({
      writes: [ada, bob].map((id) => ({ user: `user:${id}`, relation: 'admin', object: 'console:sdg' })),
    });

    const results = await Promise.all([
      podA.revoke({
        role: 'console-admin',
        principalId: bob,
        actor: { kind: 'principal', principalId: ada, name: 'Ada' },
        reason: 'cross-revoke',
      }),
      podB.revoke({
        role: 'console-admin',
        principalId: ada,
        actor: { kind: 'principal', principalId: bob, name: 'Bob' },
        reason: 'cross-revoke',
      }),
    ]);

    expect(results.map((result) => result.outcome).toSorted()).toEqual(['changed', 'refused']);
    expect(results).toContainEqual({ outcome: 'refused', reason: 'last-admin' });
    const holders = await client.read({ object: 'console:sdg', relation: 'admin' });
    expect(holders.status === 'ok' && holders.tuples).toHaveLength(1);
    const rows = await database.db.select().from(roleAssignmentEvents);
    expect(rows).toEqual([expect.objectContaining({ action: 'revoke', status: 'applied' })]);
  });

  it('records one grant when two pods grant the same resident the portal role at once', async () => {
    const rita = await seedPerson('Rita', 'portal');
    const grant = (pod: RoleAssignmentsService): ReturnType<RoleAssignmentsService['grant']> =>
      pod.grant({ role: 'portal-user', principalId: rita, actor: { kind: 'system' } });

    const results = await Promise.all([grant(podA), grant(podB)]);

    expect(results.map((result) => result.outcome).toSorted()).toEqual(['changed', 'unchanged']);
    await expect(client.check({ user: `user:${rita}`, relation: 'can_access', object: 'portal:sdg' })).resolves.toBe(
      'allowed',
    );
    const rows = await database.db.select().from(roleAssignmentEvents);
    expect(rows).toEqual([expect.objectContaining({ action: 'grant', status: 'applied', actorKind: 'system' })]);
  });
});
