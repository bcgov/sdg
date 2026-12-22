import { sql, type $Type } from 'drizzle-orm';
import { check, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import type {
  HasDefault,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzDefaultNow,
  UuidColumn,
  UuidPrimaryKey,
} from './column-types.js';
import { coreSchema } from './core-schema.js';
import { quotedList, SYNC_STATES, type SyncState } from './role-sync.js';

/** A workspace is open (`active`) or put away read-only (`archived`); archiving never deletes. */
export const WORKSPACE_STATUSES: readonly ['active', 'archived'] = ['active', 'archived'];
export type WorkspaceStatus = (typeof WORKSPACE_STATUSES)[number];

export type WorkspacesTable = PgTableOf<
  'workspaces',
  {
    id: UuidPrimaryKey;
    name: NotNull<TextColumn>;
    description: TextColumn;
    status: HasDefault<NotNull<$Type<TextColumn, WorkspaceStatus>>>;
    sync: HasDefault<NotNull<$Type<TextColumn, SyncState>>>;
    createdByPrincipalId: NotNull<UuidColumn>;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * A team's workspace. Its name is unique ignoring case. `sync` says whether OpenFGA's `platform` and `archived` tuples
 * for it match `status` yet.
 */
export const workspaces: WorkspacesTable = coreSchema.table(
  'workspaces',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    description: text(),
    status: text().$type<WorkspaceStatus>().notNull().default('active'),
    sync: text().$type<SyncState>().notNull().default('pending'),
    createdByPrincipalId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('workspaces_status_check', sql`${table.status} in (${sql.raw(quotedList(WORKSPACE_STATUSES))})`),
    check('workspaces_sync_check', sql`${table.sync} in (${sql.raw(quotedList(SYNC_STATES))})`),
    uniqueIndex('workspaces_name_lower_key').on(sql`lower(${table.name})`),
  ],
);

export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
