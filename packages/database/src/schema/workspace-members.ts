import { sql, type $Type } from 'drizzle-orm';
import { check, index, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import type { HasDefault, NotNull, PgTableOf, TextColumn, TimestamptzDefaultNow, UuidColumn } from './column-types.js';
import { coreSchema } from './core-schema.js';
import { principals } from './principals.js';
import { quotedList, ROLE_STATES, SYNC_STATES, type RoleState, type SyncState } from './role-sync.js';
import { workspaces } from './workspaces.js';

/** The role a member holds in a workspace; a person holds at most one per workspace. */
export const WORKSPACE_ROLES: readonly ['admin', 'editor', 'viewer'] = ['admin', 'editor', 'viewer'];
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export type WorkspaceMembersTable = PgTableOf<
  'workspace_members',
  {
    workspaceId: NotNull<UuidColumn>;
    principalId: NotNull<UuidColumn>;
    role: NotNull<$Type<TextColumn, WorkspaceRole>>;
    state: HasDefault<NotNull<$Type<TextColumn, RoleState>>>;
    sync: HasDefault<NotNull<$Type<TextColumn, SyncState>>>;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * The source of truth for workspace roles: one row per workspace and principal, so one role each. OpenFGA follows it,
 * as for `principal_roles`. The workspace key has no cascade, because archiving never deletes a workspace.
 */
export const workspaceMembers: WorkspaceMembersTable = coreSchema.table(
  'workspace_members',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id),
    principalId: uuid()
      .notNull()
      .references(() => principals.id),
    role: text().$type<WorkspaceRole>().notNull(),
    state: text().$type<RoleState>().notNull().default('active'),
    sync: text().$type<SyncState>().notNull().default('pending'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ name: 'workspace_members_pkey', columns: [table.workspaceId, table.principalId] }),
    check('workspace_members_role_check', sql`${table.role} in (${sql.raw(quotedList(WORKSPACE_ROLES))})`),
    check('workspace_members_state_check', sql`${table.state} in (${sql.raw(quotedList(ROLE_STATES))})`),
    check('workspace_members_sync_check', sql`${table.sync} in (${sql.raw(quotedList(SYNC_STATES))})`),
    // A person's workspaces (the switcher).
    index('workspace_members_principal_id_idx').on(table.principalId),
  ],
);

export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type NewWorkspaceMember = typeof workspaceMembers.$inferInsert;
