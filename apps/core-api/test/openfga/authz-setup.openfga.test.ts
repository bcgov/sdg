import { createHash } from 'node:crypto';

import { openfgaStore } from '@repo/database';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { AuthzModel } from '../../src/authz/model.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { listModelIds, listStoreIds, loadCommittedModel, openfgaApi, runSetup } from './support/openfga.js';

/** The committed model plus one more type: what a later release that extends the model bundles. */
function changedModel(model: AuthzModel): AuthzModel {
  const parsed: { type_definitions: unknown[] } = JSON.parse(model.json);
  parsed.type_definitions.push({ type: 'service', relations: {}, metadata: null });
  const json = JSON.stringify(parsed);
  return { json, hash: createHash('sha256').update(json).digest('hex') };
}

describe('runAuthzSetup against a real OpenFGA', () => {
  let database: MigratedDatabase;
  let model: AuthzModel;

  const storedRows = () => database.db.select().from(openfgaStore);

  beforeAll(async () => {
    model = await loadCommittedModel();
  });

  beforeEach(async () => {
    database = await createMigratedDatabase();
  });

  afterEach(() => database.drop());

  it('creates one store holding the model on its first run and records both', async () => {
    const storesBefore = await listStoreIds();

    await expect(runSetup(database.db, model)).resolves.toBe('created');

    const newStores = (await listStoreIds()).filter((id) => !storesBefore.includes(id));
    expect(newStores).toHaveLength(1);
    const [storeId] = newStores;
    const models = await listModelIds(storeId!);
    expect(models).toHaveLength(1);
    expect(await storedRows()).toEqual([
      expect.objectContaining({ storeId, modelId: models[0], modelHash: model.hash }),
    ]);
    const written = await openfgaApi<{ authorization_model: { type_definitions: { type: string }[] } }>(
      'GET',
      `/stores/${storeId}/authorization-models/${models[0]}`,
    );
    expect(written.authorization_model.type_definitions.map(({ type }) => type).toSorted()).toEqual([
      'console',
      'portal',
      'user',
      'workspace',
    ]);
  });

  it('writes nothing on a second run with the same model', async () => {
    await runSetup(database.db, model);
    const [first] = await storedRows();
    const storesBefore = await listStoreIds();

    await expect(runSetup(database.db, model)).resolves.toBe('up-to-date');

    expect(await listStoreIds()).toEqual(storesBefore);
    expect(await listModelIds(first!.storeId)).toEqual([first!.modelId]);
    expect(await storedRows()).toEqual([first]);
  });

  it('writes one new model to the same store when the model changes, and records it', async () => {
    await runSetup(database.db, model);
    const [first] = await storedRows();
    const changed = changedModel(model);

    await expect(runSetup(database.db, changed)).resolves.toBe('updated');

    const models = await listModelIds(first!.storeId);
    expect(models).toHaveLength(2);
    const newModelId = models.find((id) => id !== first!.modelId);
    expect(await storedRows()).toEqual([
      expect.objectContaining({ storeId: first!.storeId, modelId: newModelId, modelHash: changed.hash }),
    ]);
  });

  it('leaves one store when two runs start at once (two pods, two pools)', async () => {
    const storesBefore = await listStoreIds();

    const results = await Promise.all([runSetup(database.db, model), runSetup(database.connect(), model)]);

    expect(results.toSorted()).toEqual(['created', 'up-to-date']);
    const newStores = (await listStoreIds()).filter((id) => !storesBefore.includes(id));
    expect(newStores).toHaveLength(1);
    expect(await listModelIds(newStores[0]!)).toHaveLength(1);
    expect(await storedRows()).toEqual([expect.objectContaining({ storeId: newStores[0] })]);
  });
});
