import { sql, type $Type } from 'drizzle-orm';
import { check, integer, text, timestamp } from 'drizzle-orm/pg-core';

import type {
  IntegerColumn,
  IsPrimaryKey,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzDefaultNow,
} from './column-types.js';
import { coreSchema } from './core-schema.js';
import { quotedList } from './role-sync.js';

/** The global roles copied from OpenFGA at cutover; every other role starts in the tables. */
export const AUTHZ_CUTOVER_ROLES: readonly ['console-admin', 'portal-user'] = ['console-admin', 'portal-user'];
export type AuthzCutoverRole = (typeof AUTHZ_CUTOVER_ROLES)[number];

export type AuthzCutoverTable = PgTableOf<
  'authz_cutover',
  {
    role: IsPrimaryKey<NotNull<$Type<TextColumn, AuthzCutoverRole>>>;
    completedAt: TimestamptzDefaultNow;
    holderCount: NotNull<IntegerColumn>;
  }
>;

/**
 * One row per role whose holders `authz-copy` copied from OpenFGA into `principal_roles`, written only when both hold
 * the same principals. Until a role has its row, reads of it stay on OpenFGA and the sync job removes none of it.
 */
export const authzCutover: AuthzCutoverTable = coreSchema.table(
  'authz_cutover',
  {
    role: text().$type<AuthzCutoverRole>().primaryKey(),
    completedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    holderCount: integer().notNull(),
  },
  (table) => [check('authz_cutover_role_check', sql`${table.role} in (${sql.raw(quotedList(AUTHZ_CUTOVER_ROLES))})`)],
);

export type AuthzCutover = typeof authzCutover.$inferSelect;
export type NewAuthzCutover = typeof authzCutover.$inferInsert;
