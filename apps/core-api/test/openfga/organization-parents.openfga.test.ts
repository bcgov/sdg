import { organizations } from '@repo/database';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrganizationsService } from '../../src/organizations/organizations.service.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';

/** Here for the suite's real Postgres, not its OpenFGA: PGlite has one connection, so its transactions never overlap. */
describe('Organization parents across connections (R4)', () => {
  let database: MigratedDatabase;

  beforeEach(async () => {
    database = await createMigratedDatabase();
  });

  afterEach(() => database.drop());

  const waitingForLocks = async (): Promise<number | undefined> => {
    const { rows } = await database.db.execute<{ count: number }>(
      sql`select count(*)::int as count from pg_locks where not granted and database = (select oid from pg_database where datname = current_database())`,
    );
    return rows[0]?.count;
  };

  it('Should let only one of two edits at once make each organization the other’s parent', async () => {
    const [a, b] = await database.db
      .insert(organizations)
      .values(['Race A', 'Race B'].map((name) => ({ name: { en: name }, spatial: 'canada' })))
      .returning({ id: organizations.id });
    if (!a || !b) throw new Error('Inserting the organizations returned nothing');

    // The table lock lets the edits read but not write, so both are under way before either can save.
    const edits = await database.db.transaction(async (tx) => {
      await tx.execute(sql`lock table ${organizations} in share mode`);
      const started = Promise.allSettled([
        new OrganizationsService(database.connect()).edit(a.id, { subOrganizationOf: b.id }),
        new OrganizationsService(database.connect()).edit(b.id, { subOrganizationOf: a.id }),
      ]);
      await vi.waitFor(async () => expect(await waitingForLocks()).toBe(2), { timeout: 10_000 });
      return { started };
    });

    const settled = await edits.started;
    expect(settled.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    expect(settled.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { response: { reason: 'parent-cycle' } },
    });
  });
});
