import { sql, type $Type } from 'drizzle-orm';
import { bigint, check, index, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import type {
  BigIntColumn,
  IsIdentity,
  IsPrimaryKey,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzColumn,
  TimestamptzDefaultNow,
  UuidColumn,
} from './column-types.js';
import { coreSchema } from './core-schema.js';

/** Whether a role was given or taken away. */
export const ROLE_ASSIGNMENT_ACTIONS: readonly ['grant', 'revoke'] = ['grant', 'revoke'];
export type RoleAssignmentAction = (typeof ROLE_ASSIGNMENT_ACTIONS)[number];

/**
 * Where the change stands in OpenFGA: written first as `pending`, then settled as `applied`, or `failed` when it is
 * saved but not yet in OpenFGA. `abandoned` marks a `failed` row from before migration 0005, when `failed` meant the
 * change never happened: it stays in the table as history but is never shown or applied.
 */
export const ROLE_ASSIGNMENT_STATUSES: readonly ['pending', 'applied', 'failed', 'abandoned'] = [
  'pending',
  'applied',
  'failed',
  'abandoned',
];
export type RoleAssignmentStatus = (typeof ROLE_ASSIGNMENT_STATUSES)[number];

/** Who made the change: a signed-in principal, the system itself, or the bootstrap of the first administrator. */
export const ROLE_ASSIGNMENT_ACTOR_KINDS: readonly ['principal', 'system', 'bootstrap'] = [
  'principal',
  'system',
  'bootstrap',
];
export type RoleAssignmentActorKind = (typeof ROLE_ASSIGNMENT_ACTOR_KINDS)[number];

export type RoleAssignmentEventsTable = PgTableOf<
  'role_assignment_events',
  {
    id: IsIdentity<IsPrimaryKey<NotNull<BigIntColumn>>, 'always'>;
    subjectPrincipalId: NotNull<UuidColumn>;
    relation: NotNull<TextColumn>;
    objectType: NotNull<TextColumn>;
    objectId: NotNull<TextColumn>;
    action: NotNull<$Type<TextColumn, RoleAssignmentAction>>;
    status: NotNull<$Type<TextColumn, RoleAssignmentStatus>>;
    actorKind: NotNull<$Type<TextColumn, RoleAssignmentActorKind>>;
    actorPrincipalId: UuidColumn;
    actorName: TextColumn;
    reason: TextColumn;
    createdAt: TimestamptzDefaultNow;
    settledAt: TimestamptzColumn;
  }
>;

const quoted = (values: readonly string[]): string => values.map((value) => `'${value}'`).join(', ');
const actionList = quoted(ROLE_ASSIGNMENT_ACTIONS);
const statusList = quoted(ROLE_ASSIGNMENT_STATUSES);
const actorKindList = quoted(ROLE_ASSIGNMENT_ACTOR_KINDS);

/**
 * The roles' history: one row per grant or revoke of `relation` on `object_type:object_id` for a principal, with its
 * status in OpenFGA and who made it (a principal's id and a snapshot of their name, or the system, or the bootstrap
 * with the operator's name). No foreign keys, so the history outlives the principals it names. `id` orders the log.
 */
export const roleAssignmentEvents: RoleAssignmentEventsTable = coreSchema.table(
  'role_assignment_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    subjectPrincipalId: uuid().notNull(),
    relation: text().notNull(),
    objectType: text().notNull(),
    objectId: text().notNull(),
    action: text().$type<RoleAssignmentAction>().notNull(),
    status: text().$type<RoleAssignmentStatus>().notNull(),
    actorKind: text().$type<RoleAssignmentActorKind>().notNull(),
    actorPrincipalId: uuid(),
    actorName: text(),
    reason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    settledAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('role_assignment_events_action_check', sql`${table.action} in (${sql.raw(actionList)})`),
    check('role_assignment_events_status_check', sql`${table.status} in (${sql.raw(statusList)})`),
    check('role_assignment_events_actor_kind_check', sql`${table.actorKind} in (${sql.raw(actorKindList)})`),
    // A principal actor names themselves by id; the system and the bootstrap have none.
    check(
      'role_assignment_events_actor_principal_check',
      sql`(${table.actorKind} = 'principal') = (${table.actorPrincipalId} is not null)`,
    ),
    // One person's history, newest first by id (cursor lists).
    index('role_assignment_events_subject_id_idx').on(table.subjectPrincipalId, table.id),
    // One object's history by time (a workspace's Activity, keyed by created_at then id).
    index('role_assignment_events_object_created_at_idx').on(
      table.objectType,
      table.objectId,
      table.createdAt,
      table.id,
    ),
    // The pending changes for one relation tuple.
    index('role_assignment_events_pending_idx')
      .on(table.relation, table.objectType, table.objectId, table.subjectPrincipalId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export type RoleAssignmentEvent = typeof roleAssignmentEvents.$inferSelect;
export type NewRoleAssignmentEvent = typeof roleAssignmentEvents.$inferInsert;
