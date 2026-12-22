import { sql } from 'drizzle-orm';
import { boolean, check, text, timestamp } from 'drizzle-orm/pg-core';

import type {
  BooleanColumn,
  HasDefault,
  IsPrimaryKey,
  NotNull,
  PgTableOf,
  TextColumn,
  TimestamptzDefaultNow,
} from './column-types.js';
import { coreSchema } from './core-schema.js';

export type OpenfgaStoreTable = PgTableOf<
  'openfga_store',
  {
    singleton: HasDefault<IsPrimaryKey<NotNull<BooleanColumn>>>;
    storeId: NotNull<TextColumn>;
    modelId: NotNull<TextColumn>;
    modelHash: NotNull<TextColumn>;
    updatedAt: TimestamptzDefaultNow;
  }
>;

/**
 * The OpenFGA store and authorization model core-api uses, and the hash of the model it wrote, so a changed model is
 * written once. At most one row: `singleton` is the primary key and must be true.
 */
export const openfgaStore: OpenfgaStoreTable = coreSchema.table(
  'openfga_store',
  {
    singleton: boolean().primaryKey().default(true),
    storeId: text().notNull(),
    modelId: text().notNull(),
    modelHash: text().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [check('openfga_store_singleton_check', sql`${table.singleton}`)],
);

export type OpenfgaStore = typeof openfgaStore.$inferSelect;
export type NewOpenfgaStore = typeof openfgaStore.$inferInsert;
