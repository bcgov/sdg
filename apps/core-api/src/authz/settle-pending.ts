import { roleAssignmentEvents } from '@repo/database';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { FRESH_PENDING_MS, pendingRows, settleStale } from './role-assignment-records.js';
import { lockFilterOf, lockKeyOf, lockRoleChange } from './role-locks.js';
import { isWorkspaceRole, roleNamed, type RoleTarget } from './roles.js';

/** One target per lock key with a pending history row older than the fresh window, every role included. */
async function staleTargets(db: Database): Promise<RoleTarget[]> {
  const rows = await db
    .selectDistinct({
      principalId: roleAssignmentEvents.subjectPrincipalId,
      relation: roleAssignmentEvents.relation,
      objectType: roleAssignmentEvents.objectType,
      objectId: roleAssignmentEvents.objectId,
    })
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.status, 'pending'),
        sql`${roleAssignmentEvents.createdAt} <= now() - make_interval(secs => ${FRESH_PENDING_MS / 1000})`,
      ),
    );
  const byKey = new Map<string, RoleTarget>();
  for (const { principalId, relation, objectType, objectId } of rows) {
    const role = roleNamed(relation, objectType, objectId);
    if (role === null) continue;
    const target: RoleTarget = { role, principalId, ...(isWorkspaceRole(role) ? { objectId } : {}) };
    byKey.set(lockKeyOf(target), target);
  }
  return [...byKey.values()];
}

/**
 * Settles one lock key's stale pending rows from what OpenFGA holds, under the same lock and read a change takes (KTD8),
 * so a row the write's re-read couldn't confirm doesn't stay pending until the next change to that key. Rows still in
 * their fresh window are left alone. Resolves to the rows settled, or `unavailable` when OpenFGA didn't answer.
 */
function settleKey(db: Database, client: AuthzClient, target: RoleTarget) {
  return db.transaction(async (tx): Promise<number | 'unavailable'> => {
    await lockRoleChange(tx, lockKeyOf(target));
    const stale = (await pendingRows(tx, target)).filter((row) => !row.fresh);
    if (stale.length === 0) return 0;
    const read = await client.read(lockFilterOf(target), { retry: false });
    if (read.status !== 'ok') return 'unavailable';
    await settleStale(tx, stale, read.tuples);
    return stale.length;
  });
}

/**
 * Settles every stale pending history row, of every role and workspace, one lock key at a time (the whole role for a
 * role-scoped lock, the whole workspace for a workspace's). It settles history only: a row's `sync` is the sync job's.
 */
export async function settleStalePending(db: Database, client: AuthzClient): Promise<number | 'unavailable'> {
  let settled = 0;
  for (const target of await staleTargets(db)) {
    // oxlint-disable-next-line no-await-in-loop -- one lock at a time, as a change would take them.
    const result = await settleKey(db, client, target);
    if (result === 'unavailable') return 'unavailable';
    settled += result;
  }
  return settled;
}
