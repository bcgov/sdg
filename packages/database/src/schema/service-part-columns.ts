import { smallint, uuid } from 'drizzle-orm/pg-core';

import type { NotNull, SmallIntColumn, UuidColumn } from './column-types.js';
import { serviceVersions } from './services.js';

/** What every `service_version_*` row starts with: its version, which takes it along when deleted, and its place. */
// oxlint-disable-next-line typescript/consistent-type-definitions -- an interface has no index signature for PgTableOf
export type PartColumns = { versionId: NotNull<UuidColumn>; position: NotNull<SmallIntColumn> };

export const partColumns = (): PartColumns => ({
  versionId: uuid()
    .notNull()
    .references(() => serviceVersions.id, { onDelete: 'cascade' }),
  position: smallint().notNull(),
});
