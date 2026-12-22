import { principals, roleAssignmentEvents } from '@repo/database';
import { and, asc, desc, eq, ilike, inArray, max, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import type { AdminListQuery, AdminPage, AdminSortColumn } from './authz.schemas.js';
import { ROLES } from './roles.js';

const ADMIN = ROLES['console-admin'];

/** Each principal's latest applied console-admin grant. */
const latestGrants = (db: Database) =>
  db
    .select({
      principalId: roleAssignmentEvents.subjectPrincipalId,
      grantedAt: max(roleAssignmentEvents.createdAt).as('granted_at'),
    })
    .from(roleAssignmentEvents)
    .where(
      and(
        eq(roleAssignmentEvents.relation, ADMIN.relation),
        eq(roleAssignmentEvents.objectType, ADMIN.objectType),
        eq(roleAssignmentEvents.objectId, ADMIN.objectId),
        eq(roleAssignmentEvents.action, 'grant'),
        eq(roleAssignmentEvents.status, 'applied'),
      ),
    )
    .groupBy(roleAssignmentEvents.subjectPrincipalId)
    .as('latest_grants');

/** The holders, narrowed by the search on name or email. */
function matching(holderIds: string[], { q }: AdminListQuery): SQL | undefined {
  const pattern = q === undefined ? undefined : containsPattern(q);
  return and(
    inArray(principals.id, holderIds),
    pattern === undefined ? undefined : or(ilike(principals.displayName, pattern), ilike(principals.email, pattern)),
  );
}

async function selectPage(db: Database, holderIds: string[], query: AdminListQuery, offset: number) {
  const grants = latestGrants(db);
  const sortBy: Record<AdminSortColumn, SQLWrapper> = {
    name: principals.displayName,
    email: principals.email,
    grantedAt: grants.grantedAt,
  };
  const direction = query.order === 'asc' ? asc : desc;
  // Nulls (no email, no grant row) sort last either way.
  const column = sql`${sortBy[query.sort]} ${sql.raw(query.order)} nulls last`;
  const rows = await db
    .select({
      principalId: principals.id,
      displayName: principals.displayName,
      email: principals.email,
      grantedAt: grants.grantedAt,
      total: sql<number>`(count(*) over ())::int`,
    })
    .from(principals)
    .leftJoin(grants, eq(grants.principalId, principals.id))
    .where(matching(holderIds, query))
    .orderBy(query.sort === 'name' ? direction(principals.displayName) : column, asc(principals.id))
    .limit(query.limit)
    .offset(offset);
  const items = rows.map(({ total: _total, grantedAt, ...admin }) => ({
    ...admin,
    grantedAt: grantedAt === null ? null : new Date(grantedAt).toISOString(),
  }));
  return { items, total: rows[0]?.total ?? 0 };
}

/**
 * The current console admins (KTD13) as a numbered page: the principals OpenFGA lists as holders, with their latest
 * applied grant. A past-the-end offset answers the last page (R14). A holder with no principal row is left out.
 */
export async function listAdmins(db: Database, holderIds: string[], query: AdminListQuery): Promise<AdminPage> {
  const { limit } = query;
  if (holderIds.length === 0) return { items: [], total: 0, limit, offset: 0 };
  const page = await selectPage(db, holderIds, query, query.offset);
  if (page.items.length > 0 || query.offset === 0) return { ...page, limit, offset: query.offset };
  const total = await db.$count(principals, matching(holderIds, query));
  if (total === 0) return { items: [], total: 0, limit, offset: 0 };
  const offset = clampOffset(query.offset, limit, total);
  return { ...(await selectPage(db, holderIds, query, offset)), limit, offset };
}
