import { roleAssignmentEvents } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { runReconcile } from './reconcile.js';
import { objectIdOf, roleTuple, ROLES, type RoleName } from './roles.js';
import { settleStalePending } from './settle-pending.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';
const CAL = '0b0e6a6e-0000-4000-8000-00000000000c';
const STALE = () => new Date(Date.now() - 60_000);

// A row the write's re-read couldn't confirm stays pending; reconcile settles it once it is past the fresh window.
describe('settling stale pending rows outside a change', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;

  const pending = (role: RoleName, subject: string, action: 'grant' | 'revoke', createdAt = STALE()) => {
    const { relation, objectType } = ROLES[role];
    const objectId = objectIdOf(role);
    return database.db
      .insert(roleAssignmentEvents)
      .values({
        subjectPrincipalId: subject,
        relation,
        objectType,
        objectId,
        action,
        status: 'pending',
        actorKind: 'system',
        createdAt,
      })
      .returning({ id: roleAssignmentEvents.id })
      .then(([row]) => row?.id);
  };
  const statuses = async () =>
    (await database.db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id)).map(
      ({ subjectPrincipalId, status, settledAt }) => ({ subjectPrincipalId, status, settled: settledAt !== null }),
    );

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  beforeEach(() => {
    fga = new FakeAuthzClient();
  });

  afterEach(async () => {
    await database.db.delete(roleAssignmentEvents);
  });

  it('Should settle each stale row from OpenFGA, a landed grant applied and an unconfirmed one failed', async () => {
    await pending('portal-user', ADA, 'grant');
    await pending('portal-user', BOB, 'grant');
    await pending('console-admin', CAL, 'revoke');
    fga.add(roleTuple('portal-user', ADA));
    fga.add(roleTuple('console-admin', CAL));

    expect(await settleStalePending(database.db, fga, 'portal-user')).toBe(2);
    expect(await settleStalePending(database.db, fga, 'console-admin')).toBe(1);

    expect(await statuses()).toEqual([
      { subjectPrincipalId: ADA, status: 'applied', settled: true },
      { subjectPrincipalId: BOB, status: 'failed', settled: true },
      { subjectPrincipalId: CAL, status: 'failed', settled: true },
    ]);
  });

  it('Should leave a row still in its fresh window pending, and settle nothing when there is nothing stale', async () => {
    await pending('console-admin', ADA, 'grant', new Date());

    expect(await settleStalePending(database.db, fga, 'console-admin')).toBe(0);
    expect(await statuses()).toEqual([{ subjectPrincipalId: ADA, status: 'pending', settled: false }]);
    expect(fga.calls).toEqual([]);
  });

  it('Should change nothing and answer unavailable when OpenFGA cannot be read', async () => {
    await pending('portal-user', ADA, 'grant');
    fga.failReads(1);

    expect(await settleStalePending(database.db, fga, 'portal-user')).toBe('unavailable');
    expect(await statuses()).toEqual([{ subjectPrincipalId: ADA, status: 'pending', settled: false }]);
  });

  it('Should have reconcile settle stale rows first, report them settled and compare the result', async () => {
    await pending('portal-user', ADA, 'grant');
    fga.add(roleTuple('portal-user', ADA));
    const out: string[] = [];
    const err: string[] = [];

    const code = await runReconcile({
      db: database.db,
      client: fga,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });

    expect(code).toBe(0);
    expect(out).toContain(
      'portal-user (user on portal:sdg): 1 tuple(s) in OpenFGA, 1 applied grant(s) compared; no differences; settled 1 stale pending row(s) from OpenFGA',
    );
    expect(err).toEqual([]);
    expect(fga.calls.every(({ operation }) => operation === 'read')).toBe(true);
  });
});
