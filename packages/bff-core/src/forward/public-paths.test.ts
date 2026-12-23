import { Logger } from '@nestjs/common';
import { startFakeIdp, type FakeIdp } from '@repo/auth/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { sessions } from '../session/sessions.schema.js';
import { createBffTestApp, setCookies, setTokens, signIn, type BffTestApp } from '../test-support/bff-app.js';
import { createTestSessionDatabase, type TestSessionDatabase } from '../test-support/database.js';
import { json, startCoreApiStub, type CoreApiStub } from '../testing/core-api-stub.js';

const LIST = '/api/v1/shared/services';
const GUIDE = `${LIST}/6f1c2a4e-8b3d-4f5a-9c7e-1d2b3a4c5d6e`;

describe('BffForwardController on public paths (KTD12, R27)', () => {
  let idp: FakeIdp;
  let coreApi: CoreApiStub;
  let database: TestSessionDatabase;
  let t: BffTestApp;

  beforeAll(async () => {
    [idp, coreApi, database] = await Promise.all([startFakeIdp(), startCoreApiStub(), createTestSessionDatabase()]);
    t = await createBffTestApp({ idp, coreApi, database, overrides: { publicPaths: [LIST, `${LIST}/:id`] } });
  }, 60_000);

  afterAll(async () => {
    await t.close();
    await Promise.all([idp.close(), coreApi.close(), database.close()]);
  });

  beforeEach(async () => {
    await database.db.delete(sessions);
    coreApi.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([LIST, `${LIST}?q=a%2Fb&offset=20`, GUIDE])(
    'Should forward a signed-out GET to %s unchanged, without the cookie or Authorization the browser sent',
    async (path) => {
      const res = await t.http().get(path).set('authorization', 'Bearer browser-token').set('cookie', 'other=1');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ forwarded: path });
      expect(coreApi.received.map(({ method, url }) => [method, url])).toEqual([['GET', path]]);
      expect(coreApi.received[0]?.headers).not.toHaveProperty('authorization');
      expect(coreApi.received[0]?.headers).not.toHaveProperty('cookie');
    },
  );

  it('Should forward a signed-in GET with no token, leaving an expiring session unread and unrenewed', async () => {
    const { agent, sid } = await signIn(t, idp);
    await setTokens(t, sid, { expiresAt: Date.now() + 10_000, refreshToken: idp.issueRefreshToken() });
    coreApi.reset();
    const before = await database.db.select().from(sessions);
    const refresh = vi.spyOn(t.oidc, 'refresh');
    const read = vi.spyOn(t.store, 'get');
    const res = await agent.get(GUIDE);
    expect(res.status).toBe(200);
    expect(coreApi.received).toHaveLength(1);
    expect(coreApi.received[0]?.headers).not.toHaveProperty('authorization');
    expect(coreApi.received[0]?.headers).not.toHaveProperty('cookie');
    expect(setCookies(res)).toEqual([]);
    expect(refresh).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(await database.db.select().from(sessions)).toEqual(before);
  });

  it.each([401, 404])("Should relay core-api's %i and keep the caller's session", async (status) => {
    const { agent } = await signIn(t, idp);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    coreApi.respond = json(status, { message: 'core-api says no' });
    const res = await agent.get(GUIDE);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ message: 'core-api says no' });
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it.each(['post', 'put', 'patch', 'delete', 'head'] as const)(
    'Should answer 401 to a signed-out %s to a public path without contacting core-api',
    async (method) => {
      expect((await t.http()[method](LIST)).status).toBe(401);
      expect((await t.http()[method](GUIDE)).status).toBe(401);
      expect(coreApi.received).toEqual([]);
    },
  );

  it.each([
    ['an extra segment', `${GUIDE}/history`, 401],
    ['a trailing slash on the list', `${LIST}/`, 401],
    ['a trailing slash on a guide', `${GUIDE}/`, 401],
    ['another version', '/api/v2/shared/services', 401],
    ['another audience', '/api/v1/portal/services', 401],
    ['a longer name', `${LIST}-drafts`, 401],
    ['a different case', '/api/v1/shared/Services', 401],
    ['a percent-encoded letter', '/api/v1/shared/%73ervices', 401],
    ['a double-encoded slash', `${LIST}/a%252Fb`, 401],
    ['an encoded query mark', `${LIST}/a%3Fb`, 401],
    ['a matrix parameter', `${LIST}/a;b=c`, 401],
    // normalizeRequestTarget refuses these for every caller, so they never reach the session check.
    ['an encoded slash', `${LIST}/a%2Fb`, 404],
    ['an encoded backslash', `${LIST}/a%5Cb`, 404],
    ['a raw dot segment', `${LIST}/..`, 404],
    ['an encoded dot segment', `${LIST}/%2e%2e`, 404],
    ['an empty segment', `/api/v1/shared//services`, 404],
  ])('Should not treat %s (%s) as public: signed out, %i', async (_case, path, status) => {
    expect((await t.http().get(path)).status).toBe(status);
    expect(coreApi.received).toEqual([]);
  });

  it('Should still send the token to a path that is not public', async () => {
    const { agent } = await signIn(t, idp);
    coreApi.reset();
    expect((await agent.get(`${GUIDE}/history`)).status).toBe(200);
    expect(coreApi.received.map(({ headers }) => headers.authorization)).toEqual(['Bearer access-token']);
  });
});
