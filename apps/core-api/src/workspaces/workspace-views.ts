import { principals, workspaceMembers, workspaces, type Workspace } from '@repo/database';
import { and, asc, desc, eq, ilike, inArray, sql, type SQL } from 'drizzle-orm';

import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import type { WorkspaceListQuery, WorkspacePage, WorkspaceView } from './workspaces.schemas.js';

type Reader = Pick<Database, 'select'>;

interface Membership {
  workspaceId: string;
  principalId: string;
  role: string;
  displayName: string | null;
}

/** The active memberships of the workspaces, with each member's current name. */
function activeMembers(db: Reader, ids: string[]): Promise<Membership[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      principalId: workspaceMembers.principalId,
      role: workspaceMembers.role,
      displayName: principals.displayName,
    })
    .from(workspaceMembers)
    .leftJoin(principals, eq(principals.id, workspaceMembers.principalId))
    .where(and(inArray(workspaceMembers.workspaceId, ids), eq(workspaceMembers.state, 'active')))
    .orderBy(asc(principals.displayName), asc(workspaceMembers.principalId));
}

/** The creators' current names. */
async function namesOf(db: Reader, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: principals.id, name: principals.displayName })
    .from(principals)
    .where(inArray(principals.id, ids));
  return new Map(rows.map(({ id, name }) => [id, name]));
}

/** The rows as the API answers them (R26): with their admins, member count and creator. */
export async function toViews(db: Reader, rows: Workspace[]): Promise<WorkspaceView[]> {
  const [members, creators] = await Promise.all([
    activeMembers(
      db,
      rows.map(({ id }) => id),
    ),
    namesOf(db, [...new Set(rows.map((row) => row.createdByPrincipalId))]),
  ]);
  return rows.map((row) => {
    const own = members.filter(({ workspaceId }) => workspaceId === row.id);
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      status: row.status,
      sync: row.sync,
      readOnly: row.status === 'archived',
      admins: own
        .filter(({ role }) => role === 'admin')
        .map(({ principalId, displayName }) => ({ principalId, displayName })),
      memberCount: own.length,
      createdBy: {
        principalId: row.createdByPrincipalId,
        displayName: creators.get(row.createdByPrincipalId) ?? null,
      },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

/** One workspace as the API answers it, or undefined when there is none. */
export async function readView(db: Reader, workspaceId: string): Promise<WorkspaceView | undefined> {
  const rows = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId));
  return (await toViews(db, rows))[0];
}

function matching({ q, status }: WorkspaceListQuery): SQL | undefined {
  return and(
    q === undefined ? undefined : ilike(workspaces.name, containsPattern(q)),
    status === undefined ? undefined : eq(workspaces.status, status),
  );
}

async function selectPage(db: Database, query: WorkspaceListQuery, offset: number) {
  const direction = query.order === 'asc' ? asc : desc;
  const column = query.sort === 'name' ? sql`lower(${workspaces.name})` : workspaces.createdAt;
  const rows = await db
    .select({ workspace: workspaces, total: sql<number>`(count(*) over ())::int` })
    .from(workspaces)
    .where(matching(query))
    .orderBy(direction(column), asc(workspaces.id))
    .limit(query.limit)
    .offset(offset);
  return { rows: rows.map(({ workspace }) => workspace), total: rows[0]?.total ?? 0 };
}

/** Every workspace as a numbered page (R26); a past-the-end offset answers the last page. */
export async function listWorkspaces(db: Database, query: WorkspaceListQuery): Promise<WorkspacePage> {
  const { limit } = query;
  let offset = query.offset;
  let page = await selectPage(db, query, offset);
  if (page.rows.length === 0 && offset > 0) {
    const total = await db.$count(workspaces, matching(query));
    offset = clampOffset(offset, limit, total);
    page = await selectPage(db, query, offset);
  }
  return { items: await toViews(db, page.rows), total: page.total, limit, offset };
}
