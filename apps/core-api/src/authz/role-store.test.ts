import { authzCutover, principalRoles, principals } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { globalView, readHeld, readHolders, readsTables } from './role-store.js';
import { roleTuple } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000002a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000002b';
const CAL = '0b0e6a6e-0000-4000-8000-00000000002c';

// The cutover read switch (KTD9): console admin and portal user read OpenFGA until their copy is recorded.
describe('role store', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;

  const cutOver = () => database.db.insert(authzCutover).values({ role: 'console-admin', holderCount: 1 });

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(principals).values([
      { id: ADA, displayName: 'Ada' },
      { id: BOB, displayName: 'Bob' },
      { id: CAL, displayName: 'Cal' },
    ]);
  });

  afterAll(() => database.close());

  beforeEach(() => {
    fga = new FakeAuthzClient();
  });

  afterEach(async () => {
    await Promise.all([database.db.delete(principalRoles), database.db.delete(authzCutover)]);
  });

  it('Should read console admin from OpenFGA before its cutover, even with an empty table, and the table after', async () => {
    fga.add(roleTuple('console-admin', ADA));

    expect(await readHolders(database.db, fga, 'console-admin')).toEqual({ status: 'ok', principalIds: [ADA] });
    expect(await readHeld(database.db, fga, 'console-admin', ADA)).toBe(true);

    await database.db.insert(principalRoles).values([
      { principalId: BOB, role: 'console-admin', sync: 'synced' },
      { principalId: CAL, role: 'console-admin', state: 'revoked' },
    ]);
    await cutOver();

    expect(await readHolders(database.db, fga, 'console-admin')).toEqual({ status: 'ok', principalIds: [BOB] });
    expect(await readHeld(database.db, fga, 'console-admin', ADA)).toBe(false);
    expect(fga.calls.filter(({ operation }) => operation === 'read')).toHaveLength(2);
  });

  it('Should answer unavailable before cutover when OpenFGA cannot be read, and never need it after', async () => {
    fga.available = false;
    expect(await readHolders(database.db, fga, 'console-admin')).toEqual({ status: 'unavailable' });

    await cutOver();
    expect(await readHolders(database.db, fga, 'console-admin')).toEqual({ status: 'ok', principalIds: [] });
  });

  it('Should read the roles that start in the tables from them in every environment', async () => {
    expect(await readsTables(database.db, 'console-staff')).toBe(true);
    expect(await readsTables(database.db, 'workspace-viewer')).toBe(true);
    expect(await readsTables(database.db, 'portal-user')).toBe(false);
  });

  it('Should, before cutover, let a saved row stand over OpenFGA’s tuple and drop pending removals from the holders', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));
    await database.db.insert(principalRoles).values([
      { principalId: BOB, role: 'console-admin', state: 'revoked' },
      { principalId: CAL, role: 'console-admin' },
    ]);

    const view = await database.db.transaction((tx) => globalView(tx, fga, 'console-admin', BOB));

    expect(view).toMatchObject({ subject: { state: 'revoked', synced: false }, holders: new Set([ADA, CAL]) });
  });
});
