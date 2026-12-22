import { sql, type $Type } from 'drizzle-orm';
import { bigint, check, index, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import type {
  BigIntColumn,
  IsIdentity,
  IsPrimaryKey,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzDefaultNow,
  UuidColumn,
} from './column-types.js';
import { coreSchema } from './core-schema.js';
import { quotedList } from './role-sync.js';

/** What happened to a workspace. `sync-repaired` is the sync job fixing its OpenFGA tuples. */
export const WORKSPACE_EVENT_KINDS: readonly [
  'created',
  'renamed',
  'description-changed',
  'archived',
  'restored',
  'sync-repaired',
] = ['created', 'renamed', 'description-changed', 'archived', 'restored', 'sync-repaired'];
export type WorkspaceEventKind = (typeof WORKSPACE_EVENT_KINDS)[number];

/** Who made the change: a signed-in principal, or the system (the sync job). */
export const WORKSPACE_EVENT_ACTOR_KINDS: readonly ['principal', 'system'] = ['principal', 'system'];
export type WorkspaceEventActorKind = (typeof WORKSPACE_EVENT_ACTOR_KINDS)[number];

export type WorkspaceEventsTable = PgTableOf<
  'workspace_events',
  {
    id: IsIdentity<IsPrimaryKey<NotNull<BigIntColumn>>, 'always'>;
    workspaceId: NotNull<UuidColumn>;
    kind: NotNull<$Type<TextColumn, WorkspaceEventKind>>;
    actorKind: NotNull<$Type<TextColumn, WorkspaceEventActorKind>>;
    actorPrincipalId: UuidColumn;
    actorName: TextColumn;
    before: TextColumn;
    after: TextColumn;
    createdAt: TimestamptzDefaultNow;
  }
>;

/**
 * A workspace's history: one row per change, with who made it (a principal's id and a snapshot of their name, or the
 * system) and the value before and after. No foreign keys, so the history outlives the rows it names. `id` orders it.
 */
export const workspaceEvents: WorkspaceEventsTable = coreSchema.table(
  'workspace_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    workspaceId: uuid().notNull(),
    kind: text().$type<WorkspaceEventKind>().notNull(),
    actorKind: text().$type<WorkspaceEventActorKind>().notNull(),
    actorPrincipalId: uuid(),
    actorName: text(),
    before: text(),
    after: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('workspace_events_kind_check', sql`${table.kind} in (${sql.raw(quotedList(WORKSPACE_EVENT_KINDS))})`),
    check(
      'workspace_events_actor_kind_check',
      sql`${table.actorKind} in (${sql.raw(quotedList(WORKSPACE_EVENT_ACTOR_KINDS))})`,
    ),
    // A principal actor names themselves by id; the system has none.
    check(
      'workspace_events_actor_principal_check',
      sql`(${table.actorKind} = 'principal') = (${table.actorPrincipalId} is not null)`,
    ),
    // One workspace's activity, newest first by id (cursor lists).
    index('workspace_events_workspace_id_idx').on(table.workspaceId, table.id),
  ],
);

export type WorkspaceEvent = typeof workspaceEvents.$inferSelect;
export type NewWorkspaceEvent = typeof workspaceEvents.$inferInsert;
