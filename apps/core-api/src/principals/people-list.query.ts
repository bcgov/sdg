import { identities, principals } from '@repo/database';
import { and, asc, countDistinct, eq, ilike, isNotNull, max, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';

import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import type { PersonListItem, PersonListPage, PersonListQuery, PersonListSortColumn } from './principals.schemas.js';

/** The sign-in marker (KTD5) that puts a person in each list. */
const SIGNED_IN_AT = { console: identities.consoleSignedInAt, portal: identities.portalSignedInAt } as const;

/** Identities that signed in through the listed app, of people matching the search on name or email. */
function matching({ kind, q }: PersonListQuery): SQL | undefined {
  const pattern = q === undefined ? undefined : containsPattern(q);
  return and(
    isNotNull(SIGNED_IN_AT[kind]),
    pattern === undefined ? undefined : or(ilike(principals.displayName, pattern), ilike(principals.email, pattern)),
  );
}

interface Row {
  principalId: string;
  displayName: string;
  email: string | null;
  lastSignInAt: Date | string | null;
}

function toItem(row: Row): PersonListItem {
  return {
    principalId: row.principalId,
    displayName: row.displayName,
    email: row.email,
    // Never null: every listed person has an identity with the marker.
    lastSignInAt: new Date(row.lastSignInAt ?? 0).toISOString(),
  };
}

async function selectPage(db: Database, query: PersonListQuery, offset: number) {
  const lastSignInAt = max(SIGNED_IN_AT[query.kind]);
  const sortBy: Record<PersonListSortColumn, SQLWrapper> = {
    name: principals.displayName,
    email: principals.email,
    lastSignIn: lastSignInAt,
  };
  // Nulls (no email) sort last either way; `order` is the schema's enum, never the caller's text.
  const column = sql`${sortBy[query.sort]} ${sql.raw(query.order)} nulls last`;
  const rows = await db
    .select({
      principalId: principals.id,
      displayName: principals.displayName,
      email: principals.email,
      lastSignInAt,
      total: sql<number>`(count(*) over ())::int`,
    })
    .from(principals)
    .innerJoin(identities, eq(identities.principalId, principals.id))
    .where(matching(query))
    .groupBy(principals.id)
    .orderBy(column, asc(principals.id))
    .limit(query.limit)
    .offset(offset);
  return { items: rows.map(toItem), total: rows[0]?.total ?? 0 };
}

async function countMatching(db: Database, query: PersonListQuery): Promise<number> {
  const [row] = await db
    .select({ total: countDistinct(principals.id) })
    .from(principals)
    .innerJoin(identities, eq(identities.principalId, principals.id))
    .where(matching(query));
  return row?.total ?? 0;
}

/**
 * The people who signed in to the console, or to the portal, as a numbered page (KTD5): a person who signed in to
 * both is in both lists. The caller adds the console list's `consoleAdmin`. A past-the-end offset answers the last
 * page (R14).
 */
export async function listPeople(db: Database, query: PersonListQuery): Promise<PersonListPage> {
  const { limit } = query;
  const page = await selectPage(db, query, query.offset);
  if (page.items.length > 0 || query.offset === 0) return { ...page, limit, offset: query.offset };
  const total = await countMatching(db, query);
  if (total === 0) return { items: [], total: 0, limit, offset: 0 };
  const offset = clampOffset(query.offset, limit, total);
  return { ...(await selectPage(db, query, offset)), limit, offset };
}
