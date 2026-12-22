import type { Database } from '@repo/database';

import { loadAuthzModel, type AuthzModel } from '../../../src/authz/model.js';
import { OpenfgaClient } from '../../../src/authz/openfga.client.js';
import { runAuthzSetup, type AuthzSetupOptions, type AuthzSetupResult } from '../../../src/authz/setup.js';
import { loadStoreIds } from '../../../src/authz/store-ids.js';
import { openfgaTestEnv } from './env.js';

/** The committed model in `apps/core-api/authz/`, as setup bundles it. */
export const loadCommittedModel = (): Promise<AuthzModel> =>
  loadAuthzModel(new URL('../../../authz/', import.meta.url));

const fetchOpenfga = (url: string, init: RequestInit): Promise<Response> => fetch(url, init);

/** Runs `authz-setup` against the suite's OpenFGA with `db`. */
export function runSetup(
  db: Database,
  model: AuthzModel,
  overrides: Partial<AuthzSetupOptions> = {},
): Promise<AuthzSetupResult> {
  const env = openfgaTestEnv();
  return runAuthzSetup({
    db,
    fetch: fetchOpenfga,
    apiUrl: env.apiUrl,
    presharedKey: env.presharedKey,
    model,
    waitMs: 10_000,
    pollMs: 200,
    log: () => undefined,
    ...overrides,
  });
}

/**
 * Sets up a store with the committed model for `db` and returns core-api's client on it, as the app builds it at start:
 * the shared starting point for suites that exercise the client or the services on top of it.
 */
export async function setUpAuthzClient(db: Database): Promise<OpenfgaClient> {
  await runSetup(db, await loadCommittedModel());
  const env = openfgaTestEnv();
  return new OpenfgaClient({
    apiUrl: env.apiUrl,
    presharedKey: env.presharedKey,
    store: await loadStoreIds(db),
    fetch: fetchOpenfga,
  });
}

/** Calls the suite's OpenFGA API directly, to see what setup and the client left there. */
export async function openfgaApi<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const env = openfgaTestEnv();
  const response = await fetch(`${env.apiUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${env.presharedKey}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${path} answered HTTP ${response.status}`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- test-only view of OpenFGA's documented JSON.
  return (await response.json()) as T;
}

/** Every store id in the suite's OpenFGA. */
export async function listStoreIds(): Promise<string[]> {
  const ids: string[] = [];
  let token = '';
  do {
    // oxlint-disable-next-line no-await-in-loop -- each page's continuation token comes from the one before.
    const page = await openfgaApi<{ stores: { id: string }[]; continuation_token?: string }>(
      'GET',
      `/stores?page_size=100${token ? `&continuation_token=${encodeURIComponent(token)}` : ''}`,
    );
    ids.push(...page.stores.map(({ id }) => id));
    token = page.continuation_token ?? '';
  } while (token);
  return ids;
}

/** The ids of every authorization model in a store. */
export async function listModelIds(storeId: string): Promise<string[]> {
  const page = await openfgaApi<{ authorization_models: { id: string }[] }>(
    'GET',
    `/stores/${storeId}/authorization-models?page_size=100`,
  );
  return page.authorization_models.map(({ id }) => id);
}
