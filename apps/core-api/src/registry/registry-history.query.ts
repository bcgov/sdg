import { serviceClientEvents, type ServiceClientEvent } from '@repo/database';
import { and, asc, desc, eq, gt, lt, type SQL } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { HistoryPage, HistoryQuery, ServiceClientEventView } from './registry.schemas.js';

const { id } = serviceClientEvents;

function toView(event: ServiceClientEvent): ServiceClientEventView {
  return {
    id: event.id,
    clientId: event.clientId,
    action: event.action,
    actor: { principalId: event.actorPrincipalId, name: event.actorName },
    createdAt: event.createdAt.toISOString(),
  };
}

/** Up to `limit + 1` events, so the caller can tell whether more exist on the side being read. */
async function readEvents(db: Database, where: SQL | undefined, order: 'asc' | 'desc', limit: number) {
  const rows = await db
    .select()
    .from(serviceClientEvents)
    .where(where)
    .orderBy(order === 'asc' ? asc(id) : desc(id))
    .limit(limit + 1);
  return { items: rows.slice(0, limit).map(toView), more: rows.length > limit };
}

async function exists(db: Database, where: SQL | undefined): Promise<boolean> {
  return (await db.select({ id }).from(serviceClientEvents).where(where).limit(1)).length > 0;
}

/**
 * The registry's log newest first, optionally for one client id, as `flag-history.query.ts` reads flags. An `after`
 * read that reaches the newest events answers the newest page, as with no cursor.
 */
export async function readRegistryHistory(
  db: Database,
  { clientId, limit, before, after }: HistoryQuery,
): Promise<HistoryPage> {
  const ofClient = clientId === undefined ? undefined : eq(serviceClientEvents.clientId, clientId);
  if (after !== undefined) {
    const newer = await readEvents(db, and(ofClient, gt(id, after)), 'asc', limit);
    const oldest = newer.items[0]?.id;
    if (newer.more && oldest !== undefined) {
      const items = newer.items.toReversed();
      const older = (await exists(db, and(ofClient, lt(id, oldest)))) ? oldest : null;
      return { items, older, newer: items[0]?.id ?? null };
    }
  }
  const page = await readEvents(db, and(ofClient, before === undefined ? undefined : lt(id, before)), 'desc', limit);
  const newest = page.items[0]?.id;
  if (newest === undefined) return { items: [], older: null, newer: null };
  const newer = before !== undefined && (await exists(db, and(ofClient, gt(id, newest)))) ? newest : null;
  return { items: page.items, older: page.more ? (page.items.at(-1)?.id ?? null) : null, newer };
}
