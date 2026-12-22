import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrationsFolder, migrationsSchema } from './migrations-folder.js';
import * as schema from './schema/index.js';
import {
  authzCutover,
  featureFlags,
  principalRoles,
  principals,
  workspaceEvents,
  workspaceMembers,
  workspaces,
} from './schema/index.js';

/** The rejection of `query`, or undefined when it succeeds. */
function rejectionOf(query: PromiseLike<unknown>): Promise<unknown> {
  return Promise.resolve(query).then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

const violation = (code: string, constraint: string): { cause: { code: string; constraint: string } } => ({
  cause: { code, constraint },
});
const checkViolation = (constraint: string): ReturnType<typeof violation> => violation('23514', constraint);

/** The `self_service` seed statement exactly as the migration runs it. */
function seedStatement(): string {
  const migration = readFileSync(join(migrationsFolder, '0004_roles_and_workspaces.sql'), 'utf8');
  const seed = migration
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .find((statement) => statement.includes('INSERT INTO "core"."feature_flags"'));
  if (!seed) throw new Error('0004_roles_and_workspaces.sql has no feature_flags seed');
  return seed;
}

describe('roles and workspaces migrations', () => {
  let client: PGlite;
  let db: PgliteDatabase<typeof schema>;
  let principalId = '';
  let workspaceId = '';

  beforeAll(async () => {
    client = new PGlite();
    db = drizzle({ client, schema, casing: 'snake_case' });
    await migrate(db, { migrationsFolder, migrationsSchema });
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  beforeEach(async () => {
    await Promise.all([db.delete(workspaceMembers), db.delete(principalRoles), db.delete(workspaceEvents)]);
    await Promise.all([db.delete(workspaces), db.delete(authzCutover)]);
    await db.delete(principals);
    const [principal] = await db.insert(principals).values({ displayName: 'Ada Lovelace' }).returning();
    if (!principal) throw new Error('principal insert returned no row');
    principalId = principal.id;
    const [workspace] = await db
      .insert(workspaces)
      .values({ name: 'parks', createdByPrincipalId: principalId })
      .returning();
    if (!workspace) throw new Error('workspace insert returned no row');
    workspaceId = workspace.id;
  });

  it('Should seed self_service as a console flag, off, at 0% (KTD14)', async () => {
    expect(await db.select().from(featureFlags).where(eq(featureFlags.key, 'self_service'))).toEqual([
      { key: 'self_service', description: expect.any(String), enabled: false, rolloutPct: 0, audience: 'console' },
    ]);
  });

  it('Should leave an existing self_service row unchanged when the seed runs again (KTD14)', async () => {
    const changed = { description: 'Staff access', enabled: true, rolloutPct: 50, audience: 'both' } as const;
    await db.update(featureFlags).set(changed).where(eq(featureFlags.key, 'self_service'));
    await db.execute(sql.raw(seedStatement()));
    expect(await db.select().from(featureFlags).where(eq(featureFlags.key, 'self_service'))).toEqual([
      { key: 'self_service', ...changed },
    ]);
  });

  it('Should default a new workspace to active and pending, with a generated id and times (R13)', async () => {
    const result = await db.execute(
      sql`insert into core.workspaces (name, created_by_principal_id) values ('Roads', ${principalId})
          returning status, sync, description, created_at = updated_at as same_time, id is not null as has_id`,
    );
    expect(result.rows).toEqual([
      { status: 'active', sync: 'pending', description: null, same_time: true, has_id: true },
    ]);
  });

  it('Should refuse a workspace name that differs from an existing one only by case (R13)', async () => {
    const error = await rejectionOf(db.insert(workspaces).values({ name: 'Parks', createdByPrincipalId: principalId }));
    expect(error).toMatchObject(violation('23505', 'workspaces_name_lower_key'));
    expect(await db.$count(workspaces)).toBe(1);
  });

  it('Should refuse a second membership for the same workspace and principal (R17, KTD1)', async () => {
    await db.insert(workspaceMembers).values({ workspaceId, principalId, role: 'viewer' });
    const error = await rejectionOf(db.insert(workspaceMembers).values({ workspaceId, principalId, role: 'admin' }));
    expect(error).toMatchObject(violation('23505', 'workspace_members_pkey'));
    expect(await db.select().from(workspaceMembers)).toEqual([
      expect.objectContaining({ role: 'viewer', state: 'active', sync: 'pending' }),
    ]);
  });

  it('Should refuse a second row for the same principal and global role (KTD1)', async () => {
    await db.insert(principalRoles).values({ principalId, role: 'console-admin', sync: 'synced' });
    const error = await rejectionOf(db.insert(principalRoles).values({ principalId, role: 'console-admin' }));
    expect(error).toMatchObject(violation('23505', 'principal_roles_pkey'));
    await db.insert(principalRoles).values({ principalId, role: 'portal-user' });
    expect(await db.$count(principalRoles)).toBe(2);
  });

  it('Should refuse a membership for an unknown workspace or principal, and keep a workspace with members', async () => {
    const unknown = crypto.randomUUID();
    expect(
      await rejectionOf(db.insert(workspaceMembers).values({ workspaceId: unknown, principalId, role: 'editor' })),
    ).toMatchObject(violation('23503', 'workspace_members_workspace_id_workspaces_id_fk'));
    expect(
      await rejectionOf(db.insert(workspaceMembers).values({ workspaceId, principalId: unknown, role: 'editor' })),
    ).toMatchObject(violation('23503', 'workspace_members_principal_id_principals_id_fk'));
    await db.insert(workspaceMembers).values({ workspaceId, principalId, role: 'editor' });
    expect(await rejectionOf(db.delete(workspaces))).toMatchObject(
      violation('23503', 'workspace_members_workspace_id_workspaces_id_fk'),
    );
  });

  it('Should refuse an unknown workspace status, role, state, sync or event kind', async () => {
    const cases: [string, ReturnType<typeof sql>][] = [
      ['workspaces_status_check', sql`update core.workspaces set status = 'deleted'`],
      ['workspaces_sync_check', sql`update core.workspaces set sync = 'done'`],
      [
        'workspace_members_role_check',
        sql`insert into core.workspace_members (workspace_id, principal_id, role)
            values (${workspaceId}, ${principalId}, 'owner')`,
      ],
      [
        'workspace_members_state_check',
        sql`insert into core.workspace_members (workspace_id, principal_id, role, state)
            values (${workspaceId}, ${principalId}, 'admin', 'suspended')`,
      ],
      [
        'principal_roles_role_check',
        sql`insert into core.principal_roles (principal_id, role) values (${principalId}, 'workspace-admin')`,
      ],
      [
        'principal_roles_sync_check',
        sql`insert into core.principal_roles (principal_id, role, sync) values (${principalId}, 'portal-user', 'x')`,
      ],
      [
        'workspace_events_kind_check',
        sql`insert into core.workspace_events (workspace_id, kind, actor_kind) values (${workspaceId}, 'deleted', 'system')`,
      ],
      [
        'authz_cutover_role_check',
        sql`insert into core.authz_cutover (role, holder_count) values ('workspace-admin', 1)`,
      ],
    ];
    const rejections = await Promise.all(cases.map(([, query]) => rejectionOf(db.execute(query))));
    expect(rejections).toMatchObject(cases.map(([constraint]) => checkViolation(constraint)));
  });

  it('Should require an actor principal id for a principal actor and refuse one for the system (R16)', async () => {
    const event = { workspaceId, kind: 'created' } as const;
    const constraint = violation('23514', 'workspace_events_actor_principal_check');
    expect(await rejectionOf(db.insert(workspaceEvents).values({ ...event, actorKind: 'principal' }))).toMatchObject(
      constraint,
    );
    expect(
      await rejectionOf(
        db.insert(workspaceEvents).values({ ...event, actorKind: 'system', actorPrincipalId: principalId }),
      ),
    ).toMatchObject(constraint);
  });

  it('Should keep a workspace’s events after its workspace and actor are deleted (R16)', async () => {
    const actor = { workspaceId, actorKind: 'principal', actorPrincipalId: principalId, actorName: 'Ada' } as const;
    await db.insert(workspaceEvents).values([
      { ...actor, kind: 'created', after: 'parks' },
      { ...actor, kind: 'renamed', before: 'parks', after: 'Parks and Trails' },
      { workspaceId, kind: 'sync-repaired', actorKind: 'system' },
    ]);
    await db.delete(workspaces);
    await db.delete(principals);
    const events = await db.select().from(workspaceEvents).orderBy(workspaceEvents.id);
    expect(events.map((event) => [event.kind, event.workspaceId, event.before, event.after])).toEqual([
      ['created', workspaceId, null, 'parks'],
      ['renamed', workspaceId, 'parks', 'Parks and Trails'],
      ['sync-repaired', workspaceId, null, null],
    ]);
  });

  it('Should record one cutover row per role with its completion time (KTD9)', async () => {
    await db.insert(authzCutover).values({ role: 'console-admin', holderCount: 3 });
    const again = await rejectionOf(db.insert(authzCutover).values({ role: 'console-admin', holderCount: 4 }));
    expect(again).toMatchObject(violation('23505', 'authz_cutover_pkey'));
    expect(await db.select().from(authzCutover)).toEqual([
      { role: 'console-admin', holderCount: 3, completedAt: expect.any(Date) },
    ]);
  });
});
