import { principalRoles, workspaceMembers, type GlobalRole } from '@repo/database';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient, TupleChanges, TupleKey } from './openfga.client.js';
import { pendingRows } from './role-assignment-records.js';
import { lockKeyOf, lockRoleChange, type Transaction } from './role-locks.js';
import { currentTuples, readBackFilter, type PushTarget } from './role-push.js';
import { confirmPushed, readsTables } from './role-store.js';
import { isWorkspaceRole, ROLES, targetObjectId, workspaceRoleOf, type RoleName, type RoleTarget } from './roles.js';
import { consoleAdminGrantRecorded, recordSynced } from './sync-history.js';

/**
 * `pushed`: OpenFGA now holds the saved state, `changes` written. `matched`: it already did. `skipped`: a change under
 * the lock key is in flight (fresh pending history). `refused`: a console admin tuple KTD10 doesn't allow.
 * `not-cut-over`: no row for a role OpenFGA still decides (KTD9), so nothing to push. `unavailable`: OpenFGA didn't
 * answer, or didn't confirm the write; the row stays pending.
 */
export type SyncResult =
  | { status: 'pushed'; changes: TupleChanges }
  | { status: 'matched' | 'skipped' | 'refused' | 'not-cut-over' | 'unavailable' };

export interface SyncPolicy {
  /**
   * Whether tuples with no active row behind them may be deleted. Always for a pending row (a saved removal); for a
   * drift fix, only while the run is under its removal threshold.
   */
  removals: boolean;
}

/** The target's saved role on its object, read under the lock: its role, null for a revoked row, or `absent`. */
async function savedHeld(tx: Transaction, target: RoleTarget): Promise<RoleName | null | 'absent'> {
  if (isWorkspaceRole(target.role)) {
    const [row] = await tx
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, targetObjectId(target)),
          eq(workspaceMembers.principalId, target.principalId),
        ),
      );
    if (!row) return 'absent';
    return row.state === 'active' ? workspaceRoleOf(row.role) : null;
  }
  const role: GlobalRole = target.role;
  const [row] = await tx
    .select()
    .from(principalRoles)
    .where(and(eq(principalRoles.principalId, target.principalId), eq(principalRoles.role, role)));
  if (!row) return 'absent';
  return row.state === 'active' ? target.role : null;
}

const keyOf = ({ user, relation, object }: TupleKey): string => `${object}#${relation}@${user}`;

/** The part of `desired` OpenFGA doesn't hold yet: writes it lacks, deletes it has. */
export function missingChanges(held: readonly TupleKey[], { writes = [], deletes = [] }: TupleChanges): TupleChanges {
  const present = new Set(held.map(keyOf));
  const toWrite = writes.filter((tuple) => !present.has(keyOf(tuple)));
  const toDelete = deletes.filter((tuple) => present.has(keyOf(tuple)));
  return { ...(toWrite.length ? { writes: toWrite } : {}), ...(toDelete.length ? { deletes: toDelete } : {}) };
}

const isEmpty = ({ writes = [], deletes = [] }: TupleChanges): boolean => writes.length + deletes.length === 0;

const grantsConsoleAdmin = ({ writes = [] }: TupleChanges): boolean =>
  writes.some(({ relation, object }) => relation === ROLES['console-admin'].relation && object === 'console:sdg');

/** Reads, decides and writes one target under its lock; see `syncRole`. */
async function syncLocked(
  tx: Transaction,
  client: AuthzClient,
  target: RoleTarget,
  policy: SyncPolicy,
): Promise<SyncResult> {
  await lockRoleChange(tx, lockKeyOf(target));
  if ((await pendingRows(tx, target)).some((row) => row.fresh)) return { status: 'skipped' };
  const saved = await savedHeld(tx, target);
  if (saved === 'absent' && !(await readsTables(tx, target.role))) return { status: 'not-cut-over' };
  const push: PushTarget = { ...target, held: saved === 'absent' ? null : saved };
  const read = await client.read(readBackFilter(target));
  if (read.status !== 'ok') return { status: 'unavailable' };
  const missing = missingChanges(read.tuples, currentTuples(push));
  const removalsHeld = !policy.removals && (missing.deletes?.length ?? 0) > 0;
  const changes: TupleChanges = removalsHeld ? (missing.writes ? { writes: missing.writes } : {}) : missing;
  if (grantsConsoleAdmin(changes) && !(await consoleAdminGrantRecorded(tx, target.principalId))) {
    return { status: 'refused' };
  }
  if (!isEmpty(changes) && (await client.write(changes)) !== 'applied') return { status: 'unavailable' };
  await recordSynced(tx, push, changes);
  if (!removalsHeld) await confirmPushed(tx, push);
  return isEmpty(changes) ? { status: 'matched' } : { status: 'pushed', changes };
}

/**
 * Brings OpenFGA in line with one person's saved role on one object (KTD7): under the lock a change takes, re-reads
 * the row, so a change committed since the run listed it wins, and writes only what OpenFGA lacks of that state.
 * Records it in role history and marks the row synced (deleting a confirmed revoked row).
 */
export function syncRole(
  db: Database,
  client: AuthzClient,
  target: RoleTarget,
  policy: SyncPolicy,
): Promise<SyncResult> {
  return db.transaction((tx) => syncLocked(tx, client, target, policy));
}
