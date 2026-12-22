import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { deletePrincipals } from '../testing/database.js';

const PEOPLE = '/api/v1/console/people';

describe('GET /api/v1/console/people/:principalId (R18, KTD13)', () => {
  let t: TestApp;
  let me: SignedIn;

  const detail = (principalId: string) =>
    t.http().get(`${PEOPLE}/${principalId}`).set('Authorization', `Bearer ${me.token}`);

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await deletePrincipals(t.database.db);
    me = await t.signInConsoleAdmin({ sub: 'idir-me' });
  });

  it('Should answer a person’s details, latest sign-ins and the roles they hold now', async () => {
    t.idp.profiles['resident-1'] = { name: 'Grace Hopper', email: 'grace@example.com' };
    const resident = await t.signInResident({ sub: 'resident-1' });

    const res = await detail(resident.principalId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      principalId: resident.principalId,
      displayName: 'Grace Hopper',
      email: 'grace@example.com',
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      portalSignedInAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
      consoleSignedInAt: null,
      roles: { status: 'ok', held: ['portal-user'] },
    });

    const mine = await detail(me.principalId);
    expect(mine.body).toMatchObject({ portalSignedInAt: null, roles: { status: 'ok', held: ['console-admin'] } });
  });

  it('Should still answer the details with roles marked unavailable when OpenFGA cannot read them', async () => {
    const resident = await t.signInResident({ sub: 'resident-1' });
    t.authz.failReads(2);
    const res = await detail(resident.principalId);
    expect([res.status, res.body.principalId, res.body.roles]).toEqual([
      200,
      resident.principalId,
      { status: 'unavailable' },
    ]);
  });

  it('Should answer 404 for an unknown principal and 400 for a malformed id', async () => {
    expect((await detail('00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await detail('not-a-uuid')).status).toBe(400);
  });
});
