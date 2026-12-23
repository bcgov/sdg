import { serviceEvents, type ServiceEvent } from '@repo/database';
import { and, asc, desc, eq, gt, lt, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import { personOf } from './service-views.js';
import type { ServiceEventView, ServiceHistoryPage, ServiceHistoryQuery } from './services.schemas.js';

const { id } = serviceEvents;

const toView = (event: ServiceEvent): ServiceEventView => ({
  id: event.id,
  kind: event.kind,
  at: event.createdAt.toISOString(),
  actor: { kind: event.actorKind, id: event.actorPrincipalId, name: event.actorName },
  author: personOf(event.authorPrincipalId, event.authorName),
  reason: event.reason,
  before: event.before,
  after: event.after,
  versionId: event.versionId,
});

/** Up to `limit` events, and whether more exist on the side being read. */
async function readEvents(db: Database, where: SQL | undefined, order: 'asc' | 'desc', limit: number) {
  const rows = await db
    .select()
    .from(serviceEvents)
    .where(where)
    .orderBy(order === 'asc' ? asc(id) : desc(id))
    .limit(limit + 1);
  return { items: rows.slice(0, limit).map(toView), more: rows.length > limit };
}

async function exists(db: Database, where: SQL | undefined): Promise<boolean> {
  return (await db.select({ id }).from(serviceEvents).where(where).limit(1)).length > 0;
}

/**
 * A service's history newest first, wherever it was when each step was taken, read as `registry-history.query.ts`
 * reads the registry's. An `after` read that reaches the newest events answers the newest page, as with no cursor.
 */
export async function readServiceHistory(
  db: Database,
  serviceId: string,
  { limit, before, after }: ServiceHistoryQuery,
): Promise<ServiceHistoryPage> {
  const ofService = eq(serviceEvents.serviceId, serviceId);
  if (after !== undefined) {
    const newer = await readEvents(db, and(ofService, gt(id, after)), 'asc', limit);
    const oldest = newer.items[0]?.id;
    if (newer.more && oldest !== undefined) {
      const items = newer.items.toReversed();
      const older = (await exists(db, and(ofService, lt(id, oldest)))) ? oldest : null;
      return { items, older, newer: items[0]?.id ?? null };
    }
  }
  const page = await readEvents(db, and(ofService, before === undefined ? undefined : lt(id, before)), 'desc', limit);
  const newest = page.items[0]?.id;
  if (newest === undefined) return { items: [], older: null, newer: null };
  const newer = before !== undefined && (await exists(db, and(ofService, gt(id, newest)))) ? newest : null;
  return { items: page.items, older: page.more ? (page.items.at(-1)?.id ?? null) : null, newer };
}
