import { sql, type $Type } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

import type {
  HasDefault,
  IntegerColumn,
  JsonbColumn,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzColumn,
  TimestamptzDefaultNow,
  UuidColumn,
  UuidPrimaryKey,
} from './column-types.js';
import { coreSchema } from './core-schema.js';
import { hasEnglish, type LocalizedText } from './localized-text.js';
import { quotedList } from './role-sync.js';
import { workspaces } from './workspaces.js';

/** How a service's content is entered: by staff in the console, or (later) fetched from another site. */
export const SERVICE_SOURCE_TYPES: readonly ['manual', 'external'] = ['manual', 'external'];
export type ServiceSourceType = (typeof SERVICE_SOURCE_TYPES)[number];

/** Whether residents can see the service's published version. */
export const SERVICE_STATUSES: readonly ['unpublished', 'published'] = ['unpublished', 'published'];
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

/** A version is written as `draft`, waits as `in_review`, and is frozen once `published`, then `superseded`. */
export const SERVICE_VERSION_STATES: readonly ['draft', 'in_review', 'published', 'superseded'] = [
  'draft',
  'in_review',
  'published',
  'superseded',
];
export type ServiceVersionState = (typeof SERVICE_VERSION_STATES)[number];

/** The explicit answer for cost, eligibility and documents (R9). Null means nobody has answered yet. */
export const SERVICE_ANSWERS: readonly ['listed', 'none', 'depends'] = ['listed', 'none', 'depends'];
export type ServiceAnswer = (typeof SERVICE_ANSWERS)[number];

export type ServicesTable = PgTableOf<
  'services',
  {
    id: UuidPrimaryKey;
    workspaceId: NotNull<UuidColumn>;
    sourceType: HasDefault<NotNull<$Type<TextColumn, ServiceSourceType>>>;
    status: HasDefault<NotNull<$Type<TextColumn, ServiceStatus>>>;
    publishedVersionId: UuidColumn;
    firstPublishedAt: TimestamptzColumn;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * A service and whether residents can see it; its content is in `service_versions`. `published_version_id` is the
 * latest published version and stays set after unpublishing, so the service can be published again. A service with a
 * `first_published_at` is never deleted.
 */
export const services: ServicesTable = coreSchema.table(
  'services',
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id),
    sourceType: text().$type<ServiceSourceType>().notNull().default('manual'),
    status: text().$type<ServiceStatus>().notNull().default('unpublished'),
    publishedVersionId: uuid().references((): AnyPgColumn => serviceVersions.id),
    firstPublishedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('services_source_type_check', sql`${table.sourceType} in (${sql.raw(quotedList(SERVICE_SOURCE_TYPES))})`),
    check('services_status_check', sql`${table.status} in (${sql.raw(quotedList(SERVICE_STATUSES))})`),
    check('services_published_check', sql`${table.status} <> 'published' or ${table.publishedVersionId} is not null`),
    check(
      'services_first_published_check',
      sql`(${table.publishedVersionId} is null) = (${table.firstPublishedAt} is null)`,
    ),
    index('services_workspace_id_idx').on(table.workspaceId),
  ],
);

export type ServiceVersionsTable = PgTableOf<
  'service_versions',
  {
    id: UuidPrimaryKey;
    serviceId: NotNull<UuidColumn>;
    state: HasDefault<NotNull<$Type<TextColumn, ServiceVersionState>>>;
    revision: HasDefault<NotNull<IntegerColumn>>;
    name: NotNull<$Type<JsonbColumn, LocalizedText>>;
    description: $Type<JsonbColumn, LocalizedText>;
    processingTime: TextColumn;
    eligibilityAnswer: $Type<TextColumn, ServiceAnswer>;
    documentsAnswer: $Type<TextColumn, ServiceAnswer>;
    costAnswer: $Type<TextColumn, ServiceAnswer>;
    returnComment: TextColumn;
    createdByPrincipalId: UuidColumn;
    editedByPrincipalId: UuidColumn;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
    publishedAt: TimestamptzColumn;
  }
>;

const answers = sql.raw(quotedList(SERVICE_ANSWERS));

/**
 * One version of a service's content, after CPSV-AP's PublicService. Fields that hold one value are columns here; those
 * that repeat are the `service_version_*` tables. `revision` rises with every save, so a save made from an older copy
 * can be refused. The author columns are null on an imported draft.
 */
export const serviceVersions: ServiceVersionsTable = coreSchema.table(
  'service_versions',
  {
    id: uuid().primaryKey().defaultRandom(),
    serviceId: uuid()
      .notNull()
      .references((): AnyPgColumn => services.id, { onDelete: 'cascade' }),
    state: text().$type<ServiceVersionState>().notNull().default('draft'),
    revision: integer().notNull().default(1),
    name: jsonb().$type<LocalizedText>().notNull(),
    description: jsonb().$type<LocalizedText>(),
    processingTime: text(),
    eligibilityAnswer: text().$type<ServiceAnswer>(),
    documentsAnswer: text().$type<ServiceAnswer>(),
    costAnswer: text().$type<ServiceAnswer>(),
    returnComment: text(),
    createdByPrincipalId: uuid(),
    editedByPrincipalId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    publishedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('service_versions_state_check', sql`${table.state} in (${sql.raw(quotedList(SERVICE_VERSION_STATES))})`),
    check('service_versions_name_check', hasEnglish(table.name)),
    check('service_versions_description_check', hasEnglish(table.description)),
    // An xsd:duration of one unit: minutes, hours, days, months or years. Weeks are written as days.
    check(
      'service_versions_processing_time_check',
      sql`${table.processingTime} ~ '^P([1-9][0-9]{0,3}[DMY]|T[1-9][0-9]{0,3}[HM])$'`,
    ),
    check('service_versions_eligibility_answer_check', sql`${table.eligibilityAnswer} in (${answers})`),
    check('service_versions_documents_answer_check', sql`${table.documentsAnswer} in (${answers})`),
    check('service_versions_cost_answer_check', sql`${table.costAnswer} in (${answers})`),
    check(
      'service_versions_published_at_check',
      sql`(${table.state} in ('published', 'superseded')) = (${table.publishedAt} is not null)`,
    ),
    // At most one version being written, and at most one current published version, per service.
    uniqueIndex('service_versions_open_key')
      .on(table.serviceId)
      .where(sql`${table.state} in ('draft', 'in_review')`),
    uniqueIndex('service_versions_published_key')
      .on(table.serviceId)
      .where(sql`${table.state} = 'published'`),
    index('service_versions_service_id_idx').on(table.serviceId),
  ],
);

export type Service = typeof services.$inferSelect;
export type NewService = typeof services.$inferInsert;
export type ServiceVersion = typeof serviceVersions.$inferSelect;
export type NewServiceVersion = typeof serviceVersions.$inferInsert;
