import { principals, workspaceMembers, type RoleState, type SyncState, type WorkspaceRole } from '@repo/database';
import { and, asc, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';

import { clampOffset, containsPattern } from '../../common/list-query.js';
import type { Database } from '../../database/database.module.js';
import type { MemberListQuery, MemberPage, MemberView } from './members.schemas.js';

type Reader = Pick<Database, 'select'>;

const columns = {
  principalId: workspaceMembers.principalId,
  displayName: principals.displayName,
  email: principals.email,
  role: workspaceMembers.role,
  state: workspaceMembers.state,
  sync: workspaceMembers.sync,
  total: sql<number>`(count(*) over ())::int`,
};

interface Row {
  principalId: string;
  displayName: string;
  email: string | null;
  role: WorkspaceRole;
  state: RoleState;
  sync: SyncState;
}

/** Which change OpenFGA hasn't taken yet: a revoked row exists only until it confirms the removal (KTD3). */
function pendingOf({ state, sync }: Row): MemberView['pending'] {
  if (state === 'revoked') return 'removal';
  return sync === 'pending' ? 'access' : null;
}

function toView(row: Row): MemberView {
  const { principalId, displayName, email, role } = row;
  return { principalId, displayName, email, role, pending: pendingOf(row) };
}

/**
 * The workspace's rows: its members, and those whose removal OpenFGA hasn't confirmed. Console admins acting through
 * R19 have no row, so they never appear.
 */
const ofWorkspace = (workspaceId: string, q: string | undefined): SQL | undefined =>
  and(
    eq(workspaceMembers.workspaceId, workspaceId),
    or(eq(workspaceMembers.state, 'active'), eq(workspaceMembers.sync, 'pending')),
    q === undefined
      ? undefined
      : or(ilike(principals.displayName, containsPattern(q)), ilike(principals.email, containsPattern(q))),
  );

const SORT_COLUMNS = {
  name: sql`lower(${principals.displayName})`,
  email: sql`lower(${principals.email})`,
  role: workspaceMembers.role,
} as const;

async function selectPage(db: Reader, workspaceId: string, query: MemberListQuery, offset: number) {
  const direction = query.order === 'asc' ? asc : desc;
  const rows = await db
    .select(columns)
    .from(workspaceMembers)
    .innerJoin(principals, eq(principals.id, workspaceMembers.principalId))
    .where(ofWorkspace(workspaceId, query.q))
    .orderBy(direction(SORT_COLUMNS[query.sort]), asc(workspaceMembers.principalId))
    .limit(query.limit)
    .offset(offset);
  return { items: rows.map(toView), total: rows[0]?.total ?? 0 };
}

/** The workspace's members as a numbered page (R26, R27); a past-the-end offset answers the last page. */
export async function listMembers(
  db: Reader,
  workspaceId: string,
  query: MemberListQuery,
): Promise<Omit<MemberPage, 'readOnly'>> {
  const { limit } = query;
  let offset = query.offset;
  let page = await selectPage(db, workspaceId, query, offset);
  if (page.items.length === 0 && offset > 0) {
    const [count] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(workspaceMembers)
      .innerJoin(principals, eq(principals.id, workspaceMembers.principalId))
      .where(ofWorkspace(workspaceId, query.q));
    offset = clampOffset(offset, limit, count?.total ?? 0);
    page = await selectPage(db, workspaceId, query, offset);
  }
  return { ...page, limit, offset };
}

/** One person's row in the workspace as the API answers it, or undefined once they are no longer a member. */
export async function readMember(
  db: Reader,
  workspaceId: string,
  principalId: string,
): Promise<MemberView | undefined> {
  const [row] = await db
    .select(columns)
    .from(workspaceMembers)
    .innerJoin(principals, eq(principals.id, workspaceMembers.principalId))
    .where(and(ofWorkspace(workspaceId, undefined), eq(workspaceMembers.principalId, principalId)));
  return row && toView(row);
}
