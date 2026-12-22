import { Logger } from '@nestjs/common';
import { roleAssignmentEvents } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PrincipalsService } from '../principals/principals.service.js';
import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { deletePrincipals } from '../testing/database.js';
import { holdersFilter, roleTuple } from './roles.js';

const ADMINS = '/api/v1/console/admins';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('Console admins /api/v1/console/admins (R7, R8, KTD10, KTD13)', () => {
  let t: TestApp;
  let me: SignedIn;

  const list = (query = '', token = me.token) =>
    t.http().get(`${ADMINS}${query}`).set('Authorization', `Bearer ${token}`);
  const grant = (principalId: string, body: object = { reason: 'Joined the team' }, token = me.token) =>
    t.http().put(`${ADMINS}/${principalId}`).set('Authorization', `Bearer ${token}`).send(body);
  const revoke = (principalId: string, body: object = { reason: 'Left the team' }, token = me.token) =>
    t.http().delete(`${ADMINS}/${principalId}`).set('Authorization', `Bearer ${token}`).send(body);
  const eventCount = () => t.database.db.$count(roleAssignmentEvents);
  const isAdmin = (principalId: string) => t.authz.has(roleTuple('console-admin', principalId));

  /** Who userinfo says `sub` is. */
  const profile = (sub: string, name: string, email: string | null = null) => {
    t.idp.profiles[sub] = { name, email };
    return { sub };
  };
  const admin = (sub: string, name: string, email: string | null = null) =>
    t.signInConsoleAdmin(profile(sub, name, email));
  /** A console user who signed in once and was refused (R6): a console principal without admin. */
  const consoleUser = async (sub: string, name: string, email: string): Promise<string> => {
    const token = await t.idp.consoleToken([], profile(sub, name, email));
    const res = await t.http().post('/internal/principals/login').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    const principal = await t.app.get(PrincipalsService).findByIdentity(t.idp.issuer, sub);
    if (!principal) throw new Error(`No principal for ${sub}`);
    return principal.id;
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    t.authz.available = true;
    const held = await t.authz.read(holdersFilter('console-admin'));
    if (held.status === 'ok') await t.authz.write({ deletes: held.tuples });
    await Promise.all([deletePrincipals(t.database.db), t.database.db.delete(roleAssignmentEvents)]);
    me = await admin('idir-me', 'Margaret Hamilton', 'margaret@example.com');
  });

  afterEach(() => vi.restoreAllMocks());

  it('Should list the current admins with names, emails and grant times, by name with the id breaking ties', async () => {
    const grace = await admin('idir-grace', 'Grace Hopper', 'grace@example.com');
    const other = await admin('idir-grace-2', 'Grace Hopper', null);
    await consoleUser('idir-plain', 'Ada Lovelace', 'ada@example.com');

    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 3, limit: 20, offset: 0 });
    const graces = [grace.principalId, other.principalId].toSorted();
    expect(res.body.items.map((item: { principalId: string }) => item.principalId)).toEqual([
      ...graces,
      me.principalId,
    ]);
    expect(res.body.items[2]).toEqual({
      principalId: me.principalId,
      displayName: 'Margaret Hamilton',
      email: 'margaret@example.com',
      grantedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    });
  });

  it('Should page, search, sort by grant time and clamp a past-the-end offset', async () => {
    const grace = await admin('idir-grace', 'Grace Hopper', 'grace@example.com');

    expect((await list('?limit=1&offset=1')).body).toMatchObject({
      total: 2,
      offset: 1,
      items: [{ displayName: 'Margaret Hamilton' }],
    });
    expect((await list('?limit=1&offset=9')).body).toMatchObject({ total: 2, offset: 1 });
    expect((await list('?q=GRACE')).body.items.map((i: { principalId: string }) => i.principalId)).toEqual([
      grace.principalId,
    ]);
    const newest = await list('?sort=grantedAt');
    expect(newest.body.items.map((i: { principalId: string }) => i.principalId)).toEqual([
      grace.principalId,
      me.principalId,
    ]);
    expect((await list('?sort=nope')).status).toBe(400);
  });

  it('Should answer 503 when OpenFGA cannot list the holders', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    t.authz.failReads(1);
    expect((await list()).status).toBe(503);
  });

  it('Should grant with a reason, answer the event, then answer changed: false on a repeat (R15)', async () => {
    const ada = await consoleUser('idir-ada', 'Ada Lovelace', 'ada@example.com');

    const res = await grant(ada, { reason: '  Joined the team  ' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      changed: true,
      event: {
        id: expect.any(Number),
        role: 'console-admin',
        relation: 'admin',
        object: 'console:sdg',
        action: 'grant',
        status: 'applied',
        subject: { principalId: ada, name: 'Ada Lovelace' },
        workspace: null,
        actor: { kind: 'principal', principalId: me.principalId, name: 'Margaret Hamilton' },
        reason: 'Joined the team',
        createdAt: expect.any(String),
      },
    });
    expect(isAdmin(ada)).toBe(true);

    const events = await eventCount();
    expect((await grant(ada)).body).toEqual({ changed: false });
    expect(await eventCount()).toBe(events);
  });

  it('Should refuse a grant to someone who never signed in to the console with 409 not-console-principal', async () => {
    const resident = await t.signInResident({ sub: 'resident-1' });
    const res = await grant(resident.principalId);
    expect([res.status, res.body]).toEqual([
      409,
      expect.objectContaining({ statusCode: 409, error: 'Conflict', reason: 'not-console-principal' }),
    ]);
    expect(isAdmin(resident.principalId)).toBe(false);
  });

  it('Should answer 404 for an unknown principal and 400 for a missing, blank or over-long reason', async () => {
    const ada = await consoleUser('idir-ada', 'Ada Lovelace', 'ada@example.com');
    expect((await grant(UNKNOWN)).status).toBe(404);
    expect((await revoke(UNKNOWN)).status).toBe(404);
    for (const body of [{}, { reason: '' }, { reason: '   ' }, { reason: 'x'.repeat(501) }]) {
      // oxlint-disable-next-line no-await-in-loop -- one body at a time, compared one by one.
      const statuses = [(await grant(ada, body)).status, (await revoke(ada, body)).status];
      expect([body, statuses]).toEqual([body, [400, 400]]);
    }
    expect((await grant('not-a-uuid')).status).toBe(400);
    expect(isAdmin(ada)).toBe(false);
  });

  it('Should refuse revoking your own admin with 403 self-revoke, writing nothing (AE4)', async () => {
    await admin('idir-grace', 'Grace Hopper');
    const events = await eventCount();
    const res = await revoke(me.principalId);
    expect([res.status, res.body]).toEqual([
      403,
      { statusCode: 403, error: 'Forbidden', message: expect.any(String), reason: 'self-revoke' },
    ]);
    expect(await eventCount()).toBe(events);
    expect(isAdmin(me.principalId)).toBe(true);
  });

  it('Should answer a last-admin refusal with 403 last-admin (R8)', async () => {
    const grace = await admin('idir-grace', 'Grace Hopper');
    // The caller is always an admin, so the service only refuses the last admin in a race (AE8, its own tests).
    vi.spyOn(t.roles, 'revoke').mockResolvedValueOnce({ outcome: 'refused', reason: 'last-admin' });
    const res = await revoke(grace.principalId);
    expect([res.status, res.body]).toEqual([403, expect.objectContaining({ reason: 'last-admin' })]);
  });

  it('Should revoke another admin, whose very next console request is refused as staff while self_service is off (AE6)', async () => {
    const grace = await admin('idir-grace', 'Grace Hopper');
    const res = await revoke(grace.principalId);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ changed: true, event: { action: 'revoke', reason: 'Left the team' } });
    expect((await revoke(grace.principalId)).body).toEqual({ changed: false });

    const me2 = await t.http().get('/api/v1/shared/me').set('Authorization', `Bearer ${grace.token}`);
    // Signing in granted them console staff (R9), which the revoke leaves: the gate refuses them as staff (KTD12).
    expect([me2.status, me2.body.reason]).toEqual([403, 'console-closed']);
    const listed = await list('', grace.token);
    expect([listed.status, listed.body.reason]).toEqual([403, 'platform-admin-required']);
  });

  it('Should answer 409 change-in-progress while another console-admin change is pending', async () => {
    const ada = await consoleUser('idir-ada', 'Ada Lovelace', 'ada@example.com');
    await t.database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: ada,
      relation: 'admin',
      objectType: 'console',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
    });
    const res = await grant(ada);
    expect([res.status, res.body.reason]).toEqual([409, 'change-in-progress']);
  });

  it('Should answer 500 role-change-failed when OpenFGA refuses the write, and 503 when it cannot answer', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const ada = await consoleUser('idir-ada', 'Ada Lovelace', 'ada@example.com');
    t.authz.queueWrites('refused');
    const failed = await grant(ada);
    expect([failed.status, failed.body]).toEqual([
      500,
      expect.objectContaining({ statusCode: 500, reason: 'role-change-failed' }),
    ]);

    t.authz.failReads(1);
    expect((await grant(ada)).status).toBe(503);
    expect(isAdmin(ada)).toBe(false);
  });

  it('Should describe the list query and the change answer in the OpenAPI document', async () => {
    const { body } = await t.http().get('/api/docs-json');
    const parameters = body.paths[ADMINS].get.parameters.map((parameter: { name: string }) => parameter.name);
    expect(parameters).toEqual(expect.arrayContaining(['limit', 'offset', 'q', 'sort', 'order']));
    const put = body.paths[`${ADMINS}/{principalId}`].put;
    expect(JSON.stringify(put.requestBody)).toContain('reason');
    expect(JSON.stringify(put.responses['200'])).toContain('changed');
    expect(JSON.stringify(body.paths['/api/v1/console/role-history'].get.responses['200'])).toContain('older');
  });
});
