import {
  identities,
  principals,
  roleAssignmentEvents,
  type RoleAssignmentAction,
  type RoleAssignmentEvent,
} from '@repo/database';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { Transaction } from './role-locks.js';
import { objectIdOf, ROLES, type RoleName } from './roles.js';

/** What a grant or revoke records (R13): see `RoleAssignmentsService`. */
export type RoleActor =
  | { kind: 'principal'; principalId: string; name: string }
  | { kind: 'system' }
  | { kind: 'bootstrap'; operator: string };

export interface RoleChange {
  role: RoleName;
  principalId: string;
  actor: RoleActor;
  /** Required by the console and the bootstrap (R7, R10); the system's sign-in grant has none. */
  reason?: string;
  /** Logged with a change left unconfirmed. */
  requestId?: string;
}

/** A pending row younger than this is a change in flight; an older one is settled from OpenFGA (KTD8). */
export const FRESH_PENDING_MS = 30_000;

export interface PendingRow {
  id: number;
  subjectPrincipalId: string;
  action: RoleAssignmentAction;
  fresh: boolean;
}

const pendingColumns = {
  id: roleAssignmentEvents.id,
  subjectPrincipalId: roleAssignmentEvents.subjectPrincipalId,
  action: roleAssignmentEvents.action,
  fresh: sql<boolean>`${roleAssignmentEvents.createdAt} > now() - make_interval(secs => ${FRESH_PENDING_MS / 1000})`,
};

/** The history rows of the role: its relation on its object. */
export function roleRows(role: RoleName): SQL | undefined {
  const { relation, objectType } = ROLES[role];
  return and(
    eq(roleAssignmentEvents.relation, relation),
    eq(roleAssignmentEvents.objectType, objectType),
    eq(roleAssignmentEvents.objectId, objectIdOf(role)),
  );
}

/** The role's applied grants. */
export function appliedGrants(role: RoleName): SQL | undefined {
  return and(roleRows(role), eq(roleAssignmentEvents.action, 'grant'), eq(roleAssignmentEvents.status, 'applied'));
}

/** Whether OpenFGA's state matches what the row asked for, so it can be settled `applied`. */
export const settledAs = (action: RoleAssignmentAction, held: boolean): 'applied' | 'failed' =>
  (action === 'grant') === held ? 'applied' : 'failed';

/** The principal's current name and whether they have signed in to the console; undefined when there is none. */
export async function subjectOf(tx: Transaction, principalId: string) {
  const [row] = await tx
    .select({
      name: principals.displayName,
      console: sql<boolean>`coalesce(bool_or(${identities.consoleSignedInAt} is not null), false)`,
    })
    .from(principals)
    .leftJoin(identities, eq(identities.principalId, principals.id))
    .where(eq(principals.id, principalId))
    .groupBy(principals.id);
  return row;
}

/** The name recorded with the change: the admin's, the bootstrap operator's, or none for the system. */
function actorNameOf(actor: RoleActor): string | null {
  if (actor.kind === 'principal') return actor.name;
  if (actor.kind === 'bootstrap') return actor.operator;
  return null;
}

/** The pending rows under this lock key: the role's for a role-scoped lock, else the one tuple's. */
export function pendingRows(tx: Transaction, role: RoleName, principalId: string): Promise<PendingRow[]> {
  return tx
    .select(pendingColumns)
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.status, 'pending'),
        roleRows(role),
        ROLES[role].lockScope === 'role' ? undefined : eq(roleAssignmentEvents.subjectPrincipalId, principalId),
      ),
    );
}

/** Settles stale pending rows from what OpenFGA holds now (KTD8). */
export async function settleStale(tx: Transaction, stale: PendingRow[], holders: Set<string>): Promise<void> {
  const applied = stale.filter((row) => settledAs(row.action, holders.has(row.subjectPrincipalId)) === 'applied');
  const failed = stale.filter((row) => !applied.includes(row));
  await Promise.all([
    settle(
      tx,
      applied.map(({ id }) => id),
      'applied',
    ),
    settle(
      tx,
      failed.map(({ id }) => id),
      'failed',
    ),
  ]);
}

export function settle(
  db: Database | Transaction,
  ids: number[],
  status: 'applied' | 'failed',
): Promise<RoleAssignmentEvent[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return db
    .update(roleAssignmentEvents)
    .set({ status, settledAt: sql`now()` })
    .where(and(inArray(roleAssignmentEvents.id, ids), eq(roleAssignmentEvents.status, 'pending')))
    .returning();
}

export async function recordPending(
  tx: Transaction,
  action: RoleAssignmentAction,
  { role, principalId, actor, reason }: RoleChange,
): Promise<RoleAssignmentEvent> {
  const { relation, objectType } = ROLES[role];
  const objectId = objectIdOf(role);
  const [event] = await tx
    .insert(roleAssignmentEvents)
    .values({
      subjectPrincipalId: principalId,
      relation,
      objectType,
      objectId,
      action,
      status: 'pending',
      actorKind: actor.kind,
      actorPrincipalId: actor.kind === 'principal' ? actor.principalId : null,
      actorName: actorNameOf(actor),
      reason: reason ?? null,
    })
    .returning();
  if (!event) throw new Error('Inserting the pending role-assignment row returned nothing');
  return event;
}
