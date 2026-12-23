import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { asc, sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrationsFolder, migrationsSchema } from './migrations-folder.js';
import * as schema from './schema/index.js';
import { openfgaStore, principals, roleAssignmentEvents } from './schema/index.js';

/** The rejection of `query`, or undefined when it succeeds. */
function rejectionOf(query: PromiseLike<unknown>): Promise<unknown> {
  return Promise.resolve(query).then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

const checkViolation = (constraint: string): { cause: { code: string; constraint: string } } => ({
  cause: { code: '23514', constraint },
});

/** 0005's statement that marks the rows from before it, exactly as the migration runs it. */
function abandonStatement(): string {
  const migration = readFileSync(join(migrationsFolder, '0005_role_events_activity.sql'), 'utf8');
  const update = migration
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .find((statement) => statement.includes('UPDATE "core"."role_assignment_events"'));
  if (!update) throw new Error('0005_role_events_activity.sql has no role_assignment_events update');
  return update;
}

describe('role assignment migrations', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  let principalId = '';

  /** Inserts one event through raw SQL, so the database's own CHECKs decide. */
  function insertEvent(values: {
    action?: string;
    status?: string;
    actorKind?: string;
    actorPrincipalId?: string | null;
  }): Promise<unknown> {
    const { action = 'grant', status = 'pending', actorKind = 'system', actorPrincipalId = null } = values;
    return db.execute(
      sql`insert into core.role_assignment_events
            (subject_principal_id, relation, object_type, object_id, action, status, actor_kind, actor_principal_id)
          values (${principalId}, 'admin', 'console', 'sdg', ${action}, ${status}, ${actorKind}, ${actorPrincipalId})`,
    );
  }

  /** A console-admin grant by the system with this status, for Drizzle inserts. */
  const row = (status: 'applied' | 'failed' | 'pending') =>
    ({
      subjectPrincipalId: principalId,
      relation: 'admin',
      objectType: 'console',
      objectId: 'sdg',
      action: 'grant',
      status,
      actorKind: 'system',
    }) as const;

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder, migrationsSchema });
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await Promise.all([db.delete(principals), db.delete(roleAssignmentEvents), db.delete(openfgaStore)]);
    const [principal] = await db.insert(principals).values({ displayName: 'Ada Lovelace' }).returning();
    if (!principal) throw new Error('principal insert returned no row');
    principalId = principal.id;
  });

  it('Should reject an unknown action, status or actor kind (R13)', async () => {
    expect(await rejectionOf(insertEvent({ action: 'rename' }))).toMatchObject(
      checkViolation('role_assignment_events_action_check'),
    );
    expect(await rejectionOf(insertEvent({ status: 'done' }))).toMatchObject(
      checkViolation('role_assignment_events_status_check'),
    );
    expect(await rejectionOf(insertEvent({ actorKind: 'robot' }))).toMatchObject(
      checkViolation('role_assignment_events_actor_kind_check'),
    );
    expect(await db.$count(roleAssignmentEvents)).toBe(0);
  });

  it('Should require an actor principal id for a principal actor and refuse one otherwise (R13)', async () => {
    const actorPrincipal = checkViolation('role_assignment_events_actor_principal_check');
    expect(await rejectionOf(insertEvent({ actorKind: 'principal' }))).toMatchObject(actorPrincipal);
    expect(await rejectionOf(insertEvent({ actorKind: 'system', actorPrincipalId: principalId }))).toMatchObject(
      actorPrincipal,
    );
    expect(await rejectionOf(insertEvent({ actorKind: 'bootstrap', actorPrincipalId: principalId }))).toMatchObject(
      actorPrincipal,
    );
    await insertEvent({ actorKind: 'principal', actorPrincipalId: principalId });
    await insertEvent({ actorKind: 'bootstrap' });
    expect(await db.$count(roleAssignmentEvents)).toBe(2);
  });

  it('Should keep a principal’s history after the principal is deleted (KTD7)', async () => {
    const tuple = { subjectPrincipalId: principalId, relation: 'admin', objectType: 'console', objectId: 'sdg' };
    await db.insert(roleAssignmentEvents).values([
      { ...tuple, action: 'grant', status: 'applied', actorKind: 'bootstrap', actorName: 'aoperator' },
      { ...tuple, action: 'revoke', status: 'pending', actorKind: 'system' },
    ]);
    await db.delete(principals);
    const events = await db.select().from(roleAssignmentEvents).orderBy(roleAssignmentEvents.id);
    expect(events.map((event) => [event.subjectPrincipalId, event.action, event.status, event.actorName])).toEqual([
      [principalId, 'grant', 'applied', 'aoperator'],
      [principalId, 'revoke', 'pending', null],
    ]);
    expect(events[0]?.createdAt).toBeInstanceOf(Date);
    expect(events[0]?.settledAt).toBeNull();
  });

  it('Should accept every status the schema names, abandoned included', async () => {
    await Promise.all(['pending', 'applied', 'failed', 'abandoned'].map((status) => insertEvent({ status })));
    expect(await db.$count(roleAssignmentEvents)).toBe(4);
  });

  it('Should mark the failed rows from before 0005 abandoned and leave every other row as it was', async () => {
    await db.insert(roleAssignmentEvents).values([row('applied'), row('failed'), row('pending'), row('failed')]);
    await db.execute(sql.raw(abandonStatement()));
    const rows = await db
      .select({ status: roleAssignmentEvents.status, settledAt: roleAssignmentEvents.settledAt })
      .from(roleAssignmentEvents)
      .orderBy(asc(roleAssignmentEvents.id));
    expect(rows.map(({ status }) => status)).toEqual(['applied', 'abandoned', 'pending', 'abandoned']);
    expect(rows.every(({ settledAt }) => settledAt === null)).toBe(true);
  });

  it('Should index an object’s history by time, so Workspace Activity reads only that workspace’s rows', async () => {
    const result = await db.execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes
          where schemaname = 'core' and indexname = 'role_assignment_events_object_created_at_idx'`,
    );
    expect(result.rows.map(({ indexdef }) => indexdef)).toEqual([
      'CREATE INDEX role_assignment_events_object_created_at_idx ON core.role_assignment_events USING btree (object_type, object_id, created_at, id)',
    ]);
  });

  it('Should hold at most one OpenFGA store row (R14)', async () => {
    await db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: 'hash-1' });
    const second = await rejectionOf(
      db.insert(openfgaStore).values({ storeId: 'store-2', modelId: 'model-2', modelHash: 'hash-2' }),
    );
    expect(second).toMatchObject({ cause: { code: '23505', constraint: 'openfga_store_pkey' } });
    const notSingleton = await rejectionOf(
      db.execute(
        sql`insert into core.openfga_store (singleton, store_id, model_id, model_hash) values (false, 's', 'm', 'h')`,
      ),
    );
    expect(notSingleton).toMatchObject(checkViolation('openfga_store_singleton_check'));
    expect(await db.select().from(openfgaStore)).toEqual([
      { singleton: true, storeId: 'store-1', modelId: 'model-1', modelHash: 'hash-1', updatedAt: expect.any(Date) },
    ]);
  });
});
