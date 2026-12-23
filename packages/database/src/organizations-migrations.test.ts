import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { eq, isNull, sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrationsFolder, migrationsSchema } from './migrations-folder.js';
import * as schema from './schema/index.js';
import { organizations } from './schema/index.js';

const rejectionOf = (query: PromiseLike<unknown>): Promise<unknown> =>
  Promise.resolve(query).then(
    () => undefined,
    (reason: unknown) => reason,
  );

const violation = (code: string, constraint: string): object => ({ cause: { code, constraint } });

/** The seed statements exactly as the migration runs them. */
const seedStatements = (): string[] =>
  readFileSync(join(migrationsFolder, '0006_services_and_organizations.sql'), 'utf8')
    .split('--> statement-breakpoint')
    .filter((statement) => statement.includes('INSERT INTO "core"."organizations"'));

describe('organizations migration', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder, migrationsSchema });
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  it('Should seed every current registry body once, and none of the retired ministries (R6, KTD5)', async () => {
    const rows = await db.select().from(organizations);
    const names = rows.map((row) => row.name.en);
    expect(rows.filter((row) => row.identifier !== null)).toHaveLength(115);
    expect(names).toContain('Ministry of Health');
    expect(names).toContain("Ministry of Citizens' Services");
    expect(names).not.toContain('Ministry of Mental Health and Addictions');
    expect(rows.find((row) => row.name.en === 'Canada Revenue Agency')).toMatchObject({
      identifier: expect.stringMatching(/^[0-9a-f-]{36}$/),
      alternativeNames: [{ en: 'CRA' }],
      type: 'federal',
      spatial: 'canada',
      retiredAt: null,
    });
  });

  it('Should add the owners of existing services that the registry lacks, with no identifier (R6)', async () => {
    const rows = await db.select().from(organizations).where(isNull(organizations.identifier));
    expect(rows.map((row) => row.name.en).toSorted()).toEqual([
      'District of Saanich',
      'EducationPlannerBC',
      'Island Health',
      'Provincial Health Services Authority',
      'Public Guardian and Trustee of British Columbia',
      'Service Canada',
      'Vancouver Coastal Health',
    ]);
  });

  it('Should change nothing when the seed runs again, an edited row included', async () => {
    const before = await db.$count(organizations);
    const [edited] = await db
      .update(organizations)
      .set({ name: { en: 'Island Health Authority' } })
      .where(eq(sql`${organizations.name} ->> 'en'`, 'Island Health'))
      .returning();
    const statements = seedStatements();
    expect(statements).toHaveLength(2);
    await Promise.all(statements.map((statement) => db.execute(sql.raw(statement))));
    expect(await db.$count(organizations)).toBe(before);
    const [after] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, edited?.id ?? ''));
    expect(after?.name).toEqual({ en: 'Island Health Authority' });
  });

  it('Should refuse a name that differs from an existing one only by case (R4)', async () => {
    const insert = db.insert(organizations).values({ name: { en: 'ministry of health' }, spatial: 'british-columbia' });
    expect(await rejectionOf(insert)).toMatchObject(violation('23505', 'organizations_name_lower_key'));
  });

  it.each(['{"fr": "Santé"}', '{"en": ""}', '"Health"', '[]'])(
    'Should refuse the name %s, which has no English text (R12, KTD3)',
    async (name) => {
      const insert = db.execute(
        sql`insert into core.organizations (name, spatial) values (${name}::jsonb, 'british-columbia')`,
      );
      expect(await rejectionOf(insert)).toMatchObject(violation('23514', 'organizations_name_check'));
    },
  );

  it('Should keep an organization that is another one’s parent, and refuse itself as its parent', async () => {
    const parent = { id: crypto.randomUUID(), name: { en: 'Parent' }, spatial: 'british-columbia' };
    await db.insert(organizations).values(parent);
    await db.insert(organizations).values({ name: { en: 'Child' }, spatial: 'british-columbia', parentId: parent.id });
    expect(await rejectionOf(db.delete(organizations).where(eq(organizations.id, parent.id)))).toMatchObject(
      violation('23503', 'organizations_parent_id_organizations_id_fk'),
    );
    const self = db.update(organizations).set({ parentId: parent.id }).where(eq(organizations.id, parent.id));
    expect(await rejectionOf(self)).toMatchObject(violation('23514', 'organizations_parent_check'));
  });
});
