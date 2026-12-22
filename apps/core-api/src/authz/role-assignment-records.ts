import {
  identities,
  principals,
  roleAssignmentEvents,
  type RoleAssignmentAction,
  type RoleAssignmentEvent,
} from '@repo/database';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { TupleKey } from './openfga.client.js';
import type { Transaction } from './role-locks.js';
import { ROLES, targetObjectId, userOf, type ObjectIdArgs, type RoleName, type RoleTarget } from './roles.js';

/** What a grant or revoke records (R13): see `RoleAssignmentsService`. */
export type RoleActor =
  | { kind: 'principal'; principalId: string; name: string }
  | { kind: 'system' }
  | { kind: 'bootstrap'; operator: string };

/** A grant or revoke of `role` for `principalId`, on the workspace `objectId` for a workspace role. */
export interface RoleChange extends RoleTarget {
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
  relation: string;
  action: RoleAssignmentAction;
  fresh: boolean;
}

const pendingColumns = {
  id: roleAssignmentEvents.id,
  subjectPrincipalId: roleAssignmentEvents.subjectPrincipalId,
  relation: roleAssignmentEvents.relation,
  action: roleAssignmentEvents.action,
  fresh: sql<boolean>`${roleAssignmentEvents.createdAt} > now() - make_interval(secs => ${FRESH_PENDING_MS / 1000})`,
};

/** The history rows on the target role's object, of every relation. */
function objectRows(target: Omit<RoleTarget, 'principalId'>): SQL | undefined {
  return and(
    eq(roleAssignmentEvents.objectType, ROLES[target.role].objectType),
    eq(roleAssignmentEvents.objectId, targetObjectId(target)),
  );
}

/** The history rows of the target role: its relation on its object. */
const targetRoleRows = (target: Omit<RoleTarget, 'principalId'>): SQL | undefined =>
  and(eq(roleAssignmentEvents.relation, ROLES[target.role].relation), objectRows(target));

/** The history rows of the role: its relation on its object. */
export function roleRows<R extends RoleName>(role: R, ...[objectId]: ObjectIdArgs<R>): SQL | undefined {
  return targetRoleRows({ role, objectId });
}

/** The role's applied grants. */
export function appliedGrants<R extends RoleName>(role: R, ...objectId: ObjectIdArgs<R>): SQL | undefined {
  return and(
    roleRows(role, ...objectId),
    eq(roleAssignmentEvents.action, 'grant'),
    eq(roleAssignmentEvents.status, 'applied'),
  );
}

/** The history rows under the target's lock key: the role's, the one person's role, or the whole workspace's. */
function lockKeyRows(target: RoleTarget): SQL | undefined {
  const { role, principalId } = target;
  const scope = ROLES[role].lockScope;
  if (scope === 'object') return objectRows(target);
  const rows = targetRoleRows(target);
  return scope === 'role' ? rows : and(rows, eq(roleAssignmentEvents.subjectPrincipalId, principalId));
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

/** The pending history rows under the target's lock key (KTD8, KTD5). */
export function pendingRows(tx: Transaction, target: RoleTarget): Promise<PendingRow[]> {
  return tx
    .select(pendingColumns)
    .from(roleAssignmentEvents)
    .where(and(eq(roleAssignmentEvents.status, 'pending'), lockKeyRows(target)));
}

/**
 * Settles stale pending rows from the tuples OpenFGA holds under their lock key now (KTD8): `applied` when OpenFGA
 * shows what the row asked for, else `failed`, which since KTD2 means "saved, not yet in OpenFGA".
 */
export async function settleStale(tx: Transaction, stale: PendingRow[], tuples: readonly TupleKey[]): Promise<void> {
  const held = new Set(tuples.map(({ user, relation }) => `${relation}@${user}`));
  const holds = (row: PendingRow) => held.has(`${row.relation}@${userOf(row.subjectPrincipalId)}`);
  const applied = stale.filter((row) => settledAs(row.action, holds(row)) === 'applied');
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

/** Records one grant or revoke of `role` (the change's own, or the role a workspace member had) as `pending`. */
export async function recordPending(
  tx: Transaction,
  action: RoleAssignmentAction,
  change: RoleChange,
  role: RoleName = change.role,
): Promise<RoleAssignmentEvent> {
  const { principalId, actor, reason } = change;
  const { relation, objectType } = ROLES[role];
  const objectId = targetObjectId({ ...change, role });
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
