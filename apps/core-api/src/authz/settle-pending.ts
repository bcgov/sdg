import { roleAssignmentEvents } from '@repo/database';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { AuthzClient } from './openfga.client.js';
import { FRESH_PENDING_MS, pendingRows, roleRows, settleStale } from './role-assignment-records.js';
import { lockRoleChange, roleLockKey } from './role-locks.js';
import { holderFilter, holdersFilter, principalIdOf, ROLES, type RoleName } from './roles.js';

/** The people with a pending row of the role older than the fresh window, each once. */
async function stalePrincipals(db: Database, role: RoleName): Promise<string[]> {
  const rows = await db
    .selectDistinct({ principalId: roleAssignmentEvents.subjectPrincipalId })
    .from(roleAssignmentEvents)
    .where(
      and(
        roleRows(role),
        eq(roleAssignmentEvents.status, 'pending'),
        sql`${roleAssignmentEvents.createdAt} <= now() - make_interval(secs => ${FRESH_PENDING_MS / 1000})`,
      ),
    );
  return rows.map(({ principalId }) => principalId);
}

/**
 * Settles one lock key's stale pending rows from what OpenFGA holds, under the same lock and read a change takes (KTD8),
 * so a row the write's re-read couldn't confirm doesn't stay pending until the next change to that key. Rows still in
 * their fresh window are left alone. Resolves to the rows settled, or `unavailable` when OpenFGA didn't answer.
 */
function settleKey(db: Database, client: AuthzClient, role: RoleName, principalId: string) {
  return db.transaction(async (tx): Promise<number | 'unavailable'> => {
    await lockRoleChange(tx, roleLockKey(role, principalId));
    const stale = (await pendingRows(tx, role, principalId)).filter((row) => !row.fresh);
    if (stale.length === 0) return 0;
    const filter = ROLES[role].lockScope === 'role' ? holdersFilter(role) : holderFilter(role, principalId);
    const read = await client.read(filter, { retry: false });
    if (read.status !== 'ok') return 'unavailable';
    await settleStale(tx, stale, new Set(read.tuples.flatMap(({ user }) => principalIdOf(user) ?? [])));
    return stale.length;
  });
}

/** Settles every stale pending row of the role: one lock key at a time, the whole role at once for a role-scoped lock. */
export async function settleStalePending(
  db: Database,
  client: AuthzClient,
  role: RoleName,
): Promise<number | 'unavailable'> {
  const principals = await stalePrincipals(db, role);
  const keys = ROLES[role].lockScope === 'role' ? principals.slice(0, 1) : principals;
  let settled = 0;
  for (const principalId of keys) {
    // oxlint-disable-next-line no-await-in-loop -- one lock at a time, as a change would take them.
    const result = await settleKey(db, client, role, principalId);
    if (result === 'unavailable') return 'unavailable';
    settled += result;
  }
  return settled;
}
