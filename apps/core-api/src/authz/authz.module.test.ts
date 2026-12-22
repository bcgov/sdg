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

  async function authzClient(): Promise<AuthzClient> {
    @Global()
    @Module({ providers: [{ provide: getDrizzleToken(), useValue: database.db }], exports: [getDrizzleToken()] })
    class TestDatabaseModule {}

    const env = { OPENFGA_API_URL: 'http://openfga:8080', OPENFGA_PRESHARED_KEY: 'fga-key-secret' };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }),
        TestDatabaseModule,
        AuthzModule,
      ],
    })
      .overrideProvider(OPENFGA_FETCH)
      .useValue(fetchImpl)
      .compile();
    return moduleRef.get<AuthzClient>(AUTHZ_CLIENT);
  }

  beforeEach(async () => {
    database = await createTestDatabase();
    fetchImpl.mockClear();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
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
});
