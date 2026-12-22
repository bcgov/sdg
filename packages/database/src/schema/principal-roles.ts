import { sql, type $Type } from 'drizzle-orm';
import { check, index, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import type { HasDefault, NotNull, PgTableOf, TextColumn, TimestamptzDefaultNow, UuidColumn } from './column-types.js';
import { coreSchema } from './core-schema.js';
import { principals } from './principals.js';
import { quotedList, ROLE_STATES, SYNC_STATES, type RoleState, type SyncState } from './role-sync.js';

/** The roles a principal holds across SDG, outside any workspace. */
export const GLOBAL_ROLES: readonly ['console-admin', 'console-staff', 'portal-user'] = [
  'console-admin',
  'console-staff',
  'portal-user',
];
export type GlobalRole = (typeof GLOBAL_ROLES)[number];

export type PrincipalRolesTable = PgTableOf<
  'principal_roles',
  {
    principalId: NotNull<UuidColumn>;
    role: NotNull<$Type<TextColumn, GlobalRole>>;
    state: HasDefault<NotNull<$Type<TextColumn, RoleState>>>;
    sync: HasDefault<NotNull<$Type<TextColumn, SyncState>>>;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * The source of truth for global roles: one row per principal and role. OpenFGA follows it; `sync` says whether it has
 * yet. A `revoked` row stays until OpenFGA confirms the removal, then goes; `role_assignment_events` keeps the history.
 */
export const principalRoles: PrincipalRolesTable = coreSchema.table(
  'principal_roles',
  {
    principalId: uuid()
      .notNull()
      .references(() => principals.id),
    role: text().$type<GlobalRole>().notNull(),
    state: text().$type<RoleState>().notNull().default('active'),
    sync: text().$type<SyncState>().notNull().default('pending'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ name: 'principal_roles_pkey', columns: [table.principalId, table.role] }),
    check('principal_roles_role_check', sql`${table.role} in (${sql.raw(quotedList(GLOBAL_ROLES))})`),
    check('principal_roles_state_check', sql`${table.state} in (${sql.raw(quotedList(ROLE_STATES))})`),
    check('principal_roles_sync_check', sql`${table.sync} in (${sql.raw(quotedList(SYNC_STATES))})`),
    // Who holds a role (admin lists, last-admin counts, drift comparison) without scanning every resident.
    index('principal_roles_role_idx').on(table.role, table.principalId),
    // The rows the sync job still has to push.
    index('principal_roles_pending_idx')
      .on(table.principalId)
      .where(sql`${table.sync} = 'pending'`),
  ],
);

export type PrincipalRole = typeof principalRoles.$inferSelect;
export type NewPrincipalRole = typeof principalRoles.$inferInsert;
