import { sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { TupleFilter } from './openfga.client.js';
import {
  ROLES,
  targetObject,
  targetTuple,
  userOf,
  type ObjectIdArgs,
  type RoleName,
  type RoleTarget,
} from './roles.js';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * The advisory-lock key for a change to `role` for `principalId` (KTD8): the whole role on its object for console
 * admin (so the last-admin count can't race), the one tuple for portal user and console staff (frequent and
 * independent), and the whole workspace for its roles (`core-api:workspace:<id>`, KTD5).
 */
export function roleLockKey<R extends RoleName>(role: R, principalId: string, ...[objectId]: ObjectIdArgs<R>): string {
  return lockKeyOf({ role, principalId, objectId });
}

/** `roleLockKey` for a change's target. */
export function lockKeyOf(target: RoleTarget): string {
  const { lockScope, relation } = ROLES[target.role];
  if (lockScope === 'object') return `core-api:${targetObject(target)}`;
  const base = `core-api:role:${targetObject(target)}#${relation}`;
  return lockScope === 'role' ? base : `${base}@${userOf(target.principalId)}`;
}

/**
 * What OpenFGA holds under the target's lock key, as a read filter: every holder of a role-scoped role, the one tuple
 * of a tuple-scoped one, or every tuple on the workspace.
 */
export function lockFilterOf(target: RoleTarget): TupleFilter {
  const scope = ROLES[target.role].lockScope;
  if (scope === 'object') return { object: targetObject(target) };
  const { user, ...holders } = targetTuple(target);
  return scope === 'role' ? holders : { ...holders, user };
}

/**
 * Takes the transaction-scoped advisory lock for the key, waiting for any holder. A hash collision between two keys
 * only serializes unrelated changes.
 */
export async function lockRoleChange(tx: Transaction, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
