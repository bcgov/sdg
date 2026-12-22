import { Global, Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test } from '@nestjs/testing';
import { openfgaStore } from '@repo/database';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { AUTHZ_CLIENT, AuthzModule, OPENFGA_FETCH } from './authz.module.js';
import type { AuthzClient, OpenfgaFetch } from './openfga.client.js';

const ADMIN = { user: 'user:4d1c', relation: 'admin', object: 'console:sdg' };

describe('AuthzModule', () => {
  let database: TestDatabase;
  const fetchImpl = vi.fn<OpenfgaFetch>(async () => Response.json({ allowed: true }));

  /** The module's client; `ownFetch` keeps the module's own fetch instead of the fake. */
  async function authzClient({ ownFetch = false } = {}): Promise<AuthzClient> {
    @Global()
    @Module({ providers: [{ provide: getDrizzleToken(), useValue: database.db }], exports: [getDrizzleToken()] })
    class TestDatabaseModule {}

    const env = { OPENFGA_API_URL: 'http://openfga:8080', OPENFGA_PRESHARED_KEY: 'fga-key-secret' };
    const builder = Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }),
        TestDatabaseModule,
        AuthzModule,
      ],
    });
    const moduleRef = await (
      ownFetch ? builder : builder.overrideProvider(OPENFGA_FETCH).useValue(fetchImpl)
    ).compile();
    return moduleRef.get<AuthzClient>(AUTHZ_CLIENT);
  }

  beforeEach(async () => {
    database = await createTestDatabase();
    fetchImpl.mockClear();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await database.close();
  });

  it('Should call OpenFGA with the store and model recorded at start', async () => {
    await database.db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: 'hash-1' });
    expect(await (await authzClient()).check(ADMIN)).toBe('allowed');
    expect(fetchImpl).toHaveBeenCalledWith('http://openfga:8080/stores/store-1/check', expect.anything());
  });

  it('Should answer unavailable without calling OpenFGA when no store is recorded', async () => {
    expect(await (await authzClient()).check(ADMIN)).toBe('unavailable');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('Should reach OpenFGA through the global fetch by default', async () => {
    await database.db.insert(openfgaStore).values({ storeId: 'store-1', modelId: 'model-1', modelHash: 'hash-1' });
    const globalFetch = vi.fn<typeof fetch>(async () => Response.json({ allowed: false }));
    vi.stubGlobal('fetch', globalFetch);

    expect(await (await authzClient({ ownFetch: true })).check(ADMIN)).toBe('denied');
    expect(globalFetch).toHaveBeenCalledWith('http://openfga:8080/stores/store-1/check', expect.anything());
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
