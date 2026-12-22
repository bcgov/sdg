import { identities, principals } from '@repo/database';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type SignedIn, type TestApp } from '../testing/app.js';
import { deletePrincipals } from '../testing/database.js';

const PEOPLE = '/api/v1/console/people';

interface Seed {
  name: string;
  email?: string | null;
  portalAt?: Date;
  consoleAt?: Date;
}

interface Item {
  principalId: string;
  displayName: string;
  email: string | null;
  lastSignInAt: string;
  consoleAdmin?: boolean;
}

const at = (day: number) => new Date(Date.UTC(2026, 10, day));

describe('GET /api/v1/console/people (the Users page)', () => {
  let t: TestApp;
  let me: SignedIn;
  let seq = 0;

  const list = (query = '') => t.http().get(`${PEOPLE}${query}`).set('Authorization', `Bearer ${me.token}`);
  const itemsOf = async (query: string): Promise<Item[]> => {
    const { body }: { body: { items: Item[] } } = await list(query);
    return body.items;
  };
  const names = async (query: string) => (await itemsOf(query)).map((item) => item.displayName);
  const reads = () => t.authz.calls.filter((call) => call.operation === 'read').length;

  /** A principal with one identity carrying the given sign-in markers (KTD5). */
  const seed = async ({ name, email = null, portalAt, consoleAt }: Seed): Promise<string> => {
    seq += 1;
    const subject = `people-list-${seq}`;
    const [principal] = await t.database.db
      .insert(principals)
      .values({ displayName: name, email })
      .returning({ id: principals.id });
    if (!principal) throw new Error('Seeding the principal returned no row');
    await t.database.db.insert(identities).values({
      principalId: principal.id,
      issuer: 'https://idp.test',
      subject,
      portalSignedInAt: portalAt ?? null,
      consoleSignedInAt: consoleAt ?? null,
    });
    return principal.id;
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    t.idp.reset();
    await deletePrincipals(t.database.db);
    t.idp.profiles['idir-me'] = { name: 'Zed Admin', email: 'zed@example.com' };
    me = await t.signInConsoleAdmin({ sub: 'idir-me' });
  });

  it('Should list console users by default, by name, each with whether they hold console admin', async () => {
    const grace = await seed({ name: 'Grace Hopper', email: 'grace@example.com', consoleAt: at(3) });
    const ada = await seed({ name: 'Ada Lovelace', consoleAt: at(2) });
    await seed({ name: 'Rita Resident', portalAt: at(1) });
    await seed({ name: 'Never Signed In' });
    await t.grantRole('console-admin', grace);

    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [
        {
          principalId: ada,
          displayName: 'Ada Lovelace',
          email: null,
          lastSignInAt: at(2).toISOString(),
          consoleAdmin: false,
        },
        {
          principalId: grace,
          displayName: 'Grace Hopper',
          email: 'grace@example.com',
          lastSignInAt: at(3).toISOString(),
          consoleAdmin: true,
        },
        {
          principalId: me.principalId,
          displayName: 'Zed Admin',
          email: 'zed@example.com',
          lastSignInAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
          consoleAdmin: true,
        },
      ],
      total: 3,
      limit: 20,
      offset: 0,
    });
  });

  it('Should list portal users with their latest portal sign-in and no consoleAdmin, without asking OpenFGA', async () => {
    const rita = await seed({ name: 'Rita Resident', email: 'rita@example.com', portalAt: at(4) });
    await seed({ name: 'Grace Hopper', consoleAt: at(3) });
    const readsBefore = reads();

    const res = await list('?kind=portal');
    expect(reads()).toBe(readsBefore);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [
        {
          principalId: rita,
          displayName: 'Rita Resident',
          email: 'rita@example.com',
          lastSignInAt: at(4).toISOString(),
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
  });

  it('Should list a person who signed in to both apps in both views, each with that app’s latest sign-in', async () => {
    const kim = await seed({ name: 'Kim Both', portalAt: at(5), consoleAt: at(6) });
    await t.database.db.insert(identities).values({
      principalId: kim,
      issuer: 'https://other-idp.test',
      subject: 'kim-second',
      portalSignedInAt: at(7),
      consoleSignedInAt: null,
    });

    const consoleItems: Item[] = (await list('?q=kim')).body.items;
    const portalItems: Item[] = (await list('?kind=portal&q=kim')).body.items;
    expect(consoleItems).toEqual([expect.objectContaining({ principalId: kim, lastSignInAt: at(6).toISOString() })]);
    expect(portalItems).toEqual([expect.objectContaining({ principalId: kim, lastSignInAt: at(7).toISOString() })]);
  });

  it('Should search name or email case-insensitively and literally', async () => {
    await seed({ name: 'J Smith', email: 'j_smith@example.com', consoleAt: at(1) });
    await seed({ name: 'Jay Smith', email: 'jxsmith@example.com', consoleAt: at(1) });
    await seed({ name: 'Grace Hopper', email: 'GRACE@example.com', consoleAt: at(1) });

    expect(await names('?q=j_smith')).toEqual(['J Smith']);
    expect(await names('?q=grace%40')).toEqual(['Grace Hopper']);
    expect(await names('?q=SMITH')).toEqual(['J Smith', 'Jay Smith']);
    expect(await names('?q=%20%20')).toHaveLength(4);
  });

  it('Should sort by latest sign-in newest first, by email with none last, and break ties by principal id', async () => {
    await seed({ name: 'Early', email: 'b@example.com', portalAt: at(1) });
    await seed({ name: 'Late', email: 'a@example.com', portalAt: at(9) });
    await seed({ name: 'No Email', portalAt: at(5) });
    const twins = [await seed({ name: 'Twin', portalAt: at(2) }), await seed({ name: 'Twin', portalAt: at(2) })];

    expect(await names('?kind=portal&sort=lastSignIn')).toEqual(['Late', 'No Email', 'Twin', 'Twin', 'Early']);
    expect(await names('?kind=portal&sort=lastSignIn&order=asc')).toEqual([
      'Early',
      'Twin',
      'Twin',
      'No Email',
      'Late',
    ]);
    expect((await names('?kind=portal&sort=email')).slice(0, 2)).toEqual(['Late', 'Early']);
    const ids = (await itemsOf('?kind=portal&q=twin')).map((item) => item.principalId);
    expect(ids).toEqual(twins.toSorted());
  });

  it('Should page, and answer the last page for a past-the-end offset', async () => {
    await Promise.all(Array.from({ length: 5 }, (_, n) => seed({ name: `Pat ${n + 1}`, portalAt: at(1) })));

    const second = await list('?kind=portal&limit=2&offset=2');
    expect(second.body).toMatchObject({ total: 5, limit: 2, offset: 2 });
    expect(second.body.items.map((item: Item) => item.displayName)).toEqual(['Pat 3', 'Pat 4']);

    const past = await list('?kind=portal&limit=2&offset=40');
    expect(past.body).toMatchObject({ total: 5, limit: 2, offset: 4 });
    expect(past.body.items.map((item: Item) => item.displayName)).toEqual(['Pat 5']);

    expect((await list('?kind=portal&q=nobody&offset=40')).body).toEqual({ items: [], total: 0, limit: 20, offset: 0 });
  });

  it('Should answer 503 to the console list when OpenFGA cannot list the console admins', async () => {
    t.authz.failReads(1);
    const res = await list();
    expect(res.status).toBe(503);
    expect(res.body.message).toBe('Authorization is temporarily unavailable');
  });

  it.each([['?kind=everyone'], ['?sort=grantedAt'], ['?limit=101'], ['?order=sideways']])(
    'Should answer 400 to %s',
    async (query) => {
      expect((await list(query)).status).toBe(400);
    },
  );
});
