import { sql, type $Type } from 'drizzle-orm';
import { check, index, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import type { NotNull, PgTableOf, TextColumn, UuidColumn } from './column-types.js';
import { coreSchema } from './core-schema.js';
import { organizations } from './organizations.js';
import { quotedList } from './role-sync.js';
import { partColumns, type PartColumns } from './service-part-columns.js';
import { services } from './services.js';

/** The CPSV-AP properties that hold codes: who it's for, where it's available, and life or business events. */
export const SERVICE_CONCEPT_PROPERTIES: readonly ['addressee', 'spatial', 'isGroupedBy'] = [
  'addressee',
  'spatial',
  'isGroupedBy',
];
export type ServiceConceptProperty = (typeof SERVICE_CONCEPT_PROPERTIES)[number];

export type ServiceVersionConceptsTable = PgTableOf<
  'service_version_concepts',
  PartColumns & {
    property: NotNull<$Type<TextColumn, ServiceConceptProperty>>;
    code: NotNull<TextColumn>;
  }
>;

/** A code from a B.C. list that the service carries directly. */
export const serviceVersionConcepts: ServiceVersionConceptsTable = coreSchema.table(
  'service_version_concepts',
  {
    ...partColumns(),
    property: text().$type<ServiceConceptProperty>().notNull(),
    code: text().notNull(),
  },
  (table) => [
    primaryKey({ name: 'service_version_concepts_pkey', columns: [table.versionId, table.property, table.position] }),
    check(
      'service_version_concepts_property_check',
      sql`${table.property} in (${sql.raw(quotedList(SERVICE_CONCEPT_PROPERTIES))})`,
    ),
    uniqueIndex('service_version_concepts_key').on(table.versionId, table.property, table.code),
  ],
);

export type ServiceVersionOrganizationsTable = PgTableOf<
  'service_version_organizations',
  PartColumns & {
    organizationId: NotNull<UuidColumn>;
  }
>;

/** An organization responsible for the service (`hasCompetentAuthority`). No cascade: an organization that a version names is retired, never deleted. */
export const serviceVersionOrganizations: ServiceVersionOrganizationsTable = coreSchema.table(
  'service_version_organizations',
  {
    ...partColumns(),
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
  },
  (table) => [
    primaryKey({ name: 'service_version_organizations_pkey', columns: [table.versionId, table.position] }),
    uniqueIndex('service_version_organizations_key').on(table.versionId, table.organizationId),
    index('service_version_organizations_organization_id_idx').on(table.organizationId),
  ],
);

export type ServiceVersionRelatedTable = PgTableOf<
  'service_version_related',
  PartColumns & {
    relatedServiceId: NotNull<UuidColumn>;
  }
>;

/** Another service worth reading about (`relatedService`). No cascade: only services that were published can be named, and those are never deleted. */
export const serviceVersionRelated: ServiceVersionRelatedTable = coreSchema.table(
  'service_version_related',
  {
    ...partColumns(),
    relatedServiceId: uuid()
      .notNull()
      .references(() => services.id),
  },
  (table) => [
    primaryKey({ name: 'service_version_related_pkey', columns: [table.versionId, table.position] }),
    uniqueIndex('service_version_related_key').on(table.versionId, table.relatedServiceId),
    index('service_version_related_service_id_idx').on(table.relatedServiceId),
  ],
);
