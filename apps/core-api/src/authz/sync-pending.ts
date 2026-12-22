import { principalRoles, workspaceMembers, workspaces } from '@repo/database';
import { eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { objectOf, workspaceRoleOf, type RoleName, type RoleTarget } from './roles.js';
import type { Fix } from './sync-findings.js';
import { workspaceObject } from './sync-workspace.js';

/** A row waiting for OpenFGA (`sync = pending`): a saved removal, a saved grant, or a workspace's status. */
export interface PendingItem {
  fix: Fix;
  removal: boolean;
  role: RoleName | null;
  object: string;
  principal: string;
  detail: string;
  updatedAt: Date;
}

/**
 * Every pending row, removals first (R4): revoked role and membership rows, then workspaces (an archive takes access
 * away), then grants. Each push re-reads its row under the lock, so this list only says what to look at.
 */
export async function pendingItems(db: Database): Promise<PendingItem[]> {
  const [roles, members, spaces] = await Promise.all([
    db.select().from(principalRoles).where(eq(principalRoles.sync, 'pending')),
    db.select().from(workspaceMembers).where(eq(workspaceMembers.sync, 'pending')),
    db.select().from(workspaces).where(eq(workspaces.sync, 'pending')),
  ]);
  const roleItems = roles.map((row): PendingItem => {
    const target: RoleTarget = { role: row.role, principalId: row.principalId };
    const detail = `${row.state} row`;
    return {
      fix: { kind: 'role', target },
      removal: row.state === 'revoked',
      role: row.role,
      object: objectOf(row.role),
      principal: row.principalId,
      detail,
      updatedAt: row.updatedAt,
    };
  });
  const memberItems = members.map((row): PendingItem => {
    const role = workspaceRoleOf(row.role);
    const target: RoleTarget = { role, principalId: row.principalId, objectId: row.workspaceId };
    const detail = `${row.state} membership`;
    return {
      fix: { kind: 'role', target },
      removal: row.state === 'revoked',
      role,
      object: workspaceObject(row.workspaceId),
      principal: row.principalId,
      detail,
      updatedAt: row.updatedAt,
    };
  });
  const spaceItems = spaces.map((row): PendingItem => ({
    fix: { kind: 'workspace', workspaceId: row.id },
    removal: false,
    role: null,
    object: workspaceObject(row.id),
    principal: '',
    detail: `${row.status} workspace`,
    updatedAt: row.updatedAt,
  }));
  const rows = [...roleItems, ...memberItems];
  return [...rows.filter((item) => item.removal), ...spaceItems, ...rows.filter((item) => !item.removal)];
}
