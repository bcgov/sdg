import { roleAssignmentEvents, type RoleAssignmentAction } from '@repo/database';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import type { TupleChanges, TupleKey } from './openfga.client.js';
import type { Transaction } from './role-locks.js';
import type { PushTarget } from './role-push.js';
import { isWorkspaceRole, ROLES, targetObjectId, WORKSPACE_ROLE_NAMES, type RoleTarget } from './roles.js';

/** The reason the sync job records with the history rows it writes. */
export const SYNC_REASON = 'authz-reconcile --repair';

interface HistoryRow {
  id: number;
  relation: string;
  action: RoleAssignmentAction;
  status: string;
}

/** The relations a push for the target covers: the global role's, or all three on a workspace. */
const coveredRelations = (target: RoleTarget): string[] =>
  isWorkspaceRole(target.role)
    ? WORKSPACE_ROLE_NAMES.map((role) => ROLES[role].relation)
    : [ROLES[target.role].relation];

/** The target's object columns: `console`/`sdg`, `workspace`/`<id>`. */
const objectColumns = (target: RoleTarget) => ({
  objectType: ROLES[target.role].objectType,
  objectId: targetObjectId(target),
});

/**
 * The `failed` rows newer than their relation's latest `applied` row (KTD2): changes saved but not yet in OpenFGA.
 * Older `failed` rows predate an applied change, or are from before the tables, when `failed` meant "nothing changed".
 */
async function unsettledRows(tx: Transaction, target: RoleTarget): Promise<HistoryRow[]> {
  const { objectType, objectId } = objectColumns(target);
  const rows = await tx
    .select({
      id: roleAssignmentEvents.id,
      relation: roleAssignmentEvents.relation,
      action: roleAssignmentEvents.action,
      status: roleAssignmentEvents.status,
    })
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.subjectPrincipalId, target.principalId),
        eq(roleAssignmentEvents.objectType, objectType),
        eq(roleAssignmentEvents.objectId, objectId),
        inArray(roleAssignmentEvents.relation, coveredRelations(target)),
      ),
    )
    .orderBy(roleAssignmentEvents.id);
  const lastApplied = new Map<string, number>();
  for (const row of rows) if (row.status === 'applied') lastApplied.set(row.relation, row.id);
  return rows.filter((row) => row.status === 'failed' && row.id > (lastApplied.get(row.relation) ?? 0));
}

const changed = ({ writes = [], deletes = [] }: TupleChanges): { tuple: TupleKey; action: RoleAssignmentAction }[] => [
  ...deletes.map((tuple) => ({ tuple, action: 'revoke' as const })),
  ...writes.map((tuple) => ({ tuple, action: 'grant' as const })),
];

/**
 * Records that OpenFGA now holds the target's saved state (KTD7): each saved change not yet in OpenFGA is settled
 * `applied`, and each tuple the job changed with no such change behind it gets a `system` row of its own.
 */
export async function recordSynced(tx: Transaction, target: PushTarget, changes: TupleChanges): Promise<void> {
  const unsettled = await unsettledRows(tx, target);
  const uncovered = changed(changes).filter(
    ({ tuple, action }) => !unsettled.some((row) => row.relation === tuple.relation && row.action === action),
  );
  if (unsettled.length > 0) {
    await tx
      .update(roleAssignmentEvents)
      .set({ status: 'applied', settledAt: sql`now()` })
      .where(
        and(
          inArray(
            roleAssignmentEvents.id,
            unsettled.map(({ id }) => id),
          ),
          eq(roleAssignmentEvents.status, 'failed'),
        ),
      );
  }
  if (uncovered.length === 0) return;
  const { objectType, objectId } = objectColumns(target);
  await tx.insert(roleAssignmentEvents).values(
    uncovered.map(({ tuple, action }) => ({
      subjectPrincipalId: target.principalId,
      relation: tuple.relation,
      objectType,
      objectId,
      action,
      status: 'applied' as const,
      actorKind: 'system' as const,
      reason: SYNC_REASON,
      settledAt: sql`now()`,
    })),
  );
}

/**
 * Whether the sync job may add the person's console admin tuple (KTD10): only when their latest console-admin history
 * row is an `applied` or `failed` grant, so a row written straight into the table can't grant the top role.
 */
export async function consoleAdminGrantRecorded(tx: Transaction, principalId: string): Promise<boolean> {
  const { relation, objectType, objectId } = ROLES['console-admin'];
  const [latest] = await tx
    .select({ action: roleAssignmentEvents.action, status: roleAssignmentEvents.status })
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.subjectPrincipalId, principalId),
        eq(roleAssignmentEvents.relation, relation),
        eq(roleAssignmentEvents.objectType, objectType),
        eq(roleAssignmentEvents.objectId, objectId),
      ),
    )
    .orderBy(desc(roleAssignmentEvents.id))
    .limit(1);
  return latest?.action === 'grant' && (latest.status === 'applied' || latest.status === 'failed');
}
