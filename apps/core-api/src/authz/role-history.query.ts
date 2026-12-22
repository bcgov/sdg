import {
  principals,
  roleAssignmentEvents,
  type RoleAssignmentAction,
  type RoleAssignmentActorKind,
  type RoleAssignmentEvent,
} from '@repo/database';
import { and, asc, desc, eq, gt, inArray, lt, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { ROLES, roleNamed, type RoleName } from './roles.js';

/**
 * One grant or revoke (R13, R17). `status` is `unconfirmed` while the row is pending in OpenFGA (KTD7). `actor.name` is
 * the snapshot taken at the change (the operator's username for `bootstrap`, null for `system`); `subject.name` is the
 * person's current name, null once the principal is gone.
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

/** Failed rows changed nothing in OpenFGA, so the history leaves them out. */
const shown = inArray(roleAssignmentEvents.status, ['applied', 'pending']);

export function toRoleEventView(event: RoleAssignmentEvent, subjectName: string | null): RoleEventView {
  return {
    id: event.id,
    role: roleNamed(event.relation, event.objectType, event.objectId),
    relation: event.relation,
    object: `${event.objectType}:${event.objectId}`,
    action: event.action,
    status: event.status === 'applied' ? 'applied' : 'unconfirmed',
    subject: { principalId: event.subjectPrincipalId, name: subjectName },
    actor: { kind: event.actorKind, principalId: event.actorPrincipalId, name: event.actorName },
    reason: event.reason,
    createdAt: event.createdAt.toISOString(),
  };
}

/** Up to `limit + 1` events, so the caller can tell whether more exist on the side being read. */
async function readEvents(db: Database, where: SQL | undefined, order: 'asc' | 'desc', limit: number) {
  const rows = await db
    .select({ event: roleAssignmentEvents, subjectName: principals.displayName })
    .from(roleAssignmentEvents)
    .leftJoin(principals, eq(principals.id, roleAssignmentEvents.subjectPrincipalId))
    .where(and(shown, where))
    .orderBy(order === 'asc' ? asc(id) : desc(id))
    .limit(limit + 1);
  const items = rows.slice(0, limit).map(({ event, subjectName }) => toRoleEventView(event, subjectName));
  return { items, more: rows.length > limit };
}

async function exists(db: Database, where: SQL | undefined): Promise<boolean> {
  return (await db.select({ id }).from(roleAssignmentEvents).where(and(shown, where)).limit(1)).length > 0;
}

/**
 * Every grant and revoke newest first, optionally for one person (R17, R18), as `flag-history.query.ts` reads flags.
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
 * Whether the history holds an `applied` grant of the role to the person: KTD9 tells a portal session that predates
 * the release (401, sign in again) from one whose role is missing for another reason (503).
 */
export async function hasAppliedGrant(db: Database, principalId: string, role: RoleName): Promise<boolean> {
  const { relation, objectType, objectId } = ROLES[role];
  const rows = await db
    .select({ id })
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.subjectPrincipalId, principalId),
        eq(roleAssignmentEvents.relation, relation),
        eq(roleAssignmentEvents.objectType, objectType),
        eq(roleAssignmentEvents.objectId, objectId),
        eq(roleAssignmentEvents.action, 'grant'),
        eq(roleAssignmentEvents.status, 'applied'),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
