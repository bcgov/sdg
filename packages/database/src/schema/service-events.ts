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

/** What happened to a service (R22). */
export const SERVICE_EVENT_KINDS: readonly [
  'created',
  'imported',
  'draft-started',
  'submitted',
  'withdrawn',
  'returned',
  'published',
  'unpublished',
  'republished',
  'draft-discarded',
  'moved',
  'deleted',
] = [
  'created',
  'imported',
  'draft-started',
  'submitted',
  'withdrawn',
  'returned',
  'published',
  'unpublished',
  'republished',
  'draft-discarded',
  'moved',
  'deleted',
];
export type ServiceEventKind = (typeof SERVICE_EVENT_KINDS)[number];

/** Who did it: a signed-in principal, or an operator running the import command. */
export const SERVICE_EVENT_ACTOR_KINDS: readonly ['principal', 'bootstrap'] = ['principal', 'bootstrap'];
export type ServiceEventActorKind = (typeof SERVICE_EVENT_ACTOR_KINDS)[number];

export type ServiceEventsTable = PgTableOf<
  'service_events',
  {
    id: IsIdentity<IsPrimaryKey<NotNull<BigIntColumn>>, 'always'>;
    serviceId: NotNull<UuidColumn>;
    versionId: UuidColumn;
    kind: NotNull<$Type<TextColumn, ServiceEventKind>>;
    serviceName: NotNull<TextColumn>;
    actorKind: NotNull<$Type<TextColumn, ServiceEventActorKind>>;
    actorPrincipalId: UuidColumn;
    actorName: TextColumn;
    authorPrincipalId: UuidColumn;
    authorName: TextColumn;
    reason: TextColumn;
    before: TextColumn;
    after: TextColumn;
    createdAt: TimestamptzDefaultNow;
  }
>;

/**
 * A service's history: one row per step, with a snapshot of its name and of who took the step. `author_*` is who last
 * saved the version, set on `published`, so a self-published guide shows. `reason` holds a return's comment or an
 * import's reason, and `before`/`after` the workspace names of a move. No foreign keys, so it outlives a deleted
 * service. `id` orders it.
 */
export const serviceEvents: ServiceEventsTable = coreSchema.table(
  'service_events',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    serviceId: uuid().notNull(),
    versionId: uuid(),
    kind: text().$type<ServiceEventKind>().notNull(),
    serviceName: text().notNull(),
    actorKind: text().$type<ServiceEventActorKind>().notNull(),
    actorPrincipalId: uuid(),
    actorName: text(),
    authorPrincipalId: uuid(),
    authorName: text(),
    reason: text(),
    before: text(),
    after: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('service_events_kind_check', sql`${table.kind} in (${sql.raw(quotedList(SERVICE_EVENT_KINDS))})`),
    check(
      'service_events_actor_kind_check',
      sql`${table.actorKind} in (${sql.raw(quotedList(SERVICE_EVENT_ACTOR_KINDS))})`,
    ),
    check(
      'service_events_actor_principal_check',
      sql`(${table.actorKind} = 'principal') = (${table.actorPrincipalId} is not null)`,
    ),
    index('service_events_service_id_idx').on(table.serviceId, table.id),
  ],
);

export type ServiceEvent = typeof serviceEvents.$inferSelect;
export type NewServiceEvent = typeof serviceEvents.$inferInsert;
