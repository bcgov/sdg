import { sql, type $Type } from 'drizzle-orm';
import { check, jsonb, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';

import type {
  HasDefault,
  JsonbColumn,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzColumn,
  TimestamptzDefaultNow,
  UuidColumn,
  UuidPrimaryKey,
} from './column-types.js';
import { coreSchema } from './core-schema.js';
import { hasEnglish, type LocalizedText } from './localized-text.js';

export type OrganizationsTable = PgTableOf<
  'organizations',
  {
    id: UuidPrimaryKey;
    identifier: TextColumn;
    name: NotNull<$Type<JsonbColumn, LocalizedText>>;
    alternativeNames: HasDefault<NotNull<$Type<JsonbColumn, LocalizedText[]>>>;
    type: TextColumn;
    spatial: NotNull<TextColumn>;
    parentId: UuidColumn;
    description: $Type<JsonbColumn, LocalizedText>;
    homepage: TextColumn;
    telephone: TextColumn;
    email: TextColumn;
    contactPage: TextColumn;
    retiredAt: TimestamptzColumn;
    createdAt: TimestamptzDefaultNow;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * A public organization that services name, after CPOV's PublicOrganisation. `identifier` is its id in the BC Public
 * Bodies Registry, empty when it isn't there. `type` and `spatial` are codes from core-api's B.C. lists. Retiring keeps
 * the row, because published services may still name it.
 */
export const organizations: OrganizationsTable = coreSchema.table(
  'organizations',
  {
    id: uuid().primaryKey().defaultRandom(),
    identifier: text(),
    name: jsonb().$type<LocalizedText>().notNull(),
    alternativeNames: jsonb().$type<LocalizedText[]>().notNull().default([]),
    type: text(),
    spatial: text().notNull(),
    parentId: uuid().references((): AnyPgColumn => organizations.id),
    description: jsonb().$type<LocalizedText>(),
    homepage: text(),
    telephone: text(),
    email: text(),
    contactPage: text(),
    retiredAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('organizations_name_check', hasEnglish(table.name)),
    check('organizations_description_check', hasEnglish(table.description)),
    check('organizations_parent_check', sql`${table.parentId} <> ${table.id}`),
    uniqueIndex('organizations_identifier_key').on(table.identifier),
    uniqueIndex('organizations_name_lower_key').on(sql`lower(${table.name} ->> 'en')`),
  ],
);

export type Organization = typeof organizations.$inferSelect;
export type NewOrganization = typeof organizations.$inferInsert;
