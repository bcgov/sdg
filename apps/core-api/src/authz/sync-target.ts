import { workspaceMembers } from '@repo/database';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { tupleKey, type AuthzClient, type TupleChanges, type TupleKey } from './openfga.client.js';
import { pendingRows } from './role-assignment-records.js';
import { lockKeyOf, lockRoleChange, type Transaction } from './role-locks.js';
import { currentTuples, readBackFilter, type PushTarget } from './role-push.js';
import { confirmPushed, globalRows, readsTables } from './role-store.js';
import { isWorkspaceRole, ROLES, targetObjectId, workspaceRoleOf, type RoleName, type RoleTarget } from './roles.js';
import { consoleAdminGrantRecorded, recordSynced } from './sync-history.js';

/**
 * `pushed`: OpenFGA now holds the saved state, `changes` written. `matched`: it already did. `skipped`: a change under
 * the lock key is in flight (fresh pending history). `refused`: a console admin tuple with no
 * recorded grant behind it, or OpenFGA refused the write (4xx); the row stays pending and the run goes on.
 * `not-cut-over`: no row for a role OpenFGA still decides, so nothing to push. `unavailable`: OpenFGA didn't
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
  const [row] = await globalRows(tx, target.role, target.principalId);
  if (!row) return 'absent';
  return row.state === 'active' ? target.role : null;
}

/** The part of `desired` OpenFGA doesn't hold yet: writes it lacks, deletes it has. */
export function missingChanges(held: readonly TupleKey[], { writes = [], deletes = [] }: TupleChanges): TupleChanges {
  const present = new Set(held.map(tupleKey));
  const toWrite = writes.filter((tuple) => !present.has(tupleKey(tuple)));
  const toDelete = deletes.filter((tuple) => present.has(tupleKey(tuple)));
  return { ...(toWrite.length ? { writes: toWrite } : {}), ...(toDelete.length ? { deletes: toDelete } : {}) };
}

const isEmpty = ({ writes = [], deletes = [] }: TupleChanges): boolean => writes.length + deletes.length === 0;

const grantsConsoleAdmin = ({ writes = [] }: TupleChanges): boolean =>
  writes.some(({ relation, object }) => relation === ROLES['console-admin'].relation && object === 'console:sdg');

/** What the policy lets through of the missing changes; `removalsHeld` when it kept deletes back. */
function allowedChanges(missing: TupleChanges, policy: SyncPolicy): { changes: TupleChanges; removalsHeld: boolean } {
  const removalsHeld = !policy.removals && (missing.deletes?.length ?? 0) > 0;
  if (!removalsHeld) return { changes: missing, removalsHeld };
  return { changes: missing.writes ? { writes: missing.writes } : {}, removalsHeld };
}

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
  const { changes, removalsHeld } = allowedChanges(missingChanges(read.tuples, currentTuples(push)), policy);
  if (grantsConsoleAdmin(changes) && !(await consoleAdminGrantRecorded(tx, target.principalId))) {
    return { status: 'refused' };
  }
  const written = isEmpty(changes) ? 'applied' : await client.write(changes);
  if (written === 'refused') return { status: 'refused' };
  if (written !== 'applied') return { status: 'unavailable' };
  await recordSynced(tx, push, changes);
  if (!removalsHeld) await confirmPushed(tx, push);
  return isEmpty(changes) ? { status: 'matched' } : { status: 'pushed', changes };
}

/**
 * Brings OpenFGA in line with one person's saved role on one object: under the lock a change takes, re-reads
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
