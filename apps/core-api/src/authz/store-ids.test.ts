import { openfgaStore } from '@repo/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { loadStoreIds } from './store-ids.js';

describe('loadStoreIds', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  it('Should answer null before authz-setup has recorded a store, then the recorded ids', async () => {
    expect(await loadStoreIds(database.db)).toBeNull();
    await database.db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: 'hash-1' });
    expect(await loadStoreIds(database.db)).toEqual({ storeId: 'store-1', modelId: 'model-1' });
  });
});
