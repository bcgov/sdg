import { setTimeout as sleep } from 'node:timers/promises';

import { openfgaStore, type Database } from '@repo/database';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import type { AuthzModel } from './model.js';
import type { OpenfgaFetch } from './openfga.client.js';

/** How long setup waits for OpenFGA to answer before giving up (about 2 minutes, KTD3). */
const SETUP_WAIT_MS = 120_000;
const SETUP_POLL_MS = 2000;
const SETUP_REQUEST_TIMEOUT_MS = 10_000;

/** The name given to the store setup creates. OpenFGA allows duplicate names: the id in `core.openfga_store` decides. */
const STORE_NAME = 'sdg';

export interface AuthzSetupOptions {
  db: Database;
  fetch: OpenfgaFetch;
  apiUrl: string;
  presharedKey: string;
  model: AuthzModel;
  /** How long to wait for OpenFGA to answer (default `SETUP_WAIT_MS`). */
  waitMs?: number;
  /** Pause between attempts while waiting (default 2 s). */
  pollMs?: number;
  log: (message: string) => void;
}

/** `up-to-date`: the stored hash matched, OpenFGA was not contacted. `created`: a new store. `updated`: a new model. */
export type AuthzSetupResult = 'up-to-date' | 'created' | 'updated';

/** An answer from OpenFGA that retrying won't change (a 4xx): setup stops at once. */
class OpenfgaRefusedError extends Error {
  constructor(status: number, code: string | undefined) {
    super(
      code ? `OpenFGA refused the request (HTTP ${status}, ${code})` : `OpenFGA refused the request (HTTP ${status})`,
    );
    this.name = 'OpenfgaRefusedError';
  }
}

const errorBody = z.object({ code: z.string() });
const createStoreBody = z.object({ id: z.string().min(1) });
const writeModelBody = z.object({ authorization_model_id: z.string().min(1) });

/**
 * Leaves exactly one store holding the current model (KTD3). Runs under a transaction-scoped advisory lock, so
 * concurrent runs (several pods starting at once) take turns and the later ones find the row the first wrote. Reuses
 * the recorded store, and when the recorded hash matches the model, returns without contacting OpenFGA.
 */
export async function runAuthzSetup(options: AuthzSetupOptions): Promise<AuthzSetupResult> {
  const { db, model } = options;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('core-api:authz-setup'))`);
    const [row] = await tx.select().from(openfgaStore).limit(1);
    if (row?.modelHash === model.hash) return 'up-to-date';

    const api = new SetupApi(options);
    await api.waitUntilAnswering(options.waitMs ?? SETUP_WAIT_MS, options.pollMs ?? SETUP_POLL_MS);
    const storeId = row?.storeId ?? (await api.createStore());
    const modelId = await api.writeModel(storeId, model.json);
    const values = { storeId, modelId, modelHash: model.hash };
    await tx.insert(openfgaStore).values(values).onConflictDoUpdate({ target: openfgaStore.singleton, set: values });
    options.log(`${row ? 'wrote model' : 'created store and wrote model'} ${modelId} in store ${storeId}`);
    return row ? 'updated' : 'created';
  });
}

/** The three OpenFGA calls setup makes. Errors carry the path and status, never the key. */
class SetupApi {
  constructor(private readonly options: AuthzSetupOptions) {}

  /** Lists stores until OpenFGA answers; a 4xx (a wrong key) fails at once, anything else is retried until `waitMs`. */
  async waitUntilAnswering(waitMs: number, pollMs: number): Promise<void> {
    const deadline = Date.now() + waitMs;
    for (;;) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- polling: one attempt at a time until OpenFGA answers.
        await this.request('GET', '/stores?page_size=1', undefined, z.unknown(), deadline - Date.now());
        return;
      } catch (error) {
        if (error instanceof OpenfgaRefusedError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        if (Date.now() + pollMs >= deadline) {
          throw new Error(`OpenFGA did not answer within ${Math.round(waitMs / 1000)} s: ${reason}`, { cause: error });
        }
        this.options.log(`waiting for OpenFGA: ${reason}`);
        // oxlint-disable-next-line no-await-in-loop -- the pause between polling attempts.
        await sleep(pollMs);
      }
    }
  }

  async createStore(): Promise<string> {
    return (await this.request('POST', '/stores', { name: STORE_NAME }, createStoreBody)).id;
  }

  async writeModel(storeId: string, modelJson: string): Promise<string> {
    const path = `/stores/${encodeURIComponent(storeId)}/authorization-models`;
    return (await this.request('POST', path, modelJson, writeModelBody)).authorization_model_id;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    timeoutMs = SETUP_REQUEST_TIMEOUT_MS,
  ): Promise<T> {
    const response = await this.options.fetch(`${this.options.apiUrl}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${this.options.presharedKey}`,
      },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, SETUP_REQUEST_TIMEOUT_MS))),
    });
    const json: unknown = await response.json().catch(() => undefined);
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      throw new OpenfgaRefusedError(response.status, errorBody.safeParse(json).data?.code);
    }
    if (!response.ok) throw new Error(`${method} ${path.split('?')[0]} answered HTTP ${response.status}`);
    return schema.parse(json);
  }
}
