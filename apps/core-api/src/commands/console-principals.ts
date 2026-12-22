import { identities, principals } from '@repo/database';
import { and, asc, eq, isNotNull, max, sql } from 'drizzle-orm';

import type { Database } from '../database/database.module.js';

/** A principal who has signed in to the console at least once (R6): the only kind console admin can go to (R7). */
export interface ConsolePrincipal {
  id: string;
  name: string;
  /** A console identity's email, else the principal's; null when neither has one. */
  email: string | null;
  lastConsoleSignIn: Date | null;
}

const columns = {
  id: principals.id,
  name: principals.displayName,
  email: sql<string | null>`coalesce(max(${identities.email}), ${principals.email})`,
  lastConsoleSignIn: max(identities.consoleSignedInAt),
};

/** Every console principal, by name then id. */
export function listConsolePrincipals(db: Database): Promise<ConsolePrincipal[]> {
  return db
    .select(columns)
    .from(principals)
    .innerJoin(identities, and(eq(identities.principalId, principals.id), isNotNull(identities.consoleSignedInAt)))
    .groupBy(principals.id)
    .orderBy(asc(principals.displayName), asc(principals.id));
}

/**
 * The console principals with a console identity carrying this email, case-insensitively. An email on a portal
 * (BCSC) identity names nobody here.
 */
export function findConsolePrincipalsByEmail(db: Database, email: string): Promise<ConsolePrincipal[]> {
  return db
    .select(columns)
    .from(principals)
    .innerJoin(
      identities,
      and(
        eq(identities.principalId, principals.id),
        isNotNull(identities.consoleSignedInAt),
        eq(sql`lower(${identities.email})`, email.trim().toLowerCase()),
      ),
    )
    .groupBy(principals.id)
    .orderBy(asc(principals.id));
}
