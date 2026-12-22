import { randomUUID } from 'node:crypto';

import { identities, principals, roleAssignmentEvents, workspaceMembers, workspaces } from '@repo/database/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { OpenfgaClient, TupleKey } from '../../src/authz/openfga.client.js';
import { RoleAssignmentsService, type RoleChange } from '../../src/authz/role-assignments.service.js';
import { roleTuple } from '../../src/authz/roles.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

// Workspace roles saved in the tables and pushed to a real OpenFGA, from two pods with real advisory locks (KTD2–KTD6).
describe('workspace role changes against a real OpenFGA', () => {
  let database: MigratedDatabase;
  let client: OpenfgaClient;
  let podA: RoleAssignmentsService;
  let podB: RoleAssignmentsService;
  let workspaceId: string;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
    podA = new RoleAssignmentsService(database.connect(), client);
    podB = new RoleAssignmentsService(database.connect(), client);
    workspaceId = randomUUID();
  });

  afterEach(() => database.drop());

  async function seedStaff(name: string): Promise<string> {
    const id = randomUUID();
    await database.db.insert(principals).values({ id, displayName: name });
    await database.db
      .insert(identities)
      .values({ principalId: id, issuer: 'idir', subject: id, consoleSignedInAt: new Date() });
    return id;
  }

  /** A workspace whose admins are already saved and in OpenFGA. */
  async function seedWorkspace(...admins: string[]): Promise<void> {
    await database.db
      .insert(workspaces)
      .values({ id: workspaceId, name: `Workspace ${workspaceId}`, createdByPrincipalId: admins[0] ?? randomUUID() });
    await database.db
      .insert(workspaceMembers)
      .values(
        admins.map((principalId) => ({ workspaceId, principalId, role: 'admin' as const, sync: 'synced' as const })),
      );
    expect(await client.write({ writes: admins.map((id) => roleTuple('workspace-admin', id, workspaceId)) })).toBe(
      'applied',
    );
  }

  const change = (role: RoleChange['role'], principalId: string, actor: string): RoleChange => ({
    role,
    principalId,
    objectId: workspaceId,
    actor: { kind: 'principal', principalId: actor, name: 'actor' },
  });
  const check = (principalId: string, relation: string) =>
    client.check({ user: `user:${principalId}`, relation, object: `workspace:${workspaceId}` });

  it('leaves one admin when the only two demote each other at once; the other is refused as last-admin', async () => {
    const [ada, bob] = await Promise.all([seedStaff('Ada'), seedStaff('Bob')]);
    await seedWorkspace(ada, bob);

    const results = await Promise.all([
      podA.grant(change('workspace-editor', bob, ada)),
      podB.grant(change('workspace-editor', ada, bob)),
    ]);

    expect(results.map((result) => result.outcome).toSorted()).toEqual(['changed', 'refused']);
    expect(results).toContainEqual({ outcome: 'refused', reason: 'last-admin' });
    const admins = await Promise.all([ada, bob].map((id) => check(id, 'can_manage')));
    expect(admins.toSorted()).toEqual(['allowed', 'denied']);
    const rows = await database.db.select().from(workspaceMembers);
    expect(rows.filter(({ role }) => role === 'admin')).toHaveLength(1);
  });

  it('pushes a change from editor to viewer, after which the model answers as a viewer', async () => {
    const [ada, bob] = await Promise.all([seedStaff('Ada'), seedStaff('Bob')]);
    await seedWorkspace(ada);
    expect(await podA.grant(change('workspace-editor', bob, ada))).toMatchObject({ outcome: 'changed' });

    expect(await podA.grant(change('workspace-viewer', bob, ada))).toMatchObject({ outcome: 'changed' });

    const read = await client.read({ object: `workspace:${workspaceId}`, user: `user:${bob}` });
    expect(read.status === 'ok' && read.tuples.map(({ relation }) => relation)).toEqual(['viewer']);
    expect([await check(bob, 'can_view'), await check(bob, 'editor')]).toEqual(['allowed', 'denied']);
    const history = await database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);
    expect(history.map(({ action, relation, status }) => `${action} ${relation} ${status}`)).toEqual([
      'grant editor applied',
      'revoke editor applied',
      'grant viewer applied',
    ]);
  });

  it('writes 250 tuples in chunks OpenFGA accepts, deletes first', async () => {
    const tuples = (relation: string, count: number): TupleKey[] =>
      Array.from({ length: count }, () => ({
        user: `user:${randomUUID()}`,
        relation,
        object: `workspace:${workspaceId}`,
      }));
    const stale = tuples('editor', 130);
    expect(await client.write({ writes: stale })).toBe('applied');

    expect(await client.write({ deletes: stale, writes: tuples('viewer', 120) })).toBe('applied');

    const read = await client.read({ object: `workspace:${workspaceId}` });
    expect(read.status === 'ok' && read.tuples.map(({ relation }) => relation)).toEqual(Array(120).fill('viewer'));
  });
});
