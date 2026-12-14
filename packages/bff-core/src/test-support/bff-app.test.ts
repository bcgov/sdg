import { Logger } from '@nestjs/common';
import { startFakeIdp, type FakeIdp } from '@repo/auth/testing';
import type supertest from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { sessions } from '../session/sessions.schema.js';
import { json, startCoreApiStub, type CoreApiStub } from '../testing/core-api-stub.js';
import { createBffTestApp, sessionIdFrom, setCookies, setTokens, signIn, type BffTestApp } from './bff-app.js';
import { createTestSessionDatabase, type TestSessionDatabase } from './database.js';

function fakeResponse(headers: Record<string, unknown>): supertest.Response {
  return Object.assign(Object.create(null), { headers });
}

describe('bff-app test support', () => {
  let idp: FakeIdp;
  let coreApi: CoreApiStub;
  let database: TestSessionDatabase;
  let t: BffTestApp;

  beforeAll(async () => {
    [idp, coreApi, database] = await Promise.all([startFakeIdp(), startCoreApiStub(), createTestSessionDatabase()]);
    t = await createBffTestApp({ idp, coreApi, database });
  }, 60_000);

  afterAll(async () => {
    await t.close();
    await Promise.all([idp.close(), coreApi.close(), database.close()]);
  });

  beforeEach(async () => {
    coreApi.reset();
    await database.db.delete(sessions);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('covers signIn, sessionIdFrom, setCookies, and setTokens including error and fallback branches', async () => {
    expect(sessionIdFrom(fakeResponse({}))).toBeUndefined();
    expect(sessionIdFrom(fakeResponse({ 'set-cookie': ['portal.sid'] }))).toBeUndefined();
    expect(sessionIdFrom(fakeResponse({ 'set-cookie': ['portal.sid=plain'] }))).toBeUndefined();

    expect(setCookies(fakeResponse({ 'set-cookie': 'a=1' }))).toEqual(['a=1']);
    expect(setCookies(fakeResponse({ 'set-cookie': ['a=1', 42] }))).toEqual(['a=1']);
    expect(setCookies(fakeResponse({}))).toEqual([]);

    await expect(setTokens(t, 'missing-sid', {})).rejects.toThrow('no signed-in session missing-sid');

    const { sid } = await signIn(t, idp);
    await expect(setTokens(t, sid, { accessToken: 'updated' })).resolves.toMatchObject({
      accessToken: 'updated',
    });

    const storeSet = vi.spyOn(t.store, 'set');
    storeSet.mockImplementationOnce((_sid, _sess, cb) => cb?.(new Error('db fail')));
    await expect(setTokens(t, sid, {})).rejects.toThrow('db fail');
    storeSet.mockImplementationOnce((_sid, _sess, cb) => cb?.('string fail'));
    await expect(setTokens(t, sid, {})).rejects.toThrow('string fail');

    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    coreApi.respond = json(403, { message: 'Forbidden' });
    await expect(signIn(t, idp)).rejects.toThrow('sign-in failed: 302');

    const bareAgent = Object.assign(Object.create(null), {
      get: (path: string) => ({
        query: () =>
          Promise.resolve(
            path === '/api/auth/login'
              ? { headers: { location: 'https://idp.test/auth' } }
              : { status: 302, headers: {}, text: 'missing cookie' },
          ),
      }),
    });
    await expect(signIn(t, idp, bareAgent)).rejects.toThrow('sign-in failed: 302 missing cookie');

    const noLocAgent = Object.assign(Object.create(null), {
      get: () => ({ query: () => Promise.resolve({ headers: {} }) }),
    });
    await expect(signIn(t, idp, noLocAgent)).rejects.toThrow(/Invalid URL/);
  });
});
