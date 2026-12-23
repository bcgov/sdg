import { Logger } from '@nestjs/common';
import { describeError } from '@repo/server-core';
import { z } from 'zod';

import type { StoreIds } from './store-ids.js';

/** The fetch used to reach OpenFGA. Tests pass a fake. */
export type OpenfgaFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Each request to OpenFGA gives up after this long; with one retry a call adds about 2 s at most. */
export const OPENFGA_TIMEOUT_MS = 1000;

const READ_PAGE_SIZE = 100;

/** OpenFGA v1.23.1 refuses a write of more than 100 tuples. */
export const WRITE_CHUNK_SIZE = 100;

/** A relationship tuple: `user:<principalId>` holds `relation` on `object` (e.g. `console:sdg`). */
export interface TupleKey {
  user: string;
  relation: string;
  object: string;
}

/** `object#relation@user`: one tuple as a string, as sets and workspace history key it. */
export const tupleKey = ({ user, relation, object }: TupleKey): string => `${object}#${relation}@${user}`;

/** A read filter: `object` is required (`type:id`, or `type:` with a `user`), the others narrow it. */
export interface TupleFilter {
  object: string;
  relation?: string;
  user?: string;
}

export interface TupleChanges {
  writes?: TupleKey[];
  deletes?: TupleKey[];
}

/** `unavailable` whenever OpenFGA did not answer clearly: never read it as denied or allowed. */
export type CheckResult = 'allowed' | 'denied' | 'unavailable';

export type ReadResult = { status: 'ok'; tuples: TupleKey[] } | { status: 'unavailable' };

/**
 * The change as requests of at most `WRITE_CHUNK_SIZE` tuples, every delete before any write, so a run cut
 * short removes access rather than adding it.
 */
export function chunkChanges({ writes = [], deletes = [] }: TupleChanges): TupleChanges[] {
  const chunks: TupleChanges[] = [];
  for (let start = 0; start < deletes.length + writes.length; start += WRITE_CHUNK_SIZE) {
    const end = start + WRITE_CHUNK_SIZE;
    const chunkDeletes = deletes.slice(start, end);
    const chunkWrites = writes.slice(Math.max(0, start - deletes.length), Math.max(0, end - deletes.length));
    chunks.push({
      ...(chunkDeletes.length ? { deletes: chunkDeletes } : {}),
      ...(chunkWrites.length ? { writes: chunkWrites } : {}),
    });
  }
  return chunks;
}

/**
 * `applied`: OpenFGA confirmed (a duplicate write or a missing delete counts). `refused`: OpenFGA answered 4xx, so
 * nothing changed. `unknown`: a request may have reached OpenFGA without an answer, so read the tuple to settle it.
 * `unavailable`: nothing was sent (no store ids). A change over `WRITE_CHUNK_SIZE` tuples goes out in chunks and stops
 * at the first that isn't applied; a refusal after an earlier chunk landed answers `unknown`, since part of it changed.
 */
export type WriteResult = 'applied' | 'refused' | 'unknown' | 'unavailable';

export interface CallOptions {
  /** Retry once after a failure that may be transient (default true). */
  retry?: boolean;
}

/** core-api's only way to OpenFGA. Provided under `AUTHZ_CLIENT`; the default test kit swaps in a fake. */
export interface AuthzClient {
  check(tuple: TupleKey, options?: CallOptions): Promise<CheckResult>;
  read(filter: TupleFilter, options?: CallOptions): Promise<ReadResult>;
  write(changes: TupleChanges): Promise<WriteResult>;
}

export interface OpenfgaClientOptions {
  apiUrl: string;
  presharedKey: string;
  /** From `core.openfga_store`; null until `authz-setup` has run, and then every call is unavailable. */
  store: StoreIds | null;
  fetch: OpenfgaFetch;
  timeoutMs?: number;
}

/** A sent request's outcome: an answer, a 4xx refusal, or a failure that may be transient (and may have landed). */
type Outcome<T> = { kind: 'ok'; body: T } | { kind: 'refused'; status: number } | { kind: 'failed'; error: unknown };

class OpenfgaHttpError extends Error {
  constructor(readonly status: number) {
    super(`OpenFGA responded with HTTP ${status}`);
    this.name = 'OpenfgaHttpError';
  }
}

const checkBody = z.object({ allowed: z.boolean() });
const tupleKeySchema = z.object({ user: z.string(), relation: z.string(), object: z.string() });
const readBody = z.object({
  tuples: z.array(z.object({ key: tupleKeySchema })),
  continuation_token: z.string().optional(),
});
const writeBody = z.unknown();

/** OpenFGA's HTTP API through an injected fetch, with a per-request deadline and at most one retry. */
export class OpenfgaClient implements AuthzClient {
  private readonly logger = new Logger(OpenfgaClient.name);
  private readonly timeoutMs: number;

  constructor(private readonly options: OpenfgaClientOptions) {
    this.timeoutMs = options.timeoutMs ?? OPENFGA_TIMEOUT_MS;
  }

  async check(tuple: TupleKey, options: CallOptions = {}): Promise<CheckResult> {
    const store = this.options.store;
    if (!store) return this.noStore('check');
    const body = { tuple_key: tuple, authorization_model_id: store.modelId };
    const outcome = await this.call(store, 'check', body, checkBody, options);
    if (outcome.kind !== 'ok') return 'unavailable';
    return outcome.body.allowed ? 'allowed' : 'denied';
  }

  async read(filter: TupleFilter, options: CallOptions = {}): Promise<ReadResult> {
    const store = this.options.store;
    if (!store) return { status: this.noStore('read') };
    const tuples: TupleKey[] = [];
    let token: string | undefined;
    do {
      const body = { tuple_key: filter, page_size: READ_PAGE_SIZE, ...(token ? { continuation_token: token } : {}) };
      // oxlint-disable-next-line no-await-in-loop -- each page's continuation token comes from the one before.
      const outcome = await this.call(store, 'read', body, readBody, options);
      if (outcome.kind !== 'ok') return { status: 'unavailable' };
      tuples.push(...outcome.body.tuples.map(({ key }) => key));
      token = outcome.body.continuation_token;
    } while (token);
    return { status: 'ok', tuples };
  }

  async write(changes: TupleChanges): Promise<WriteResult> {
    const store = this.options.store;
    if (!store) return this.noStore('write');
    const chunks = chunkChanges(changes);
    for (const [index, chunk] of chunks.entries()) {
      // oxlint-disable-next-line no-await-in-loop -- in order: every delete lands before any write.
      const result = await this.writeChunk(store, chunk);
      if (result !== 'applied') return index > 0 && result === 'refused' ? 'unknown' : result;
    }
    return 'applied';
  }

  private async writeChunk(store: StoreIds, changes: TupleChanges): Promise<WriteResult> {
    const body = {
      authorization_model_id: store.modelId,
      ...(changes.writes?.length ? { writes: { tuple_keys: changes.writes, on_duplicate: 'ignore' } } : {}),
      ...(changes.deletes?.length ? { deletes: { tuple_keys: changes.deletes, on_missing: 'ignore' } } : {}),
    };
    const outcome = await this.call(store, 'write', body, writeBody, {});
    if (outcome.kind === 'ok') return 'applied';
    return outcome.kind === 'refused' ? 'refused' : 'unknown';
  }

  private noStore(operation: string): 'unavailable' {
    this.logger.warn({ msg: 'OpenFGA store ids are not loaded; authz-setup has not run', operation });
    return 'unavailable';
  }

  /** Sends the request, and once more after a transient failure when `retry` allows. */
  private async call<T>(
    store: StoreIds,
    operation: string,
    body: unknown,
    schema: z.ZodType<T>,
    { retry = true }: CallOptions,
  ): Promise<Outcome<T>> {
    let outcome = await this.attempt(store, operation, body, schema);
    if (outcome.kind === 'failed' && retry) outcome = await this.attempt(store, operation, body, schema);
    if (outcome.kind === 'failed') {
      this.logger.warn({ msg: 'OpenFGA call failed', operation, error: describeError(outcome.error) });
    } else if (outcome.kind === 'refused') {
      this.logger.warn({ msg: 'OpenFGA refused the call', operation, status: outcome.status });
    }
    return outcome;
  }

  private async attempt<T>(
    store: StoreIds,
    operation: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<Outcome<T>> {
    try {
      const response = await this.options.fetch(`${this.options.apiUrl}/stores/${store.storeId}/${operation}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          authorization: `Bearer ${this.options.presharedKey}`,
        },
        body: JSON.stringify(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        await response.body?.cancel();
        return { kind: 'refused', status: response.status };
      }
      if (!response.ok) {
        await response.body?.cancel();
        return { kind: 'failed', error: new OpenfgaHttpError(response.status) };
      }
      return { kind: 'ok', body: schema.parse(await response.json()) };
    } catch (error) {
      return { kind: 'failed', error };
    }
  }
}
