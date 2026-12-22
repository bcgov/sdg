import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { OpenfgaClient } from '../../src/authz/openfga.client.js';
import { modelFixture } from '../../src/authz/testing/model-cases.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

// The same case table the fake client runs (KTD16), so the fake and the real model answer alike.
describe('the console and workspace model against a real OpenFGA', () => {
  const { tuples, cases } = modelFixture(randomUUID());
  let database: MigratedDatabase;
  let client: OpenfgaClient;

  beforeAll(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
    const written = await client.write({ writes: tuples });
    if (written !== 'applied') throw new Error(`writing the case tuples answered ${written}`);
  });

  afterAll(() => database.drop());

  it.each(cases)('$name', async ({ user, object, expect: relations }) => {
    const answers = Object.fromEntries(
      await Promise.all(
        Object.keys(relations).map(async (relation) => [relation, await client.check({ user, relation, object })]),
      ),
    );
    expect(answers).toEqual(
      Object.fromEntries(Object.entries(relations).map(([relation, held]) => [relation, held ? 'allowed' : 'denied'])),
    );
  });
});
