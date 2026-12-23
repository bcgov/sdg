import { organizations, type LocalizedText, type Organization } from '@repo/database';
import { and, asc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { toCoded } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import { clampOffset, containsPattern } from '../common/list-query.js';
import type { Database } from '../database/database.module.js';
import type { OrganizationListQuery, OrganizationPage, OrganizationView } from './organizations.schemas.js';

type Reader = Pick<Database, 'select'>;

const parents = alias(organizations, 'parents');

/** The row under CPOV's names (KTD7). */
function toView(row: Organization, parentName: LocalizedText | null): OrganizationView {
  return {
    id: row.id,
    prefLabel: row.name,
    spatial: toCoded(CODE_LISTS.regions, row.spatial),
    altLabel: row.alternativeNames,
    classification: row.type === null ? null : toCoded(CODE_LISTS.organizationTypes, row.type),
    subOrganizationOf:
      row.parentId === null || parentName === null ? null : { id: row.parentId, prefLabel: parentName },
    description: row.description,
    homepage: row.homepage,
    contactPoint: { telephone: row.telephone, email: row.email, contactPage: row.contactPage },
    sdg: {
      registryId: row.identifier,
      retiredAt: row.retiredAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
  };
}

/** One organization as the API answers it, or undefined when there is none. */
export async function readOrganization(db: Reader, organizationId: string): Promise<OrganizationView | undefined> {
  const [found] = await db
    .select({ row: organizations, parentName: parents.name })
    .from(organizations)
    .leftJoin(parents, eq(parents.id, organizations.parentId))
    .where(eq(organizations.id, organizationId));
  return found && toView(found.row, found.parentName);
}

const englishName = sql`${organizations.name} ->> 'en'`;

const RETIRED_FILTERS = {
  false: isNull(organizations.retiredAt),
  true: isNotNull(organizations.retiredAt),
  all: undefined,
} as const;

function matching({ q, retired, classification }: OrganizationListQuery): SQL | undefined {
  const pattern = q === undefined ? undefined : containsPattern(q);
  return and(
    pattern === undefined
      ? undefined
      : or(
          ilike(englishName, pattern),
          sql`exists (select 1 from jsonb_array_elements(${organizations.alternativeNames}) as other(name) where other.name ->> 'en' ilike ${pattern})`,
        ),
    RETIRED_FILTERS[retired],
    classification === undefined ? undefined : eq(organizations.type, classification),
  );
}

/** By name, or by type (codes sort as their labels do) with untyped organizations last and names in order within it. */
function ordering({ sort, order }: OrganizationListQuery): SQL[] {
  const direction = sql.raw(order);
  const name = sql`lower(${englishName})`;
  const columns =
    sort === 'name' ? [sql`${name} ${direction}`] : [sql`${organizations.type} ${direction} nulls last`, asc(name)];
  return [...columns, asc(organizations.id)];
}

async function selectPage(db: Database, query: OrganizationListQuery, offset: number) {
  const rows = await db
    .select({ row: organizations, parentName: parents.name, total: sql<number>`(count(*) over ())::int` })
    .from(organizations)
    .leftJoin(parents, eq(parents.id, organizations.parentId))
    .where(matching(query))
    .orderBy(...ordering(query))
    .limit(query.limit)
    .offset(offset);
  return { items: rows.map(({ row, parentName }) => toView(row, parentName)), total: rows[0]?.total ?? 0 };
}

export async function listOrganizations(db: Database, query: OrganizationListQuery): Promise<OrganizationPage> {
  const { limit } = query;
  let offset = query.offset;
  let page = await selectPage(db, query, offset);
  if (page.items.length === 0 && offset > 0) {
    offset = clampOffset(offset, limit, await db.$count(organizations, matching(query)));
    page = await selectPage(db, query, offset);
  }
  return { ...page, limit, offset };
}
