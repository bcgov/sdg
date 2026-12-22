import { randomUUID } from 'node:crypto';

import { authzCutover, principalRoles, principals, workspaceMembers, workspaces } from '@repo/database/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { OpenfgaClient } from '../../src/authz/openfga.client.js';
import { runReconcile } from '../../src/authz/reconcile.js';
import { accessTuple, roleTuple } from '../../src/authz/roles.js';
import { platformTuple } from '../../src/authz/sync-workspace.js';
import { runAuthzCopy } from '../../src/commands/authz-copy.command.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

const ids = (count: number): string[] => Array.from({ length: count }, () => randomUUID());

// The cutover copy and the sync job against a real OpenFGA and Postgres (KTD7, KTD9, AE7).
describe('authz-copy and authz-reconcile --repair against a real OpenFGA', () => {
  let database: MigratedDatabase;
  let client: OpenfgaClient;
  let out: string[];

  const io = () => ({ out: (line: string) => out.push(line), err: (line: string) => out.push(line) });
  const seed = (people: string[]) =>
    database.db.insert(principals).values(people.map((id) => ({ id, displayName: `Person ${id}` })));

  beforeEach(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
    out = [];
  });

  afterEach(() => database.drop());

  it('copies 2 admins and 120 portal users across pages, records the cutover, and every check is unchanged', async () => {
    const [admins, residents] = [ids(2), ids(120)];
    await seed([...admins, ...residents]);
    const tuples = [
      ...admins.map((id) => roleTuple('console-admin', id)),
      ...residents.map((id) => roleTuple('portal-user', id)),
    ];
    expect(await client.write({ writes: tuples })).toBe('applied');
    const everyone = [...admins, ...residents];
    const checks = () =>
      Promise.all(
        everyone.flatMap((id) => [
          client.check(accessTuple('console-admin', id)),
          client.check(accessTuple('portal-user', id)),
        ]),
      );
    const before = await checks();

    expect(await runAuthzCopy({ db: database.db, client, ...io() })).toBe(0);

    expect(await database.db.select().from(authzCutover)).toHaveLength(2);
    expect(await database.db.select().from(principalRoles)).toHaveLength(122);
    expect(await checks()).toEqual(before);
    // After the copy the tables and OpenFGA agree: the read-only comparison finds nothing.
    out = [];
    expect(await runReconcile({ db: database.db, client, ...io() })).toBe(0);
  });

  it('pushes a pending removal and repairs an archived workspace, after which the model answers from the tables', async () => {
    const [admin, editor] = [randomUUID(), randomUUID()];
    await seed([admin, editor]);
    const workspaceId = randomUUID();
    await database.db.insert(workspaces).values({
      id: workspaceId,
      name: 'Team',
      createdByPrincipalId: admin,
      status: 'archived',
      updatedAt: new Date(Date.now() - 60_000),
    });
    await database.db
      .insert(workspaceMembers)
      .values({ workspaceId, principalId: editor, role: 'editor', state: 'revoked' });
    expect(
      await client.write({
        writes: [
          platformTuple(workspaceId),
          roleTuple('workspace-editor', editor, workspaceId),
          roleTuple('console-admin', admin),
        ],
      }),
    ).toBe('applied');
    expect(await runAuthzCopy({ db: database.db, client, ...io() })).toBe(0);
    const object = `workspace:${workspaceId}`;
    expect(await client.check({ user: `user:${admin}`, relation: 'can_manage', object })).toBe('allowed');

    expect(await runReconcile({ db: database.db, client, ...io() }, { force: false, maxRemovals: 10 })).toBe(0);

    expect(await client.check({ user: `user:${editor}`, relation: 'can_view', object })).toBe('denied');
    expect(await client.check({ user: `user:${admin}`, relation: 'can_manage', object })).toBe('denied');
    expect(await client.check({ user: `user:${admin}`, relation: 'can_view_archived', object })).toBe('allowed');
    expect(await database.db.select().from(workspaceMembers)).toEqual([]);
    expect(await database.db.select({ sync: workspaces.sync }).from(workspaces)).toEqual([{ sync: 'synced' }]);
    out = [];
    expect(await runReconcile({ db: database.db, client, ...io() })).toBe(0);
  });
});
