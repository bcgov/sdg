import { roleAssignmentEvents } from '@repo/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { deletePrincipals } from '../testing/database.js';

const HISTORY = '/api/v1/console/role-history';

interface Page {
  items: { id: number; subject: { principalId: string }; actor: { kind: string } }[];
  older: number | null;
  newer: number | null;
}

const ids = (from: Page) => from.items.map((event) => event.id);

describe('GET /api/v1/console/role-history, a cursor list (R17, R18, KTD13)', () => {
  let t: TestApp;
  let me: SignedIn;

  const get = (query: string) => t.http().get(`${HISTORY}${query}`).set('Authorization', `Bearer ${me.token}`);
  const page = async (query: string): Promise<Page> => {
    const res = await get(query);
    if (res.status !== 200) throw new Error(`History answered HTTP ${res.status}`);
    return res.body;
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await Promise.all([deletePrincipals(t.database.db), t.database.db.delete(roleAssignmentEvents)]);
    // The test kit's grant: a bootstrap actor.
    me = await t.signInConsoleAdmin({ sub: 'idir-me' });
  });

  it('Should list system, bootstrap and principal grants newest first, and page both ways', async () => {
    const resident = await t.signInResident({ sub: 'resident-1' });
    const other = await t.signInConsoleAdmin({ sub: 'idir-other' });
    const revoked = await t
      .http()
      .delete(`/api/v1/console/admins/${other.principalId}`)
      .set('Authorization', `Bearer ${me.token}`)
      .send({ reason: 'Left the team' });
    expect(revoked.status).toBe(200);

    const all = await page('');
    // A console sign-in grants console staff as the system before the test kit grants console admin (R9).
    expect(all.items.map((event) => [event.subject.principalId, event.actor.kind])).toEqual([
      [other.principalId, 'principal'],
      [other.principalId, 'bootstrap'],
      [other.principalId, 'system'],
      [resident.principalId, 'system'],
      [me.principalId, 'bootstrap'],
      [me.principalId, 'system'],
    ]);
    expect([all.older, all.newer]).toEqual([null, null]);

    const first = await page('?limit=2');
    expect([ids(first), first.older, first.newer]).toEqual([ids(all).slice(0, 2), ids(all)[1], null]);
    const second = await page(`?limit=2&before=${first.older}`);
    expect([ids(second), second.older, second.newer]).toEqual([ids(all).slice(2, 4), ids(all)[3], ids(all)[2]]);
    const back = await page(`?limit=2&after=${second.newer}`);
    expect(ids(back)).toEqual(ids(first));
  });

  it('Should filter to one person', async () => {
    const resident = await t.signInResident({ sub: 'resident-1' });
    const theirs = await page(`?principalId=${resident.principalId}`);
    expect(theirs.items.map((event) => [event.subject.principalId, event.actor.kind])).toEqual([
      [resident.principalId, 'system'],
    ]);
  });

  it('Should refuse a malformed principal id, both cursors, or a limit over 100', async () => {
    for (const query of ['?principalId=nope', '?before=2&after=1', '?limit=101']) {
      // oxlint-disable-next-line no-await-in-loop -- one query at a time, compared one by one.
      expect([query, (await get(query)).status]).toEqual([query, 400]);
    }
  });
});
