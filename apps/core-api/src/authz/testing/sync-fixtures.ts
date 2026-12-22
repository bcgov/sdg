import {
  authzCutover,
  principalRoles,
  principals,
  roleAssignmentEvents,
  workspaceEvents,
  workspaceMembers,
  workspaces,
  type NewPrincipalRole,
  type RoleAssignmentAction,
  type RoleAssignmentStatus,
} from '@repo/database';

import type { Database } from '../../database/database.module.js';
import { ROLES, targetObjectId, type RoleTarget } from '../roles.js';

/** A principal id for tests: `0b0e6a6e-0000-4000-8000-<n, 12 hex digits>`. */
export const pid = (n: number): string => `0b0e6a6e-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Long enough ago to be past the 30 s fresh window. */
export const STALE = (): Date => new Date(Date.now() - 60_000);

/** Seeds principals by id. */
export async function seedPrincipals(db: Database, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .insert(principals)
    .values(ids.map((id) => ({ id, displayName: `Person ${id.slice(-4)}` })))
    .onConflictDoNothing();
}

/** Seeds a global role row (`active`/`synced` unless given). */
export async function seedRole(db: Database, row: NewPrincipalRole): Promise<void> {
  await db.insert(principalRoles).values({ state: 'active', sync: 'synced', ...row });
}

/** Seeds one history row for the target, created long enough ago to be stale. */
export async function seedHistory(
  db: Database,
  target: RoleTarget,
  action: RoleAssignmentAction,
  status: RoleAssignmentStatus,
  createdAt: Date = STALE(),
): Promise<number> {
  const [row] = await db
    .insert(roleAssignmentEvents)
    .values({
      subjectPrincipalId: target.principalId,
      relation: ROLES[target.role].relation,
      objectType: ROLES[target.role].objectType,
      objectId: targetObjectId(target),
      action,
      status,
      actorKind: 'system',
      createdAt,
    })
    .returning({ id: roleAssignmentEvents.id });
  if (!row) throw new Error('no history row returned');
  return row.id;
}

/** Records both roles' cutover. */
export async function recordCutover(db: Database): Promise<void> {
  await db.insert(authzCutover).values([
    { role: 'console-admin', holderCount: 0 },
    { role: 'portal-user', holderCount: 0 },
  ]);
}

/** Empties every table the sync job touches. */
export async function clearSyncTables(db: Database): Promise<void> {
  await db.delete(workspaceMembers);
  await Promise.all([
    db.delete(principalRoles),
    db.delete(roleAssignmentEvents),
    db.delete(workspaceEvents),
    db.delete(authzCutover),
  ]);
  await db.delete(workspaces);
  await db.delete(principals);
}
