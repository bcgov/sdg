import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { OpenfgaClient, TupleKey } from '../../src/authz/openfga.client.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

const consoleAdmin = (principalId: string): TupleKey => ({
  user: `user:${principalId}`,
  relation: 'admin',
  object: 'console:sdg',
});
const consoleAccess = (principalId: string): TupleKey => ({
  user: `user:${principalId}`,
  relation: 'can_access',
  object: 'console:sdg',
});

describe('OpenfgaClient against a real OpenFGA', () => {
  let database: MigratedDatabase;
  let client: OpenfgaClient;

  beforeAll(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
  });

  afterAll(() => database.drop());

  it('answers denied for a tuple that was never written', async () => {
    await expect(client.check(consoleAccess(randomUUID()))).resolves.toBe('denied');
  });

  it('answers allowed after a write and denied after the delete, through the derived relation', async () => {
    const principalId = randomUUID();

    await expect(client.write({ writes: [consoleAdmin(principalId)] })).resolves.toBe('applied');
    await expect(client.check(consoleAccess(principalId))).resolves.toBe('allowed');

    await expect(client.write({ deletes: [consoleAdmin(principalId)] })).resolves.toBe('applied');
    await expect(client.check(consoleAccess(principalId))).resolves.toBe('denied');
  });

  it('treats a duplicate write and a missing delete as applied', async () => {
    const principalId = randomUUID();
    await client.write({ writes: [consoleAdmin(principalId)] });

    await expect(client.write({ writes: [consoleAdmin(principalId)] })).resolves.toBe('applied');
    await client.write({ deletes: [consoleAdmin(principalId)] });
    await expect(client.write({ deletes: [consoleAdmin(principalId)] })).resolves.toBe('applied');
  });

  it('reads the tuples it wrote, and none for a role nobody holds', async () => {
    const principalId = randomUUID();
    const portalUser = { user: `user:${principalId}`, relation: 'user', object: 'portal:sdg' };
    await client.write({ writes: [portalUser] });

    await expect(client.read({ object: 'portal:sdg', relation: 'user', user: `user:${principalId}` })).resolves.toEqual(
      { status: 'ok', tuples: [portalUser] },
    );
    await expect(
      client.read({ object: 'console:sdg', relation: 'admin', user: `user:${randomUUID()}` }),
    ).resolves.toEqual({ status: 'ok', tuples: [] });
  });
});
