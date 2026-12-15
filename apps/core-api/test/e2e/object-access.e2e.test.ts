import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '../../src/testing/app.js';
import { hasNoData, requireStatus, send } from './support/callers.js';

/**
 * Object-level authorization (SDG-767, BOLA/IDOR). Resident-facing routes take no object id: each answers for the
 * principal of the caller's own token. Resident B's id, sent every way a client could, must not get B's record for A.
 * (The only routes that take an id are console-admin routes, where an admin manages every object by design.)
 */

interface Resident {
  readonly sub: string;
  readonly name: string;
  readonly email: string;
  token: string;
  principalId: string;
}

const resident = (sub: string, name: string, email: string): Resident => ({
  sub,
  name,
  email,
  token: '',
  principalId: '',
});

const RESIDENT_ROUTES = ['/api/v1/shared/me', '/api/v1/portal/profile'] as const;

/** The other resident's id, as a query parameter, a header, a path segment and a body. */
function attempts(t: TestApp, route: string, caller: Resident, other: Resident) {
  const auth = `Bearer ${caller.token}`;
  const query = `?principalId=${other.principalId}&id=${other.principalId}&sub=${other.sub}`;
  return [
    send(t, 'GET', `${route}${query}`, caller.token),
    t.http().get(route).set('Authorization', auth).set('X-Principal-Id', other.principalId).set('X-User-Id', other.sub),
    t.http().get(`${route}/${other.principalId}`).set('Authorization', auth),
    t.http().get(route).set('Authorization', auth).send({ principalId: other.principalId, sub: other.sub }),
  ];
}

describe('Object-level authorization: residents see only their own record (SDG-767)', () => {
  let t: TestApp;
  const a = resident('resident-a', 'Resident A', 'resident-a@example.com');
  const b = resident('resident-b', 'Resident B', 'resident-b@example.com');

  beforeAll(async () => {
    t = await createTestApp();
    for (const r of [a, b]) t.idp.profiles[r.sub] = { name: r.name, email: r.email, email_verified: true };
    await Promise.all(
      [a, b].map(async (r) => {
        r.token = await t.idp.portalToken({ sub: r.sub });
        const login = await send(t, 'POST', '/internal/principals/login', r.token);
        requireStatus(login, 200, `${r.name} sign-in`);
        r.principalId = String(login.body.principalId);
      }),
    );
    if (a.principalId === b.principalId) throw new Error('The two residents share a principal');
  });

  afterAll(() => t.close());

  it.each([
    ['A', a],
    ['B', b],
  ] as const)('Should give resident %s their own /shared/me and /portal/profile', async (_label, r) => {
    const me = await send(t, 'GET', '/api/v1/shared/me', r.token);
    expect(me.body).toEqual({ id: r.principalId, name: r.name, email: r.email });
    const profile = await send(t, 'GET', '/api/v1/portal/profile', r.token);
    expect(profile.status).toBe(200);
    expect(profile.body).toMatchObject({ name: r.name, email: r.email });
  });

  it.each([
    ['A', a, b],
    ['B', b, a],
  ] as const)(
    "Should never give resident %s the other's record, whatever id is sent",
    async (_label, caller, other) => {
      const responses = await Promise.all(RESIDENT_ROUTES.flatMap((route) => attempts(t, route, caller, other)));
      // A 200 is the caller's own record; anything else is a 404 (an id in the path is no route) with no data. Nest's
      // 404 message names the path the caller sent, so it holds the id they sent, and nothing of the other resident.
      const actual = responses.map((res) => {
        const text = JSON.stringify(res.body);
        const own =
          res.status === 200 ? text.includes(caller.email) && !text.includes(other.principalId) : hasNoData(res.body);
        return [res.status === 200 || res.status === 404, own, text.includes(other.email)];
      });
      expect(actual).toEqual(responses.map(() => [true, true, false]));
    },
  );
});
