import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { lockRoleChange, roleLockKey } from './role-locks.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';

describe('role locks', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  it('Should lock the whole role for console admin and one tuple for portal user (KTD8)', () => {
    expect(roleLockKey('console-admin', ADA)).toBe(roleLockKey('console-admin', BOB));
    expect(roleLockKey('portal-user', ADA)).not.toBe(roleLockKey('portal-user', BOB));
    expect(roleLockKey('portal-user', ADA)).toBe(`core-api:role:portal:sdg#user@user:${ADA}`);
  });

  it('Should lock one person’s tuple for console staff and the whole workspace for every workspace role (KTD5)', () => {
    expect(roleLockKey('console-staff', ADA)).toBe(`core-api:role:console:sdg#staff@user:${ADA}`);
    expect(roleLockKey('workspace-admin', ADA, 'w1')).toBe('core-api:workspace:w1');
    expect(roleLockKey('workspace-viewer', BOB, 'w1')).toBe(roleLockKey('workspace-editor', ADA, 'w1'));
    expect(roleLockKey('workspace-viewer', ADA, 'w2')).not.toBe(roleLockKey('workspace-viewer', ADA, 'w1'));
  });

  it('Should hold a transaction-scoped advisory lock until the transaction ends', async () => {
    const advisoryLocks = sql`select count(*)::int as count from pg_locks where locktype = 'advisory'`;
    const held = await database.db.transaction(async (tx) => {
      await lockRoleChange(tx, roleLockKey('console-admin', ADA));
      return (await tx.execute<{ count: number }>(advisoryLocks)).rows[0]?.count;
    });
    const after = (await database.db.execute<{ count: number }>(advisoryLocks)).rows[0]?.count;

    expect(held).toBe(1);
    expect(after).toBe(0);
  });
});
