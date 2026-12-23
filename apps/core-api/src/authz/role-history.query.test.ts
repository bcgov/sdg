import { principals, roleAssignmentEvents, type NewRoleAssignmentEvent } from '@repo/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { hasAppliedGrant, readRoleHistory } from './role-history.query.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const GONE = '0b0e6a6e-0000-4000-8000-0000000000dd';

const row = (overrides: Partial<NewRoleAssignmentEvent>): NewRoleAssignmentEvent => ({
  subjectPrincipalId: ADA,
  relation: 'admin',
  objectType: 'console',
  objectId: 'sdg',
  action: 'grant',
  status: 'applied',
  actorKind: 'system',
  ...overrides,
});

describe('readRoleHistory', () => {
  let database: TestDatabase;
  let ids: number[];

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(principals).values({ id: ADA, displayName: 'Ada Admin' });
    const inserted = await database.db
      .insert(roleAssignmentEvents)
      .values([
        row({}),
        row({ subjectPrincipalId: GONE, relation: 'user', objectType: 'portal' }),
        row({ status: 'failed' }),
        row({ action: 'revoke', status: 'pending' }),
        row({ actorKind: 'bootstrap', actorName: 'oper', reason: 'first admin' }),
        // From before the tables, when `failed` meant nothing changed: migration 0005 marked it abandoned.
        row({ action: 'revoke', status: 'abandoned' }),
      ])
      .returning({ id: roleAssignmentEvents.id });
    ids = inserted.map(({ id }) => id);
  });

  afterAll(() => database.close());

  const shown = () => [ids[4], ids[3], ids[2], ids[1], ids[0]];

  it('Should list every row newest first, saved changes not yet in OpenFGA included, with the subject’s current name', async () => {
    const page = await readRoleHistory(database.db, { limit: 20 });

    expect(page.items.map(({ id }) => id)).toEqual(shown());
    expect(page).toMatchObject({ older: null, newer: null });
    expect(page.items[0]).toMatchObject({
      role: 'console-admin',
      object: 'console:sdg',
      status: 'applied',
      actor: { kind: 'bootstrap', principalId: null, name: 'oper' },
      reason: 'first admin',
      subject: { principalId: ADA, name: 'Ada Admin' },
    });
    expect(page.items[1]).toMatchObject({ action: 'revoke', status: 'unconfirmed' });
    // `failed` means saved but not yet in OpenFGA, so it shows, as unconfirmed.
    expect(page.items[2]).toMatchObject({ action: 'grant', status: 'unconfirmed' });
    expect(page.items[3]).toMatchObject({
      role: 'portal-user',
      workspace: null,
      subject: { principalId: GONE, name: null },
    });
  });

  it('Should page with before and after', async () => {
    const first = await readRoleHistory(database.db, { limit: 2 });
    expect(first.items.map(({ id }) => id)).toEqual(shown().slice(0, 2));
    expect(first).toMatchObject({ older: ids[3], newer: null });

    const second = await readRoleHistory(database.db, { limit: 2, before: first.older ?? 0 });
    expect(second.items.map(({ id }) => id)).toEqual(shown().slice(2, 4));
    expect(second).toMatchObject({ older: ids[1], newer: ids[2] });

    const last = await readRoleHistory(database.db, { limit: 2, before: second.older ?? 0 });
    expect(last.items.map(({ id }) => id)).toEqual([ids[0]]);
    expect(last).toMatchObject({ older: null, newer: ids[0] });

    const back = await readRoleHistory(database.db, { limit: 1, after: second.newer ?? 0 });
    expect(back.items.map(({ id }) => id)).toEqual([ids[3]]);
    expect(back).toMatchObject({ older: ids[3], newer: ids[3] });
  });

  it('Should hide abandoned rows from every page and from the older and newer links', async () => {
    const newest = await readRoleHistory(database.db, { limit: 1, after: ids[3] ?? 0 });
    expect(newest.items.map(({ id }) => id)).toEqual([ids[4]]);
    expect(newest).toMatchObject({ older: ids[4], newer: null });

    const before = await readRoleHistory(database.db, { limit: 20, principalId: ADA, before: ids[5] ?? 0 });
    expect(before.items.map(({ id }) => id)).toEqual([ids[4], ids[3], ids[2], ids[0]]);
    expect(before).toMatchObject({ older: null, newer: null });
  });

  it('Should filter by principalId', async () => {
    const page = await readRoleHistory(database.db, { limit: 20, principalId: GONE });

    expect(page.items.map(({ id }) => id)).toEqual([ids[1]]);
  });

  it('Should tell whether a person has an applied grant of a role', async () => {
    expect(await hasAppliedGrant(database.db, ADA, 'console-admin')).toBe(true);
    expect(await hasAppliedGrant(database.db, ADA, 'portal-user')).toBe(false);
    expect(await hasAppliedGrant(database.db, GONE, 'portal-user')).toBe(true);
  });
});
