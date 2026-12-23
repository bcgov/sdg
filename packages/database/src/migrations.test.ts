import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { generateDrizzleJson, generateMigration, type DrizzleSnapshotJSON } from 'drizzle-kit/api';
import { eq, is, sql } from 'drizzle-orm';
import { CasingCache } from 'drizzle-orm/casing';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrationsSchema } from './migrations-folder.js';
import * as schema from './schema/index.js';
import { identities, principals, serviceClientEvents, serviceClients } from './schema/index.js';

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '../migrations');

type Journal = { entries: { idx: number; tag: string }[] };

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function isJournal(value: unknown): value is Journal {
  return typeof value === 'object' && value !== null && 'entries' in value && Array.isArray(value.entries);
}

function isPgSnapshot(value: unknown): value is DrizzleSnapshotJSON {
  return typeof value === 'object' && value !== null && 'dialect' in value && value.dialect === 'postgresql';
}

function readJournal(): Journal {
  const journal = readJson(join(migrationsFolder, 'meta/_journal.json'));
  if (!isJournal(journal)) throw new Error(`Malformed ${migrationsFolder}/meta/_journal.json`);
  return journal;
}

function readLatestSnapshot(): DrizzleSnapshotJSON {
  const latest = readJournal().entries.at(-1);
  if (!latest) throw new Error(`No migrations in ${migrationsFolder}/meta/_journal.json`);
  const file = join(migrationsFolder, 'meta', `${String(latest.idx).padStart(4, '0')}_snapshot.json`);
  const snapshot = readJson(file);
  if (!isPgSnapshot(snapshot)) throw new Error(`Malformed snapshot ${file}`);
  return snapshot;
}

/** `table.column:notNull` and index names as the schema declares them (snake_case, like the client). */
function describeSchema(): { columns: string[]; indexes: string[] } {
  const casing = new CasingCache('snake_case');
  const tables = Object.values(schema).flatMap((value) => (is(value, PgTable) ? [value] : []));
  const configs = tables.map((table) => getTableConfig(table));
  return {
    columns: configs.flatMap((config) =>
      config.columns.map((column) => `${config.name}.${casing.getColumnCasing(column)}:${column.notNull}`),
    ),
    indexes: configs.flatMap((config) => config.indexes.map((index) => index.config.name ?? '')),
  };
}

describe('database migrations', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;

  async function appliedCount(): Promise<number | undefined> {
    const applied = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from core.__drizzle_migrations`,
    );
    return applied.rows[0]?.count;
  }

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder, migrationsSchema });
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  describe('migration chain', () => {
    it('creates the core tables and nothing in public', async () => {
      const tables = await db.execute<{ table_schema: string; table_name: string }>(
        sql`select table_schema, table_name from information_schema.tables
            where table_schema in ('core', 'public', 'drizzle') order by table_schema, table_name`,
      );
      expect(tables.rows).toEqual([
        { table_schema: 'core', table_name: '__drizzle_migrations' },
        { table_schema: 'core', table_name: 'authz_cutover' },
        { table_schema: 'core', table_name: 'feature_flag_events' },
        { table_schema: 'core', table_name: 'feature_flag_overrides' },
        { table_schema: 'core', table_name: 'feature_flags' },
        { table_schema: 'core', table_name: 'identities' },
        { table_schema: 'core', table_name: 'openfga_store' },
        { table_schema: 'core', table_name: 'organizations' },
        { table_schema: 'core', table_name: 'principal_roles' },
        { table_schema: 'core', table_name: 'principals' },
        { table_schema: 'core', table_name: 'role_assignment_events' },
        { table_schema: 'core', table_name: 'service_client_events' },
        { table_schema: 'core', table_name: 'service_clients' },
        { table_schema: 'core', table_name: 'service_events' },
        { table_schema: 'core', table_name: 'service_version_channels' },
        { table_schema: 'core', table_name: 'service_version_concepts' },
        { table_schema: 'core', table_name: 'service_version_contacts' },
        { table_schema: 'core', table_name: 'service_version_costs' },
        { table_schema: 'core', table_name: 'service_version_documents' },
        { table_schema: 'core', table_name: 'service_version_legal_resources' },
        { table_schema: 'core', table_name: 'service_version_organizations' },
        { table_schema: 'core', table_name: 'service_version_outputs' },
        { table_schema: 'core', table_name: 'service_version_related' },
        { table_schema: 'core', table_name: 'service_version_requirements' },
        { table_schema: 'core', table_name: 'service_versions' },
        { table_schema: 'core', table_name: 'services' },
        { table_schema: 'core', table_name: 'workspace_events' },
        { table_schema: 'core', table_name: 'workspace_members' },
        { table_schema: 'core', table_name: 'workspaces' },
      ]);
    });

    it('records the journal in core.__drizzle_migrations', async () => {
      expect(migrationsSchema).toBe('core');
      expect(readJournal().entries.map((entry) => entry.tag)).toEqual([
        '0000_baseline',
        '0001_service_registry',
        '0002_feature_flags',
        '0003_role_assignments',
        '0004_roles_and_workspaces',
        '0005_role_events_activity',
        '0006_services_and_organizations',
        '0007_service_contact_purpose',
      ]);
      expect(await appliedCount()).toBe(readJournal().entries.length);
    });

    it('applies nothing on a second run', async () => {
      await migrate(db, { migrationsFolder, migrationsSchema });
      expect(await appliedCount()).toBe(readJournal().entries.length);
    });

    it('leaves no schema drift against src/schema', async () => {
      const latest = readLatestSnapshot();
      const current = generateDrizzleJson(schema, latest.id, undefined, 'snake_case');
      expect(await generateMigration(latest, current)).toEqual([]);
      // The migrated database itself must expose exactly the schema's columns, nullability and indexes.
      const expected = describeSchema();
      const columns = await db.execute<{ table_name: string; column_name: string; is_nullable: string }>(
        sql`select table_name, column_name, is_nullable from information_schema.columns
            where table_schema = 'core' and table_name <> '__drizzle_migrations'`,
      );
      const actual = columns.rows.map((row) => `${row.table_name}.${row.column_name}:${row.is_nullable === 'NO'}`);
      expect(actual.toSorted()).toEqual(expected.columns.toSorted());
      const indexes = await db.execute<{ indexname: string }>(
        sql`select indexname from pg_indexes where schemaname = 'core' and indexname not like '%_pkey'`,
      );
      expect(indexes.rows.map((row) => row.indexname).toSorted()).toEqual(expected.indexes.toSorted());
    }, 60_000);
  });

  describe('constraints', () => {
    let principalId = '';

    beforeEach(async () => {
      await db.delete(principals);
      const [principal] = await db.insert(principals).values({ displayName: 'Ada Lovelace' }).returning();
      if (!principal) throw new Error('principal insert returned no row');
      principalId = principal.id;
    });

    it('rejects a second identity with the same issuer and subject', async () => {
      const identity = { principalId, issuer: 'https://idp.example/realms/portal', subject: 'abc' };
      await db.insert(identities).values(identity);
      const error: unknown = await db
        .insert(identities)
        .values(identity)
        .then(
          () => undefined,
          (reason: unknown) => reason,
        );
      expect(error).toMatchObject({ cause: { code: '23505', constraint: 'identities_issuer_subject_key' } });
      expect(await db.$count(identities)).toBe(1);
    });

    it('allows the same subject under a different issuer', async () => {
      await db.insert(identities).values([
        { principalId, issuer: 'https://a.example/realms/portal', subject: 'abc' },
        { principalId, issuer: 'https://b.example/realms/portal', subject: 'abc' },
      ]);
      expect(await db.$count(identities, eq(identities.subject, 'abc'))).toBe(2);
    });

    it('deletes identities when their principal is deleted', async () => {
      await db.insert(identities).values({ principalId, issuer: 'https://idp.example', subject: 'abc' });
      expect(await db.$count(identities)).toBe(1);
      await db.delete(principals).where(eq(principals.id, principalId));
      expect(await db.$count(identities)).toBe(0);
    });

    it('generates uuids and timestamps by default', async () => {
      // Raw SQL so the database defaults are exercised, not Drizzle's runtime $onUpdate.
      const result = await db.execute<{ id: string; created_at: string; updated_at: string; claims: unknown }>(
        sql`insert into core.identities (principal_id, issuer, subject) values (${principalId}, 'https://idp.example', 'xyz')
            returning id, created_at, updated_at, email_verified, claims`,
      );
      const row = result.rows[0];
      expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(Number.isNaN(Date.parse(row?.created_at ?? ''))).toBe(false);
      expect(row?.updated_at).toBe(row?.created_at);
      expect(row).toMatchObject({ email_verified: false, claims: {} });

      const [principal] = await db.select().from(principals).where(eq(principals.id, principalId));
      expect(principal?.createdAt).toBeInstanceOf(Date);
      expect(principal).toMatchObject({ email: null, lastLoginAt: null });
    });

    it('bumps updated_at on update through Drizzle', async () => {
      const [before] = await db.select().from(principals).where(eq(principals.id, principalId));
      await new Promise((resolve) => setTimeout(resolve, 5));
      const [after] = await db
        .update(principals)
        .set({ displayName: 'Ada King' })
        .where(eq(principals.id, principalId))
        .returning();
      expect(after?.updatedAt.getTime()).toBeGreaterThan(before?.updatedAt.getTime() ?? Infinity);
    });
  });

  describe('service registry constraints', () => {
    beforeEach(async () => {
      await db.delete(serviceClients);
      await db.delete(serviceClientEvents);
    });

    const event = { clientId: 'partner', actorPrincipalId: crypto.randomUUID(), actorName: 'Ada' };

    it('rejects a second client with the same client id', async () => {
      await db.insert(serviceClients).values({ clientId: 'partner', displayName: 'Partner' });
      const error: unknown = await db
        .insert(serviceClients)
        .values({ clientId: 'partner', displayName: 'Again' })
        .then(
          () => undefined,
          (reason: unknown) => reason,
        );
      expect(error).toMatchObject({ cause: { code: '23505', constraint: 'service_clients_pkey' } });
    });

    it('enables a new client by default', async () => {
      const [created] = await db.insert(serviceClients).values({ clientId: 'partner', displayName: 'P' }).returning();
      expect(created).toMatchObject({ enabled: true, createdAt: expect.any(Date) });
    });

    it('keeps events after their client is removed and numbers them in insertion order', async () => {
      await db.insert(serviceClients).values({ clientId: 'partner', displayName: 'P' });
      const rows = await db
        .insert(serviceClientEvents)
        .values([
          { ...event, action: 'added' },
          { ...event, action: 'removed' },
        ])
        .returning();
      await db.delete(serviceClients);
      expect(await db.$count(serviceClientEvents)).toBe(2);
      expect((rows[1]?.id ?? 0) > (rows[0]?.id ?? Infinity)).toBe(true);
    });

    it('rejects an unknown action', async () => {
      const error: unknown = await db
        .execute(
          sql`insert into core.service_client_events (client_id, action, actor_principal_id, actor_name)
              values ('partner', 'renamed', ${event.actorPrincipalId}, 'Ada')`,
        )
        .then(
          () => undefined,
          (reason: unknown) => reason,
        );
      expect(error).toMatchObject({ cause: { code: '23514', constraint: 'service_client_events_action_check' } });
    });
  });
});
