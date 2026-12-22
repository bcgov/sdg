import { sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { objectOf, ROLES, userOf, type RoleName } from './roles.js';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * The advisory-lock key for a change to `role` for `principalId` (KTD8): the whole role on its object for console
 * admin (so the last-admin count can't race), the one tuple for portal user (frequent and independent).
 */
export function roleLockKey(role: RoleName, principalId: string): string {
  const base = `core-api:role:${objectOf(role)}#${ROLES[role].relation}`;
  return ROLES[role].lockScope === 'role' ? base : `${base}@${userOf(principalId)}`;
}

/**
 * Takes the transaction-scoped advisory lock for the key, waiting for any holder. A hash collision between two keys
 * only serializes unrelated changes.
 */
export async function lockRoleChange(tx: Transaction, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
