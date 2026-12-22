import { openfgaStore } from '@repo/database';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { loadAuthzModel, type AuthzModel } from './model.js';
import type { OpenfgaFetch } from './openfga.client.js';
import { runAuthzSetup, type AuthzSetupOptions } from './setup.js';

const KEY = 'fga-key-secret';
const MODEL_DIR = new URL('../../authz/', import.meta.url);

/** A fake OpenFGA that answers the setup's three calls and records them. */
function fakeOpenfga() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const impl = vi.fn<OpenfgaFetch>(async (url, init) => {
    const method = init.method ?? 'GET';
    const path = new URL(url).pathname;
    calls.push({ method, path, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    if (method === 'GET' && path === '/stores') return Response.json({ stores: [] });
    if (method === 'POST' && path === '/stores')
      return Response.json({ id: 'store-new', name: 'sdg' }, { status: 201 });
    if (method === 'POST' && path.endsWith('/authorization-models')) {
      return Response.json({ authorization_model_id: `model-${calls.length}` }, { status: 201 });
    }
    return Response.json({ code: 'not_found' }, { status: 404 });
  });
  return { impl, calls };
}

const unreachable = vi.fn<OpenfgaFetch>(async () => {
  throw new TypeError('fetch failed');
});

describe('runAuthzSetup', () => {
  let database: TestDatabase;
  let model: AuthzModel;

  const run = (fetchImpl: OpenfgaFetch, overrides: Partial<AuthzSetupOptions> = {}) =>
    runAuthzSetup({
      db: database.db,
      fetch: fetchImpl,
      apiUrl: 'http://openfga:8080',
      presharedKey: KEY,
      model,
      waitMs: 50,
      pollMs: 5,
      log: () => undefined,
      ...overrides,
    });

  const storedRow = () => database.db.select().from(openfgaStore);

  beforeEach(async () => {
    database = await createTestDatabase();
    model = await loadAuthzModel(MODEL_DIR);
    unreachable.mockClear();
  });

  afterEach(() => database.close());

  it('Should turn the modular model into JSON with every type, and hash it', () => {
    const parsed: unknown = JSON.parse(model.json);
    expect(parsed).toMatchObject({ schema_version: '1.2' });
    expect(model.json).toContain('"type":"console"');
    expect(model.json).toContain('"type":"portal"');
    expect(model.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('Should create the store, write the model and record both on a first run', async () => {
    const fga = fakeOpenfga();
    expect(await run(fga.impl)).toBe('created');
    expect(fga.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'GET /stores',
      'POST /stores',
      'POST /stores/store-new/authorization-models',
    ]);
    expect(fga.calls[2]?.body).toEqual(JSON.parse(model.json));
    expect(new Headers(fga.impl.mock.calls[1]?.[1].headers).get('authorization')).toBe(`Bearer ${KEY}`);
    expect(await storedRow()).toMatchObject([{ storeId: 'store-new', modelId: 'model-3', modelHash: model.hash }]);
  });

  it('Should exit as up to date without contacting OpenFGA when the stored hash matches', async () => {
    await database.db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: model.hash });
    expect(await run(unreachable)).toBe('up-to-date');
    expect(unreachable).not.toHaveBeenCalled();
  });

  it('Should write a changed model into the recorded store and update the row', async () => {
    await database.db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: 'old' });
    const fga = fakeOpenfga();
    expect(await run(fga.impl)).toBe('updated');
    expect(fga.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'GET /stores',
      'POST /stores/store-1/authorization-models',
    ]);
    expect(await storedRow()).toMatchObject([{ storeId: 'store-1', modelId: 'model-2', modelHash: model.hash }]);
  });

  it.each([
    ['no row', null],
    ['a changed model', { storeId: 'store-1', modelId: 'model-1', modelHash: 'old' }],
  ])('Should fail without the key in its message when OpenFGA stays unreachable, with %s', async (_, row) => {
    if (row) await database.db.insert(openfgaStore).values(row);
    const failure = await run(unreachable).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toMatch(/OpenFGA did not answer within/);
    expect(String(failure)).not.toContain(KEY);
    expect(unreachable.mock.calls.length).toBeGreaterThan(1);
    expect(await storedRow()).toMatchObject(row ? [row] : []);
  });

  it('Should fail at once when OpenFGA refuses the key', async () => {
    const refusing = vi.fn<OpenfgaFetch>(async () => Response.json({ code: 'unauthenticated' }, { status: 401 }));
    await expect(run(refusing, { waitMs: 10_000 })).rejects.toThrow(
      'OpenFGA refused the request (HTTP 401, unauthenticated)',
    );
    expect(refusing).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a network failure', () => Promise.reject(new TypeError('fetch failed')), 'fetch failed'],
    ['a 429', () => Promise.resolve(Response.json({ code: 'rate_limited' }, { status: 429 })), 'answered HTTP 429'],
  ])('Should wait out %s and then set up', async (_case, firstAnswer, logged) => {
    const fga = fakeOpenfga();
    const flaky = vi.fn<OpenfgaFetch>(fga.impl).mockImplementationOnce(firstAnswer);
    const log = vi.fn<(message: string) => void>();

    expect(await run(flaky, { waitMs: 10_000, log })).toBe('created');
    expect(flaky).toHaveBeenCalledTimes(4);
    expect(fga.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'GET /stores',
      'POST /stores',
      'POST /stores/store-new/authorization-models',
    ]);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^waiting for OpenFGA: .*${logged}`)));
    expect(await storedRow()).toMatchObject([{ storeId: 'store-new', modelHash: model.hash }]);
  });
});
