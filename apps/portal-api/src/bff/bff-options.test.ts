import { json } from '@repo/bff-core/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, signIn, type TestApp } from '../testing/app.js';

const OPTIONAL_SESSION_PATHS = ['/api/v1/shared/flags', '/api/v1/shared/hello-world'];

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
}, 60_000);

afterAll(() => t.close());

beforeEach(() => {
  t.coreApi.reset();
});

const authorizations = () => t.coreApi.received.map(({ headers }) => headers.authorization);

describe('portal-api forwarding without a session (KTD2, R4, R5)', () => {
  it.each(OPTIONAL_SESSION_PATHS)(
    'Should forward a signed-out GET to %s to core-api with no Authorization and relay its answer',
    async (path) => {
      const res = await t.http().get(path);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ forwarded: path });
      expect(authorizations()).toEqual([undefined]);
    },
  );

  it.each(['/api/v1/portal/things', '/api/v1/shared/other'])(
    'Should answer 401 to a signed-out GET to %s without contacting core-api',
    async (path) => {
      expect((await t.http().get(path)).status).toBe(401);
      expect(t.coreApi.received).toEqual([]);
    },
  );

  it('Should answer 401 to a signed-out POST to /api/v1/shared/flags without contacting core-api', async () => {
    expect((await t.http().post('/api/v1/shared/flags').send({})).status).toBe(401);
    expect(t.coreApi.received).toEqual([]);
  });

  it("Should forward a signed-in resident's Bearer token on /api/v1/shared/flags", async () => {
    const { agent } = await signIn(t);
    t.coreApi.reset();
    expect((await agent.get('/api/v1/shared/flags')).status).toBe(200);
    expect(authorizations()).toEqual([expect.stringMatching(/^Bearer /)]);
  });
});

describe('portal-api public paths (KTD12, R27, R30)', () => {
  const LIST = '/api/v1/shared/services';
  const GUIDE = `${LIST}/6f1c2a4e-8b3d-4f5a-9c7e-1d2b3a4c5d6e`;

  it.each([LIST, `${LIST}?q=tax`, GUIDE])("Should relay core-api's 200 to a signed-out GET to %s", async (path) => {
    const res = await t.http().get(path);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ forwarded: path });
    expect(t.coreApi.received[0]?.headers).not.toHaveProperty('authorization');
  });

  it.each([LIST, GUIDE])("Should send no token or cookie on a signed-in resident's GET to %s", async (path) => {
    const { agent } = await signIn(t);
    t.coreApi.reset();
    expect((await agent.get(path)).status).toBe(200);
    expect(t.coreApi.received).toHaveLength(1);
    expect(t.coreApi.received[0]?.headers).not.toHaveProperty('authorization');
    expect(t.coreApi.received[0]?.headers).not.toHaveProperty('cookie');
  });

  it("Should relay core-api's 404 for a guide that isn't published", async () => {
    t.coreApi.respond = json(404, { statusCode: 404, message: 'Not Found' });
    const res = await t.http().get(GUIDE);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ statusCode: 404, message: 'Not Found' });
    expect(t.coreApi.received).toHaveLength(1);
  });

  it.each([
    ['post', LIST, 401],
    ['post', GUIDE, 401],
    ['get', `${GUIDE}/history`, 401],
    // An encoded slash is refused for every caller before the session check.
    ['get', `${LIST}/a%2Fb`, 404],
  ] as const)('Should not forward a signed-out %s to %s: %i', async (method, path, status) => {
    expect((await t.http()[method](path)).status).toBe(status);
    expect(t.coreApi.received).toEqual([]);
  });
});
