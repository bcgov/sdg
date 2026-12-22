import { sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { objectOf, ROLES, userOf, type ObjectIdArgs, type RoleName } from './roles.js';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * The advisory-lock key for a change to `role` for `principalId` (KTD8): the whole role on its object for console
 * admin (so the last-admin count can't race), the one tuple for portal user and console staff (frequent and
 * independent), and the whole workspace for its roles (`core-api:workspace:<id>`, KTD5).
 */
export function roleLockKey<R extends RoleName>(role: R, principalId: string, ...objectId: ObjectIdArgs<R>): string {
  const { lockScope, relation } = ROLES[role];
  if (lockScope === 'object') return `core-api:${objectOf(role, ...objectId)}`;
  const base = `core-api:role:${objectOf(role, ...objectId)}#${relation}`;
  return lockScope === 'role' ? base : `${base}@${userOf(principalId)}`;
}

/**
 * Takes the transaction-scoped advisory lock for the key, waiting for any holder. A hash collision between two keys
 * only serializes unrelated changes.
 */
export async function lockRoleChange(tx: Transaction, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
