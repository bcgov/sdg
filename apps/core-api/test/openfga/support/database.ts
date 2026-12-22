import { randomUUID } from 'node:crypto';

import { createDatabase, migrationsFolder, migrationsSchema, type Database } from '@repo/database';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { openfgaTestEnv } from './env.js';

export interface MigratedDatabase {
  /** The new database's URL, for a second pool (a second core-api pod). */
  url: string;
  /** A pool on the new database. */
  db: Database;
  /** Opens another pool on the same database; closed by `drop`. */
  connect: () => Database;
  /** Closes every pool and drops the database. */
  drop: () => Promise<void>;
}

const pool = (url: string): Database =>
  createDatabase(url, {
    onIdleClientError: (error) => console.error('openfga suite: idle Postgres client error', error.message),
  });

/**
 * A new database on the suite's real Postgres with the core migrations applied, so advisory locks are taken across
 * real connections (PGlite has one). Each test gets its own, so `core.openfga_store` starts empty.
 */
export async function createMigratedDatabase(): Promise<MigratedDatabase> {
  const adminUrl = new URL(openfgaTestEnv().databaseUrl);
  const name = `openfga_test_${randomUUID().replaceAll('-', '')}`;
  const admin = pool(adminUrl.href);
  const pools: Database[] = [];
  try {
    await admin.execute(sql.raw(`create database "${name}"`));
  } finally {
    await admin.$client.end();
  }

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const connect = (): Database => {
    const db = pool(url.href);
    pools.push(db);
    return db;
  };
  const db = connect();
  await migrate(db, { migrationsFolder, migrationsSchema });

  const drop = async (): Promise<void> => {
    await Promise.all(pools.map((p) => p.$client.end()));
    const cleanup = pool(adminUrl.href);
    try {
      await cleanup.execute(sql.raw(`drop database if exists "${name}" with (force)`));
    } finally {
      await cleanup.$client.end();
    }
  };
  return { url: url.href, db, connect, drop };
}
