import { workspaces, type RoleAssignmentAction, type WorkspaceMember } from '@repo/database';
import { eq } from 'drizzle-orm';

import type { AuthzClient, TupleKey } from './openfga.client.js';
import { settleStale, type PendingRow, type RoleChange } from './role-assignment-records.js';
import { decideGlobal, decideMember, type Decision } from './role-decision.js';
import { lockFilterOf, type Transaction } from './role-locks.js';
import { globalView, holdsConsoleAdmin, memberRows, saveGlobal, saveMember } from './role-store.js';
import {
  isWorkspaceRole,
  memberRoleOf,
  ROLES,
  targetObjectId,
  type GlobalRoleName,
  type RoleName,
  type WorkspaceRoleName,
} from './roles.js';

/** A `Decision`, or `unavailable` when OpenFGA had to be read to decide and couldn't be. */
export type Decided = Decision | { kind: 'unavailable' };

/**
 * Settles the stale pending history rows under the lock key from OpenFGA, from tuples already read or one read
 * now. When OpenFGA can't be read they stay pending: the tables decide, so they no longer block the change.
 */
async function settleStaleRows(
  tx: Transaction,
  client: AuthzClient,
  change: RoleChange,
  stale: PendingRow[],
  tuples: TupleKey[] | null,
): Promise<void> {
  if (stale.length === 0) return;
  let held = tuples;
  if (held === null) {
    const read = await client.read(lockFilterOf(change), { retry: false });
    if (read.status !== 'ok') return;
    held = read.tuples;
  }
  await settleStale(tx, stale, held);
}

/**
 * Whether the actor holds, in the tables, the role the change needs: console admin for a global role, and
 * for a workspace role an active admin row there, console admin, or their own membership to leave. A
 * removal that is pending doesn't count, even while OpenFGA still admits them. The system and bootstrap may.
 */
async function actorMay(
  tx: Transaction,
  client: AuthzClient,
  action: RoleAssignmentAction,
  change: RoleChange,
  context: { consoleAdmins?: Set<string>; members?: WorkspaceMember[] },
): Promise<boolean | 'unavailable'> {
  const { actor } = change;
  if (actor.kind !== 'principal') return true;
  if (context.consoleAdmins) return context.consoleAdmins.has(actor.principalId);
  if (context.members) {
    const own = context.members.find(({ principalId }) => principalId === actor.principalId);
    if (own?.state === 'active' && own.role === 'admin') return true;
    if (action === 'revoke' && actor.principalId === change.principalId) return true;
  }
  return holdsConsoleAdmin(tx, client, actor.principalId);
}

/** Refuses a change the actor may not make; passes every other decision through. */
async function checkActor(decision: Decision, may: () => Promise<boolean | 'unavailable'>): Promise<Decided> {
  if (decision.kind !== 'proceed') return decision;
  const allowed = await may();
  if (allowed === 'unavailable') return { kind: 'unavailable' };
  return allowed ? decision : { kind: 'refused', reason: 'actor-role-required' };
}

/** Whether the workspace is archived in the tables, read under its lock. */
async function isArchived(tx: Transaction, workspaceId: string): Promise<boolean> {
  const [row] = await tx.select({ status: workspaces.status }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return row?.status === 'archived';
}

/** A workspace role: refused while the workspace is archived (it is read-only), then decided from its members. */
async function decideWorkspace(
  tx: Transaction,
  client: AuthzClient,
  action: RoleAssignmentAction,
  change: RoleChange & { role: WorkspaceRoleName },
  stale: PendingRow[],
): Promise<Decided> {
  const workspaceId = targetObjectId(change);
  const [members, archived] = await Promise.all([memberRows(tx, workspaceId), isArchived(tx, workspaceId)]);
  await settleStaleRows(tx, client, change, stale, null);
  if (archived) return { kind: 'refused', reason: 'workspace-archived' };
  const member = members.find(({ principalId }) => principalId === change.principalId);
  const admins = members.filter(({ state, role }) => state === 'active' && role === 'admin').length;
  const decision = decideMember(action, change.role, member, admins);
  return checkActor(decision, () => actorMay(tx, client, action, change, { members }));
}

async function decideGlobalRole(
  tx: Transaction,
  client: AuthzClient,
  action: RoleAssignmentAction,
  change: RoleChange & { role: GlobalRoleName },
  stale: PendingRow[],
): Promise<Decided> {
  const view = await globalView(tx, client, change.role, change.principalId);
  if (view === 'unavailable') return { kind: 'unavailable' };
  await settleStaleRows(tx, client, change, stale, view.tuples);
  const decision = decideGlobal(action, change.role, view);
  const consoleAdmins = ROLES[change.role].lockScope === 'role' ? view.holders : undefined;
  return checkActor(decision, () => actorMay(tx, client, action, change, { consoleAdmins }));
}

/**
 * Decides a change under its lock from the saved roles: unchanged, then the last-admin rule, then the actor's
 * own role. Stale pending history under the key is settled first. Before cutover, console admin and portal user
 * also read OpenFGA, and `unavailable` means it couldn't be read.
 */
export function decideUnderLock(
  tx: Transaction,
  client: AuthzClient,
  action: RoleAssignmentAction,
  change: RoleChange,
  pending: PendingRow[],
): Promise<Decided> {
  const { role } = change;
  if (isWorkspaceRole(role)) return decideWorkspace(tx, client, action, { ...change, role }, pending);
  return decideGlobalRole(tx, client, action, { ...change, role }, pending);
}

/** Saves the decided state: the person's role on the object (`held`), or its removal, waiting for OpenFGA. */
export async function saveDecision(tx: Transaction, change: RoleChange, held: RoleName | null): Promise<void> {
  const state = held === null ? 'revoked' : 'active';
  const { role, principalId } = change;
  if (isWorkspaceRole(role)) {
    const kept = held !== null && isWorkspaceRole(held) ? held : role;
    const workspaceId = targetObjectId(change);
    await saveMember(tx, { workspaceId, principalId, role: memberRoleOf(kept), state });
    return;
  }
  await saveGlobal(tx, role, principalId, state);
}
