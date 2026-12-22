import { identities, principals } from '@repo/database';
import { eq, max } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';
import type { PersonDetail } from './principals.schemas.js';

const iso = (value: Date | string | null): string | null => (value === null ? null : new Date(value).toISOString());

/** A person's details and latest sign-in through each app, across their identities; undefined when there is none. */
export async function readPerson(db: Database, principalId: string): Promise<Omit<PersonDetail, 'roles'> | undefined> {
  const [row] = await db
    .select({
      principalId: principals.id,
      displayName: principals.displayName,
      email: principals.email,
      createdAt: principals.createdAt,
      portalSignedInAt: max(identities.portalSignedInAt),
      consoleSignedInAt: max(identities.consoleSignedInAt),
    })
    .from(principals)
    .leftJoin(identities, eq(identities.principalId, principals.id))
    .where(eq(principals.id, principalId))
    .groupBy(principals.id);
  if (row === undefined) return undefined;
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    portalSignedInAt: iso(row.portalSignedInAt),
    consoleSignedInAt: iso(row.consoleSignedInAt),
  };
}
