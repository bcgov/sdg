import { sql, type $Type } from 'drizzle-orm';
import { check, jsonb, numeric, primaryKey, text } from 'drizzle-orm/pg-core';

import type { JsonbColumn, NotNull, NumericColumn, PgTableOf, TextColumn } from './column-types.js';
import { coreSchema } from './core-schema.js';
import { hasEnglish, type LocalizedText } from './localized-text.js';
import { partColumns, type PartColumns } from './service-part-columns.js';

export type ServiceVersionChannelsTable = PgTableOf<
  'service_version_channels',
  PartColumns & {
    type: NotNull<TextColumn>;
    description: $Type<JsonbColumn, LocalizedText>;
    accessUrl: TextColumn;
    openingHours: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** A way to access the service (`hasChannel`). `access_url` is SDG's addition; the spec has no web address. */
export const serviceVersionChannels: ServiceVersionChannelsTable = coreSchema.table(
  'service_version_channels',
  {
    ...partColumns(),
    type: text().notNull(),
    description: jsonb().$type<LocalizedText>(),
    accessUrl: text(),
    openingHours: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_channels_pkey', columns: [table.versionId, table.position] }),
    check('service_version_channels_description_check', hasEnglish(table.description)),
    check('service_version_channels_opening_hours_check', hasEnglish(table.openingHours)),
  ],
);

export type ServiceVersionRequirementsTable = PgTableOf<
  'service_version_requirements',
  PartColumns & {
    type: NotNull<TextColumn>;
    description: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** An eligibility requirement (`holdsRequirement`): a type from the B.C. list and details specific to this service. */
export const serviceVersionRequirements: ServiceVersionRequirementsTable = coreSchema.table(
  'service_version_requirements',
  {
    ...partColumns(),
    type: text().notNull(),
    description: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_requirements_pkey', columns: [table.versionId, table.position] }),
    check('service_version_requirements_description_check', hasEnglish(table.description)),
  ],
);

export type ServiceVersionDocumentsTable = PgTableOf<
  'service_version_documents',
  PartColumns & {
    type: TextColumn;
    customName: $Type<JsonbColumn, LocalizedText>;
    description: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** A document residents need (`hasInputType`): a type from the B.C. list, or a custom name that belongs to this service only. */
export const serviceVersionDocuments: ServiceVersionDocumentsTable = coreSchema.table(
  'service_version_documents',
  {
    ...partColumns(),
    type: text(),
    customName: jsonb().$type<LocalizedText>(),
    description: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_documents_pkey', columns: [table.versionId, table.position] }),
    check('service_version_documents_name_check', hasEnglish(table.customName)),
    check('service_version_documents_one_name_check', sql`(${table.type} is null) <> (${table.customName} is null)`),
    check('service_version_documents_description_check', hasEnglish(table.description)),
  ],
);

export type ServiceVersionCostsTable = PgTableOf<
  'service_version_costs',
  PartColumns & {
    value: NumericColumn;
    description: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** A cost in Canadian dollars (`hasCost`). One without an amount says in words how the cost is worked out. */
export const serviceVersionCosts: ServiceVersionCostsTable = coreSchema.table(
  'service_version_costs',
  {
    ...partColumns(),
    value: numeric({ mode: 'number', precision: 10, scale: 2 }),
    description: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_costs_pkey', columns: [table.versionId, table.position] }),
    check('service_version_costs_value_check', sql`${table.value} >= 0`),
    check('service_version_costs_content_check', sql`${table.value} is not null or ${table.description} is not null`),
    check('service_version_costs_description_check', hasEnglish(table.description)),
  ],
);

export type ServiceVersionOutputsTable = PgTableOf<
  'service_version_outputs',
  PartColumns & {
    type: NotNull<TextColumn>;
    name: NotNull<$Type<JsonbColumn, LocalizedText>>;
    description: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** What a resident receives (`produces`). */
export const serviceVersionOutputs: ServiceVersionOutputsTable = coreSchema.table(
  'service_version_outputs',
  {
    ...partColumns(),
    type: text().notNull(),
    name: jsonb().$type<LocalizedText>().notNull(),
    description: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_outputs_pkey', columns: [table.versionId, table.position] }),
    check('service_version_outputs_name_check', hasEnglish(table.name)),
    check('service_version_outputs_description_check', hasEnglish(table.description)),
  ],
);

export type ServiceVersionContactsTable = PgTableOf<
  'service_version_contacts',
  PartColumns & {
    purpose: $Type<JsonbColumn, LocalizedText>;
    telephone: TextColumn;
    email: TextColumn;
    contactPage: TextColumn;
    openingHours: $Type<JsonbColumn, LocalizedText>;
  }
>;

/** Where to get help with the service (`contactPoint`). */
export const serviceVersionContacts: ServiceVersionContactsTable = coreSchema.table(
  'service_version_contacts',
  {
    ...partColumns(),
    /** What this contact is for, which tells several apart. */
    purpose: jsonb().$type<LocalizedText>(),
    telephone: text(),
    email: text(),
    contactPage: text(),
    openingHours: jsonb().$type<LocalizedText>(),
  },
  (table) => [
    primaryKey({ name: 'service_version_contacts_pkey', columns: [table.versionId, table.position] }),
    check(
      'service_version_contacts_content_check',
      sql`num_nonnulls(${table.telephone}, ${table.email}, ${table.contactPage}) > 0`,
    ),
    check('service_version_contacts_opening_hours_check', hasEnglish(table.openingHours)),
    check('service_version_contacts_purpose_check', hasEnglish(table.purpose)),
  ],
);

export type ServiceVersionLegalResourcesTable = PgTableOf<
  'service_version_legal_resources',
  PartColumns & {
    name: NotNull<$Type<JsonbColumn, LocalizedText>>;
    url: TextColumn;
  }
>;

/** A law or regulation behind the service (`hasLegalResource`). */
export const serviceVersionLegalResources: ServiceVersionLegalResourcesTable = coreSchema.table(
  'service_version_legal_resources',
  {
    ...partColumns(),
    name: jsonb().$type<LocalizedText>().notNull(),
    url: text(),
  },
  (table) => [
    primaryKey({ name: 'service_version_legal_resources_pkey', columns: [table.versionId, table.position] }),
    check('service_version_legal_resources_name_check', hasEnglish(table.name)),
  ],
);
