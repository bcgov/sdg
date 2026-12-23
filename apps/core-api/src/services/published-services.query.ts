import { services, serviceVersions } from '@repo/database';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';

import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import { toServiceGuide } from './public-service.mapper.js';
import { readVersions } from './service-content.js';
import type { PublicServicePage, PublicServiceQuery, ServiceGuide } from './services.shared.schemas.js';

const englishName = sql`${serviceVersions.name} ->> 'en'`;
const englishDescription = sql`${serviceVersions.description} ->> 'en'`;

/** Only what residents can read: the current version of a service that is on the portal now (R30). */
const isPublished = eq(services.status, 'published');
const currentVersion = eq(serviceVersions.id, services.publishedVersionId);

function matching({ q }: PublicServiceQuery) {
  if (q === undefined) return isPublished;
  const pattern = containsPattern(q);
  return and(isPublished, or(ilike(englishName, pattern), ilike(englishDescription, pattern)));
}

async function selectPage(db: Database, query: PublicServiceQuery, offset: number) {
  const direction = query.order === 'asc' ? asc : desc;
  const rows = await db
    .select({
      id: services.id,
      name: serviceVersions.name,
      description: serviceVersions.description,
      total: sql<number>`(count(*) over ())::int`,
    })
    .from(services)
    .innerJoin(serviceVersions, currentVersion)
    .where(matching(query))
    .orderBy(direction(sql`lower(${englishName})`), asc(services.id))
    .limit(query.limit)
    .offset(offset);
  const items = rows.map(({ id, name, description }) => ({ id, name, description }));
  return { items, total: rows[0]?.total ?? 0 };
}

async function countPublished(db: Database, query: PublicServiceQuery): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(services)
    .innerJoin(serviceVersions, currentVersion)
    .where(matching(query));
  return row?.total ?? 0;
}

/** A page of the services on the portal (R29). */
export async function listPublishedServices(db: Database, query: PublicServiceQuery): Promise<PublicServicePage> {
  const { limit } = query;
  let offset = query.offset;
  let page = await selectPage(db, query, offset);
  if (page.items.length === 0 && offset > 0) {
    offset = clampOffset(offset, limit, await countPublished(db, query));
    page = await selectPage(db, query, offset);
  }
  return { ...page, limit, offset };
}

/** A service's guide while it is on the portal, or undefined (R27, R30). */
export async function readPublishedService(db: Database, serviceId: string): Promise<ServiceGuide | undefined> {
  const current = db
    .select({ id: services.publishedVersionId })
    .from(services)
    .where(and(eq(services.id, serviceId), isPublished));
  const [stored] = await readVersions(db, inArray(serviceVersions.id, current));
  return stored && toServiceGuide(stored);
}

/** The services on the portal that belong to a workspace, under the names residents see (R25). */
export function publishedInWorkspace(
  db: Pick<Database, 'select'>,
  workspaceId: string,
): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: services.id, name: sql<string>`${englishName}` })
    .from(services)
    .innerJoin(serviceVersions, currentVersion)
    .where(and(eq(services.workspaceId, workspaceId), isPublished))
    .orderBy(asc(sql`lower(${englishName})`), asc(services.id));
}
