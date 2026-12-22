import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { z } from 'zod';

import { OpenfgaClient, type OpenfgaFetch } from './openfga.client.js';

const STORE = { storeId: 'store-1', modelId: 'model-1' };
const ADMIN = { user: 'user:4d1c', relation: 'admin', object: 'console:sdg' };
const KEY = 'fga-key-secret';

type Answer = Response | Error | 'hang';

/** A fetch that gives each answer in turn ('hang' waits for the abort signal) and records every request. */
function fakeFetch(...answers: Answer[]) {
  const calls: { url: string; init: RequestInit; body: unknown }[] = [];
  const impl = vi.fn<OpenfgaFetch>(async (url, init) => {
    calls.push({ url, init, body: JSON.parse(typeof init.body === 'string' ? init.body : '') });
    const answer = answers.shift() ?? new Error('no answer left');
    if (answer === 'hang') {
      return new Promise<Response>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      });
    }
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { impl, calls };
}

const json = (body: unknown, status = 200): Response => Response.json(body, { status });

const tuple = (user: string) => ({ key: { ...ADMIN, user }, timestamp: '2026-12-21T00:00:00Z' });

function client(fetchImpl: OpenfgaFetch, store: typeof STORE | null = STORE): OpenfgaClient {
  return new OpenfgaClient({
    apiUrl: 'http://openfga:8080',
    presharedKey: KEY,
    store,
    fetch: fetchImpl,
    timeoutMs: 20,
  });
}

let warn: MockInstance<Logger['warn']>;

beforeEach(() => {
  warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('OpenfgaClient.check', () => {
  it('Should pass allowed and denied through, with the key, the store and the model', async () => {
    const { impl, calls } = fakeFetch(json({ allowed: true }), json({ allowed: false, resolution: '' }));
    expect(await client(impl).check(ADMIN)).toBe('allowed');
    expect(await client(impl).check(ADMIN)).toBe('denied');
    expect(calls[0]?.url).toBe('http://openfga:8080/stores/store-1/check');
    expect(calls[0]?.init.method).toBe('POST');
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe(`Bearer ${KEY}`);
    expect(calls[0]?.body).toEqual({ tuple_key: ADMIN, authorization_model_id: 'model-1' });
  });

  it.each<[string, Answer]>([
    ['a 5xx', json({ code: 'internal_error' }, 500)],
    ['a timeout', 'hang'],
    ['a network error', new TypeError('fetch failed')],
    ['a malformed body', json({ allowed: 'yes' })],
  ])('Should answer unavailable after %s, having tried exactly twice', async (_, answer) => {
    const { impl } = fakeFetch(answer, answer);
    expect(await client(impl).check(ADMIN)).toBe('unavailable');
    expect(impl).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ msg: 'OpenFGA call failed', operation: 'check' }));
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
  });

  it('Should succeed on the retry after one failure', async () => {
    const { impl } = fakeFetch(new TypeError('fetch failed'), json({ allowed: true }));
    expect(await client(impl).check(ADMIN)).toBe('allowed');
    expect(impl).toHaveBeenCalledTimes(2);
  });

  it('Should not retry a 4xx, nor anything when retries are off', async () => {
    const refused = fakeFetch(json({ code: 'validation_error' }, 400));
    expect(await client(refused.impl).check(ADMIN)).toBe('unavailable');
    expect(refused.impl).toHaveBeenCalledTimes(1);
    const once = fakeFetch(json({}, 503), json({ allowed: true }));
    expect(await client(once.impl).check(ADMIN, { retry: false })).toBe('unavailable');
    expect(once.impl).toHaveBeenCalledTimes(1);
  });
});

describe('OpenfgaClient.read', () => {
  it('Should follow continuation tokens and return every tuple key', async () => {
    const { impl, calls } = fakeFetch(
      json({ tuples: [tuple('user:a')], continuation_token: 'next' }),
      json({ tuples: [tuple('user:b')], continuation_token: '' }),
    );
    const result = await client(impl).read({ object: 'console:sdg', relation: 'admin' });
    expect(result).toEqual({
      status: 'ok',
      tuples: [
        { ...ADMIN, user: 'user:a' },
        { ...ADMIN, user: 'user:b' },
      ],
    });
    expect(calls[0]?.url).toBe('http://openfga:8080/stores/store-1/read');
    expect(calls[0]?.body).toEqual({ tuple_key: { object: 'console:sdg', relation: 'admin' }, page_size: 100 });
    expect(calls[1]?.body).toMatchObject({ continuation_token: 'next' });
  });

  it.each<[string, Answer]>([
    ['a 5xx', json({}, 502)],
    ['a timeout', 'hang'],
    ['a network error', new TypeError('fetch failed')],
    ['a malformed body', json({ tuples: 'none' })],
  ])('Should answer unavailable after %s, retrying at most once', async (_, answer) => {
    const { impl } = fakeFetch(answer, answer, answer);
    expect(await client(impl).read({ object: 'console:sdg' })).toEqual({ status: 'unavailable' });
    expect(impl).toHaveBeenCalledTimes(2);
  });
});

describe('OpenfgaClient.write', () => {
  it('Should write and delete in one request, ignoring duplicates and missing tuples', async () => {
    const { impl, calls } = fakeFetch(json({}));
    const portalUser = { user: 'user:4d1c', relation: 'user', object: 'portal:sdg' };
    expect(await client(impl).write({ writes: [portalUser], deletes: [ADMIN] })).toBe('applied');
    expect(calls[0]?.url).toBe('http://openfga:8080/stores/store-1/write');
    expect(calls[0]?.body).toEqual({
      authorization_model_id: 'model-1',
      writes: { tuple_keys: [portalUser], on_duplicate: 'ignore' },
      deletes: { tuple_keys: [ADMIN], on_missing: 'ignore' },
    });
  });

  it('Should answer refused for a 4xx, which OpenFGA did not apply', async () => {
    const { impl } = fakeFetch(json({ code: 'validation_error' }, 400));
    expect(await client(impl).write({ writes: [ADMIN] })).toBe('refused');
    expect(impl).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Answer]>([
    ['a 5xx', json({}, 500)],
    ['a timeout', 'hang'],
    ['a network error', new TypeError('fetch failed')],
  ])('Should answer unknown after %s twice, since the write may have landed', async (_, answer) => {
    const { impl } = fakeFetch(answer, answer);
    expect(await client(impl).write({ deletes: [ADMIN] })).toBe('unknown');
    expect(impl).toHaveBeenCalledTimes(2);
  });
});

const keys = (count: number, relation: string) =>
  Array.from({ length: count }, (_, i) => ({ user: `user:${i}`, relation, object: 'workspace:w1' }));

const chunkBody = z.object({
  writes: z.object({ tuple_keys: z.array(z.unknown()) }).optional(),
  deletes: z.object({ tuple_keys: z.array(z.unknown()) }).optional(),
});

/** How many deletes and writes one write request carried. */
function sizes(body: unknown) {
  const { writes, deletes } = chunkBody.parse(body);
  return { deletes: deletes?.tuple_keys.length ?? 0, writes: writes?.tuple_keys.length ?? 0 };
}

describe('OpenfgaClient.write in chunks (KTD6)', () => {
  it('Should send 250 tuples as three calls of at most 100, every delete before any write', async () => {
    const { impl, calls } = fakeFetch(json({}), json({}), json({}));
    expect(await client(impl).write({ writes: keys(120, 'viewer'), deletes: keys(130, 'editor') })).toBe('applied');
    expect(calls.map(({ body }) => sizes(body))).toEqual([
      { deletes: 100, writes: 0 },
      { deletes: 30, writes: 70 },
      { deletes: 0, writes: 50 },
    ]);
  });

  it('Should stop at the first chunk that fails, answering unknown once an earlier chunk has landed', async () => {
    const refusedFirst = fakeFetch(json({}, 400));
    expect(await client(refusedFirst.impl).write({ writes: keys(150, 'viewer') })).toBe('refused');
    expect(refusedFirst.impl).toHaveBeenCalledTimes(1);

    const refusedLater = fakeFetch(json({}), json({}, 400));
    expect(await client(refusedLater.impl).write({ writes: keys(250, 'viewer') })).toBe('unknown');
    expect(refusedLater.impl).toHaveBeenCalledTimes(2);
  });

  it('Should send nothing for an empty change', async () => {
    const { impl } = fakeFetch();
    expect(await client(impl).write({})).toBe('applied');
    expect(impl).not.toHaveBeenCalled();
  });
});

describe('OpenfgaClient without store ids', () => {
  it('Should answer unavailable to every call without reaching OpenFGA', async () => {
    const { impl } = fakeFetch(json({ allowed: true }));
    const fga = client(impl, null);
    expect(await fga.check(ADMIN)).toBe('unavailable');
    expect(await fga.read({ object: 'console:sdg' })).toEqual({ status: 'unavailable' });
    expect(await fga.write({ writes: [ADMIN] })).toBe('unavailable');
    expect(impl).not.toHaveBeenCalled();
  });
});
