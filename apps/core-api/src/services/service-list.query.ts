import { principals, services, serviceVersions } from '@repo/database';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import { displayStateOf, openStateOf, personOf } from './service-views.js';
import type { DisplayState, ServiceListQuery, ServicePage } from './services.schemas.js';

const open = alias(serviceVersions, 'open_version');
const published = alias(serviceVersions, 'published_version');

const shownName = sql<(typeof serviceVersions.$inferSelect)['name']>`coalesce(${open.name}, ${published.name})`;
const englishName = sql`${shownName} ->> 'en'`;
/** The open version has nobody when it was imported, so this must not fall back to the published one's. */
const editedBy = sql<
  string | null
>`case when ${open.id} is null then ${published.editedByPrincipalId} else ${open.editedByPrincipalId} end`;

/** The services shown in a state, or with an open version in it. */
const IN_STATE: Readonly<Record<DisplayState, SQL | undefined>> = {
  draft: and(eq(open.state, 'draft'), isNull(open.returnComment)),
  returned: and(eq(open.state, 'draft'), isNotNull(open.returnComment)),
  in_review: eq(open.state, 'in_review'),
  published: eq(services.status, 'published'),
  unpublished: and(eq(services.status, 'unpublished'), isNull(open.id)),
};

const matching = (workspaceId: string, { q, state }: ServiceListQuery): SQL | undefined =>
  and(
    eq(services.workspaceId, workspaceId),
    q === undefined ? undefined : ilike(englishName, containsPattern(q)),
    state === undefined ? undefined : IN_STATE[state],
  );

const openJoin = and(eq(open.serviceId, services.id), inArray(open.state, ['draft', 'in_review']));
const publishedJoin = eq(published.id, services.publishedVersionId);

async function selectPage(db: Database, workspaceId: string, query: ServiceListQuery, offset: number) {
  const direction = query.order === 'asc' ? asc : desc;
  const column = query.sort === 'name' ? sql`lower(${englishName})` : services.updatedAt;
  const rows = await db
    .select({
      id: services.id,
      name: shownName,
      status: services.status,
      updatedAt: services.updatedAt,
      open: { id: open.id, state: open.state, returnComment: open.returnComment },
      editorId: principals.id,
      editorName: principals.displayName,
      total: sql<number>`(count(*) over ())::int`,
    })
    .from(services)
    .leftJoin(open, openJoin)
    .leftJoin(published, publishedJoin)
    .leftJoin(principals, eq(principals.id, editedBy))
    .where(matching(workspaceId, query))
    .orderBy(direction(column), asc(services.id))
    .limit(query.limit)
    .offset(offset);
  const items = rows.map((row) => {
    const openState = openStateOf(row.open);
    return {
      id: row.id,
      name: row.name,
      state: displayStateOf(row.status, openState),
      status: row.status,
      openState,
      updatedAt: row.updatedAt.toISOString(),
      editedBy: personOf(row.editorId, row.editorName),
    };
  });
  return { items, total: rows[0]?.total ?? 0 };
}

async function countServices(db: Database, workspaceId: string, query: ServiceListQuery): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(services)
    .leftJoin(open, openJoin)
    .leftJoin(published, publishedJoin)
    .where(matching(workspaceId, query));
  return row?.total ?? 0;
}

/** A page of the workspace's services (R21). */
export async function listServices(db: Database, workspaceId: string, query: ServiceListQuery): Promise<ServicePage> {
  const { limit } = query;
  let offset = query.offset;
  let page = await selectPage(db, workspaceId, query, offset);
  if (page.items.length === 0 && offset > 0) {
    offset = clampOffset(offset, limit, await countServices(db, workspaceId, query));
    page = await selectPage(db, workspaceId, query, offset);
  }
  return { ...page, limit, offset };
}
