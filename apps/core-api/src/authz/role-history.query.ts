import {
  principals,
  roleAssignmentEvents,
  workspaces,
  type RoleAssignmentAction,
  type RoleAssignmentActorKind,
  type RoleAssignmentEvent,
} from '@repo/database';
import { and, asc, desc, eq, gt, lt, ne, sql, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { appliedGrants } from './role-assignment-records.js';
import { roleNamed, type RoleName } from './roles.js';

/**
 * One grant or revoke. `status` is `unconfirmed` until OpenFGA has the change: while it is being pushed
 * (`pending`) and once it is saved but the push failed (`failed`), for the sync job to apply. `abandoned` rows (from
 * before migration 0005, when `failed` meant nothing changed) are never shown: see `shownEvents`. `actor.name` is
 * the snapshot taken at the change (the operator's username for `bootstrap`, null for `system`); `subject.name` is the
 * person's current name, null once the principal is gone. `workspace` is the workspace of a workspace role, with its
 * current name, and null for a global role.
 */
export interface RoleEventView {
  id: number;
  /** null for a relation this release has no role for. */
  role: RoleName | null;
  relation: string;
  /** `console:sdg` */
  object: string;
  action: RoleAssignmentAction;
  status: 'applied' | 'unconfirmed';
  subject: { principalId: string; name: string | null };
  workspace: { id: string; name: string | null } | null;
  actor: { kind: RoleAssignmentActorKind; principalId: string | null; name: string | null };
  reason: string | null;
  createdAt: string;
}

/** A cursor-list query (`cursorQuerySchema({ principalId })`): `before` reads older ids, `after` newer. */
export interface RoleHistoryQuery {
  limit: number;
  before?: number;
  after?: number;
  principalId?: string;
}

/** `{ items, older, newer }`: the ids to pass as `before` or `after`, null at that end. */
export interface RoleHistoryPage {
  items: RoleEventView[];
  older: number | null;
  newer: number | null;
}

const { id } = roleAssignmentEvents;

/** The rows a history shows: all but `abandoned` ones, changes from before 0005 that never happened. */
export const shownEvents: SQL = ne(roleAssignmentEvents.status, 'abandoned');

/** The workspace a history row names, joined for its current name: none for a global role's row. */
export const workspaceOfEvent = and(
  eq(roleAssignmentEvents.objectType, 'workspace'),
  sql`${workspaces.id}::text = ${roleAssignmentEvents.objectId}`,
);

export function toRoleEventView(
  event: RoleAssignmentEvent,
  subjectName: string | null,
  workspaceName: string | null = null,
): RoleEventView {
  return {
    id: event.id,
    role: roleNamed(event.relation, event.objectType, event.objectId),
    relation: event.relation,
    object: `${event.objectType}:${event.objectId}`,
    action: event.action,
    status: event.status === 'applied' ? 'applied' : 'unconfirmed',
    subject: { principalId: event.subjectPrincipalId, name: subjectName },
    workspace: event.objectType === 'workspace' ? { id: event.objectId, name: workspaceName } : null,
    actor: { kind: event.actorKind, principalId: event.actorPrincipalId, name: event.actorName },
    reason: event.reason,
    createdAt: event.createdAt.toISOString(),
  };
}

/** Up to `limit + 1` events, so the caller can tell whether more exist on the side being read. */
async function readEvents(db: Database, where: SQL | undefined, order: 'asc' | 'desc', limit: number) {
  const rows = await db
    .select({ event: roleAssignmentEvents, subjectName: principals.displayName, workspaceName: workspaces.name })
    .from(roleAssignmentEvents)
    .leftJoin(principals, eq(principals.id, roleAssignmentEvents.subjectPrincipalId))
    .leftJoin(workspaces, workspaceOfEvent)
    .where(and(shownEvents, where))
    .orderBy(order === 'asc' ? asc(id) : desc(id))
    .limit(limit + 1);
  const items = rows
    .slice(0, limit)
    .map(({ event, subjectName, workspaceName }) => toRoleEventView(event, subjectName, workspaceName));
  return { items, more: rows.length > limit };
}

async function exists(db: Database, where: SQL | undefined): Promise<boolean> {
  return (await db.select({ id }).from(roleAssignmentEvents).where(and(shownEvents, where)).limit(1)).length > 0;
}

/**
 * Every grant and revoke newest first, workspace roles included, optionally for one person, as
 * `flag-history.query.ts` reads flags.
 * An `after` read that reaches the newest events answers the newest page, as with no cursor.
 */
export async function readRoleHistory(
  db: Database,
  { principalId, limit, before, after }: RoleHistoryQuery,
): Promise<RoleHistoryPage> {
  const ofSubject = principalId === undefined ? undefined : eq(roleAssignmentEvents.subjectPrincipalId, principalId);
  if (after !== undefined) {
    const newer = await readEvents(db, and(ofSubject, gt(id, after)), 'asc', limit);
    const oldest = newer.items[0]?.id;
    if (newer.more && oldest !== undefined) {
      const items = newer.items.toReversed();
      const older = (await exists(db, and(ofSubject, lt(id, oldest)))) ? oldest : null;
      return { items, older, newer: items[0]?.id ?? null };
    }
  }
  const page = await readEvents(db, and(ofSubject, before === undefined ? undefined : lt(id, before)), 'desc', limit);
  const newest = page.items[0]?.id;
  if (newest === undefined) return { items: [], older: null, newer: null };
  const newer = before !== undefined && (await exists(db, and(ofSubject, gt(id, newest)))) ? newest : null;
  return { items: page.items, older: page.more ? (page.items.at(-1)?.id ?? null) : null, newer };
}

/**
 * Whether the history holds an `applied` grant of the role to the person: it tells a portal session that predates
 * the release (401, sign in again) from one whose role is missing for another reason (503).
 */
export async function hasAppliedGrant(db: Database, principalId: string, role: RoleName): Promise<boolean> {
  const rows = await db
    .select({ id })
    .from(roleAssignmentEvents)
    .where(and(eq(roleAssignmentEvents.subjectPrincipalId, principalId), appliedGrants(role)))
    .limit(1);
  return rows.length > 0;
}
