import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { Database } from '@repo/database';

import type { Env } from '../config/env.js';
import { OpenfgaClient, type AuthzClient, type OpenfgaFetch } from './openfga.client.js';
import { loadStoreIds, OPENFGA_STORE_IDS, type StoreIds } from './store-ids.js';

/** Injection token for the fetch used to reach OpenFGA. Tests point it at a fake. */
export const OPENFGA_FETCH: unique symbol = Symbol('OPENFGA_FETCH');

/** Injection token for the `AuthzClient` (KTD5). The default test kit overrides it with an in-memory fake. */
export const AUTHZ_CLIENT: unique symbol = Symbol('AUTHZ_CLIENT');

async function storeIdsAtStart(db: Database): Promise<StoreIds | null> {
  const ids = await loadStoreIds(db);
  if (!ids) {
    new Logger('AuthzModule').warn({
      msg: 'No OpenFGA store recorded in core.openfga_store: every authorization check is unavailable until authz-setup has run and core-api restarts',
    });
  }
  return ids;
}

/**
 * OpenFGA access: the store ids recorded by `authz-setup` (read once at start) and the tri-state client. Global, so
 * the guards and the role-assignment service can inject `AUTHZ_CLIENT`.
 */
@Global()
@Module({
  providers: [
    { provide: OPENFGA_FETCH, useValue: ((url, init) => fetch(url, init)) satisfies OpenfgaFetch },
    { provide: OPENFGA_STORE_IDS, inject: [getDrizzleToken()], useFactory: storeIdsAtStart },
    {
      provide: AUTHZ_CLIENT,
      inject: [ConfigService, OPENFGA_STORE_IDS, OPENFGA_FETCH],
      useFactory: (config: ConfigService<Env, true>, store: StoreIds | null, fetchImpl: OpenfgaFetch): AuthzClient =>
        new OpenfgaClient({
          apiUrl: config.get('OPENFGA_API_URL', { infer: true }),
          presharedKey: config.get('OPENFGA_PRESHARED_KEY', { infer: true }),
          store,
          fetch: fetchImpl,
        }),
    },
  ],
  exports: [AUTHZ_CLIENT],
})
export class AuthzModule {}
