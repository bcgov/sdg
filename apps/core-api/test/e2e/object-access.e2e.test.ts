import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import { createService, openVersion, servicesPath } from '../../src/testing/services.js';
import { createWorkspace, setSelfService, signInStaff, WORKSPACES } from '../../src/testing/workspaces.js';
import { hasNoData, send } from './support/callers.js';

/**
 * Object-level authorization (SDG-767, BOLA/IDOR). Resident-facing routes take no object id, except a published
 * service's guide, which is the same for everyone: each answers for the principal of the caller's own token. Resident B's id, sent every way a client could, must not get B's record for A.
 * Workspace routes take the workspace's id: an admin of one workspace, sending it every way a client could, can neither
 * read nor change another, or a service that belongs to it. Organizations are shared: all console staff read them, only console admins change them. Every
 * other route that takes an id is a console-admin route, where an admin manages every object by design.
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
        ({ token: r.token, principalId: r.principalId } = await t.signInResident({ sub: r.sub }));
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

describe('Object-level authorization: a workspace admin acts only on their own workspace (R18, KTD13)', () => {
  let t: TestApp;
  let priya: SignedIn;
  let alex: SignedIn;
  let housing: string;
  let parks: string;

  beforeAll(async () => {
    t = await createTestApp();
    await setSelfService(t, true);
    const admin = await t.signInConsoleAdmin({ sub: 'object-access-admin' });
    [priya, alex] = await Promise.all([signInStaff(t, 'object-access-priya'), signInStaff(t, 'object-access-alex')]);
    housing = await createWorkspace(t, admin.token, 'Housing Supports', priya.principalId);
    parks = await createWorkspace(t, admin.token, 'Parks Permits', alex.principalId);
  });

  afterAll(() => t.close());

  it("Should refuse the admin of Housing Supports Parks Permits' detail and edit, whatever id is sent alongside", async () => {
    const auth = `Bearer ${priya.token}`;
    const own = { workspaceId: housing, id: housing };
    const responses = await Promise.all([
      send(t, 'GET', `${WORKSPACES}/${parks}?workspaceId=${housing}`, priya.token),
      t.http().get(`${WORKSPACES}/${parks}`).set('Authorization', auth).set('X-Workspace-Id', housing),
      t
        .http()
        .patch(`${WORKSPACES}/${parks}`)
        .set('Authorization', auth)
        .send({ name: 'Taken over', ...own }),
      t
        .http()
        .patch(`${WORKSPACES}/${parks}?workspaceId=${housing}`)
        .set('Authorization', auth)
        .send({ name: 'Taken' }),
    ]);
    expect(responses.map((res) => [res.status, res.body.reason, hasNoData(res.body)])).toEqual(
      responses.map(() => [403, 'workspace-not-member', true]),
    );
    const own200 = await t.http().patch(`${WORKSPACES}/${housing}`).set('Authorization', auth).send({ name: 'Mine' });
    expect([own200.status, own200.body.id]).toEqual([200, housing]);
    const parksNow = await t.database.db.query.workspaces.findFirst({ where: (w, { eq }) => eq(w.id, parks) });
    expect(parksNow?.name).toBe('Parks Permits');
  });

  it("Should refuse the admin of Housing Supports Parks Permits' members, and touch none of them from Housing", async () => {
    const auth = `Bearer ${priya.token}`;
    const parksMembers = `${WORKSPACES}/${parks}/members`;
    const responses = await Promise.all([
      send(t, 'GET', `${parksMembers}?workspaceId=${housing}`, priya.token),
      t
        .http()
        .post(parksMembers)
        .set('Authorization', auth)
        .send({ principalId: priya.principalId, workspaceId: housing }),
      t
        .http()
        .put(`${parksMembers}/${alex.principalId}`)
        .set('Authorization', auth)
        .set('X-Workspace-Id', housing)
        .send({ role: 'viewer' }),
      t.http().delete(`${parksMembers}/${alex.principalId}?workspaceId=${housing}`).set('Authorization', auth),
      t
        .http()
        .post(`${parksMembers}/people`)
        .set('Authorization', auth)
        .send({ query: 'object-access', workspaceId: housing }),
      t.http().post(`${parksMembers}/leave`).set('Authorization', auth).send({ workspaceId: housing }),
    ]);
    expect(responses.map((res) => [res.status, res.body.reason, hasNoData(res.body)])).toEqual(
      responses.map(() => [403, 'workspace-not-member', true]),
    );
    // Parks' admin, named through Housing's path, is no member there: nothing in Parks changes.
    const throughOwn = await Promise.all([
      t
        .http()
        .put(`${WORKSPACES}/${housing}/members/${alex.principalId}`)
        .set('Authorization', auth)
        .send({ role: 'viewer' }),
      t.http().delete(`${WORKSPACES}/${housing}/members/${alex.principalId}`).set('Authorization', auth),
    ]);
    expect(throughOwn.map((res) => [res.status, res.body.reason])).toEqual([
      [404, 'not-member'],
      [404, 'not-member'],
    ]);
    const parksNow = await t.database.db.query.workspaceMembers.findMany({
      where: (m, { eq }) => eq(m.workspaceId, parks),
    });
    expect(parksNow).toEqual([
      expect.objectContaining({ principalId: alex.principalId, role: 'admin', state: 'active' }),
    ]);
  });

  it("Should answer 404 on every service route for Parks Permits' service named through Housing Supports (KTD9)", async () => {
    const service = await createService(t, alex.token, parks, 'Parks secret plans');
    const { versionId, revision } = openVersion(service);
    const throughOwn = servicesPath(housing, `/${service.id}`);
    const save = { versionId, revision, content: { name: { en: 'Taken over' } } };
    const responses = [
      await send(t, 'GET', throughOwn, priya.token),
      await send(t, 'GET', `${throughOwn}?workspaceId=${parks}`, priya.token),
      await send(t, 'GET', `${throughOwn}/versions/${versionId}`, priya.token),
      await send(t, 'GET', `${throughOwn}/history`, priya.token),
      await send(t, 'POST', `${throughOwn}/draft`, priya.token),
      await send(t, 'PUT', `${throughOwn}/draft`, priya.token, save),
      await send(t, 'DELETE', `${throughOwn}/draft?versionId=${versionId}&revision=${revision}`, priya.token),
      await send(t, 'POST', `${throughOwn}/submit`, priya.token, { versionId, revision }),
      await send(t, 'POST', `${throughOwn}/withdraw`, priya.token, { versionId, revision }),
      await send(t, 'POST', `${throughOwn}/return`, priya.token, { versionId, revision, comment: 'Mine now' }),
      await send(t, 'POST', `${throughOwn}/publish`, priya.token, { versionId, revision }),
      await send(t, 'POST', `${throughOwn}/republish`, priya.token),
      await send(t, 'POST', `${throughOwn}/unpublish`, priya.token),
      await send(t, 'DELETE', `${throughOwn}?versionId=${versionId}&revision=${revision}`, priya.token),
    ];
    expect(responses.map((res) => [res.status, res.body])).toEqual(
      responses.map(() => [404, { statusCode: 404, error: 'Not Found', message: 'No such service' }]),
    );
    const list = await send(t, 'GET', servicesPath(housing), priya.token);
    expect([list.status, list.body.items]).toEqual([200, []]);
    const now = await send(t, 'GET', servicesPath(parks, `/${service.id}`), alex.token);
    expect([now.status, now.body]).toEqual([200, service]);
  });
});
