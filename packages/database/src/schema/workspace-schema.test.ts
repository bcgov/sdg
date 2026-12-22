import { CasingCache } from 'drizzle-orm/casing';
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  AUTHZ_CUTOVER_ROLES,
  authzCutover,
  GLOBAL_ROLES,
  principalRoles,
  ROLE_STATES,
  SYNC_STATES,
  WORKSPACE_EVENT_ACTOR_KINDS,
  WORKSPACE_EVENT_KINDS,
  WORKSPACE_ROLES,
  WORKSPACE_STATUSES,
  workspaceEvents,
  workspaceMembers,
  workspaces,
  type AuthzCutover,
  type PrincipalRole,
  type Workspace,
  type WorkspaceEvent,
  type WorkspaceMember,
} from './index.js';

const casing = new CasingCache('snake_case');
const dbName = (column: PgColumn): string => casing.getColumnCasing(column);
const columnNames = (table: PgTable): string[] => getTableConfig(table).columns.map(dbName);

/** Each foreign key as `column -> table.column`. */
const foreignKeys = (table: PgTable): string[] =>
  getTableConfig(table).foreignKeys.map((foreignKey) => {
    const reference = foreignKey.reference();
    const target = getTableConfig(reference.foreignTable).name;
    return `${reference.columns.map(dbName).join()} -> ${target}.${reference.foreignColumns.map(dbName).join()} (${foreignKey.onDelete})`;
  });

const checkNames = (table: PgTable): string[] => getTableConfig(table).checks.map((check) => check.name);

describe('role and workspace schema', () => {
  it('Should list the allowed values of every checked column (R1, R13, R16, R17)', () => {
    expect(GLOBAL_ROLES).toEqual(['console-admin', 'console-staff', 'portal-user']);
    expect(WORKSPACE_ROLES).toEqual(['admin', 'editor', 'viewer']);
    expect(ROLE_STATES).toEqual(['active', 'revoked']);
    expect(SYNC_STATES).toEqual(['synced', 'pending']);
    expect(WORKSPACE_STATUSES).toEqual(['active', 'archived']);
    expect(WORKSPACE_EVENT_KINDS).toEqual([
      'created',
      'renamed',
      'description-changed',
      'archived',
      'restored',
      'sync-repaired',
    ]);
    expect(WORKSPACE_EVENT_ACTOR_KINDS).toEqual(['principal', 'system']);
    expect(AUTHZ_CUTOVER_ROLES).toEqual(['console-admin', 'portal-user']);
  });

  it('Should key principal_roles by principal and role, with state, sync and times (KTD1)', () => {
    expect(columnNames(principalRoles)).toEqual(['principal_id', 'role', 'state', 'sync', 'created_at', 'updated_at']);
    expect(getTableConfig(principalRoles).primaryKeys[0]?.columns.map(dbName)).toEqual(['principal_id', 'role']);
    expect(foreignKeys(principalRoles)).toEqual(['principal_id -> principals.id (no action)']);
    expect(checkNames(principalRoles)).toEqual([
      'principal_roles_role_check',
      'principal_roles_state_check',
      'principal_roles_sync_check',
    ]);
    expectTypeOf<PrincipalRole>().toEqualTypeOf<{
      principalId: string;
      role: 'console-admin' | 'console-staff' | 'portal-user';
      state: 'active' | 'revoked';
      sync: 'synced' | 'pending';
      createdAt: Date;
      updatedAt: Date;
    }>();
  });

  it('Should key workspace_members by workspace and principal, without cascades (R17, KTD1)', () => {
    expect(columnNames(workspaceMembers)).toEqual([
      'workspace_id',
      'principal_id',
      'role',
      'state',
      'sync',
      'created_at',
      'updated_at',
    ]);
    expect(getTableConfig(workspaceMembers).primaryKeys[0]?.columns.map(dbName)).toEqual([
      'workspace_id',
      'principal_id',
    ]);
    expect(foreignKeys(workspaceMembers)).toEqual([
      'workspace_id -> workspaces.id (no action)',
      'principal_id -> principals.id (no action)',
    ]);
    expectTypeOf<WorkspaceMember['role']>().toEqualTypeOf<'admin' | 'editor' | 'viewer'>();
  });

  it('Should give a workspace a name, description, status, sync, creator and times (R13)', () => {
    expect(columnNames(workspaces)).toEqual([
      'id',
      'name',
      'description',
      'status',
      'sync',
      'created_by_principal_id',
      'created_at',
      'updated_at',
    ]);
    expect(checkNames(workspaces)).toEqual(['workspaces_status_check', 'workspaces_sync_check']);
    const [nameIndex] = getTableConfig(workspaces).indexes;
    expect(nameIndex?.config).toMatchObject({ name: 'workspaces_name_lower_key', unique: true });
    expectTypeOf<Workspace['description']>().toEqualTypeOf<string | null>();
    expectTypeOf<Workspace['status']>().toEqualTypeOf<'active' | 'archived'>();
  });

  it('Should keep workspace events without foreign keys, with an actor snapshot and before/after (R16)', () => {
    expect(columnNames(workspaceEvents)).toEqual([
      'id',
      'workspace_id',
      'kind',
      'actor_kind',
      'actor_principal_id',
      'actor_name',
      'before',
      'after',
      'created_at',
    ]);
    expect(getTableConfig(workspaceEvents).columns[0]?.generatedIdentity?.type).toBe('always');
    expect(foreignKeys(workspaceEvents)).toEqual([]);
    expect(checkNames(workspaceEvents)).toEqual([
      'workspace_events_kind_check',
      'workspace_events_actor_kind_check',
      'workspace_events_actor_principal_check',
    ]);
    expectTypeOf<WorkspaceEvent['before']>().toEqualTypeOf<string | null>();
  });

  it('Should key the cutover record by role, with its completion time and holder count (KTD9)', () => {
    expect(columnNames(authzCutover)).toEqual(['role', 'completed_at', 'holder_count']);
    expectTypeOf<AuthzCutover>().toEqualTypeOf<{
      role: 'console-admin' | 'portal-user';
      completedAt: Date;
      holderCount: number;
    }>();
  });
});
