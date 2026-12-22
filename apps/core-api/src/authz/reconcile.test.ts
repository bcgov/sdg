import { roleAssignmentEvents, type NewRoleAssignmentEvent } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { OpenfgaClient } from './openfga.client.js';
import { reconcile, runReconcile } from './reconcile.js';
import { objectIdOf, roleTuple, type RoleName, ROLES } from './roles.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';
const CAL = '0b0e6a6e-0000-4000-8000-00000000000c';
const RESIDENT = '0b0e6a6e-0000-4000-8000-0000000000c0';

/** One page of `admin` tuples on `console:sdg` as OpenFGA answers a read. */
const page = (users: string[], token: string) =>
  Response.json({
    tuples: users.map((user) => ({ key: { user: `user:${user}`, relation: 'admin', object: 'console:sdg' } })),
    continuation_token: token,
  });

type Row = Pick<NewRoleAssignmentEvent, 'action' | 'status'> & { role: RoleName; subject: string };

describe('authz reconcile', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let out: string[];
  let err: string[];

  const history = async (...rows: Row[]) => {
    for (const { role, subject, action, status } of rows) {
      const { relation, objectType } = ROLES[role];
      const objectId = objectIdOf(role);
      // oxlint-disable-next-line no-await-in-loop -- inserted in order, so ids follow the list.
      await database.db.insert(roleAssignmentEvents).values({
        subjectPrincipalId: subject,
        relation,
        objectType,
        objectId,
        action,
        status,
        actorKind: 'system',
      });
    }
  };
  const ids = async () => (await database.db.select().from(roleAssignmentEvents)).map(({ id }) => id);
  const run = (client = fga) =>
    runReconcile({
      db: database.db,
      client,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  beforeEach(() => {
    fga = new FakeAuthzClient();
    out = [];
    err = [];
  });

  afterEach(async () => {
    await database.db.delete(roleAssignmentEvents);
  });

  it('Should exit 0 with no differences when the tuples match the latest applied grants', async () => {
    await history(
      { role: 'console-admin', subject: ADA, action: 'grant', status: 'applied' },
      { role: 'portal-user', subject: RESIDENT, action: 'grant', status: 'failed' },
      { role: 'portal-user', subject: RESIDENT, action: 'grant', status: 'applied' },
    );
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('portal-user', RESIDENT));

    expect(await run()).toBe(0);
    expect(out).toEqual([
      'console-admin (admin on console:sdg): 1 tuple(s) in OpenFGA, 1 applied grant(s) compared; no differences',
      'portal-user (user on portal:sdg): 1 tuple(s) in OpenFGA, 1 applied grant(s) compared; no differences',
    ]);
    expect(err).toEqual([]);
    expect(fga.calls.every(({ operation }) => operation === 'read')).toBe(true);
  });

  it('Should list a tuple with no row, a granted row with no tuple and a pending row once each, and exit 1', async () => {
    await history(
      { role: 'console-admin', subject: BOB, action: 'grant', status: 'applied' },
      { role: 'portal-user', subject: CAL, action: 'grant', status: 'pending' },
    );
    const [bobGrant, calPending] = await ids();
    fga.add(roleTuple('console-admin', ADA));
    // The pending grant landed: its person is reported as pending, not as a tuple without a grant.
    fga.add(roleTuple('portal-user', CAL));

    expect(await run()).toBe(1);
    expect(out.slice(0, 4)).toEqual([
      'kind\trole\tprincipal\tevent\tdetail',
      `tuple-without-grant\tconsole-admin\t${ADA}\t\tOpenFGA holds the tuple; the latest applied history row is not a grant`,
      `grant-without-tuple\tconsole-admin\t${BOB}\t${bobGrant}\tthe latest applied history row is a grant; OpenFGA has no tuple`,
      expect.stringMatching(new RegExp(`^pending\\tportal-user\\t${CAL}\\t${calPending}\\tgrant recorded .+ not yet`)),
    ]);
    expect(out.slice(4)).toEqual([
      'console-admin (admin on console:sdg): 1 tuple(s) in OpenFGA, 1 applied grant(s) compared; 2 differences',
      'portal-user (user on portal:sdg): 1 tuple(s) in OpenFGA, 0 applied grant(s) compared; 1 difference',
    ]);
  });

  it('Should count a grant followed by a revoke, with no tuple, as clean', async () => {
    await history(
      { role: 'portal-user', subject: RESIDENT, action: 'grant', status: 'applied' },
      { role: 'portal-user', subject: RESIDENT, action: 'revoke', status: 'applied' },
      { role: 'portal-user', subject: RESIDENT, action: 'grant', status: 'failed' },
    );

    expect(await run()).toBe(0);
    expect(out.some((line) => line.startsWith('kind'))).toBe(false);
  });

  it('Should read every page of tuples', async () => {
    const pages = [page([ADA], 'next'), page([BOB], '')];
    const client = new OpenfgaClient({
      apiUrl: 'http://openfga.test',
      presharedKey: 'test-key',
      store: { storeId: 'store', modelId: 'model' },
      fetch: (_url, init) =>
        Promise.resolve(
          typeof init.body === 'string' && init.body.includes('console:sdg')
            ? (pages.shift() ?? page([], ''))
            : page([], ''),
        ),
    });
    await history(
      { role: 'console-admin', subject: ADA, action: 'grant', status: 'applied' },
      { role: 'console-admin', subject: BOB, action: 'grant', status: 'applied' },
    );

    const [admins] = await reconcile(database.db, client);

    expect(admins).toEqual({ role: 'console-admin', status: 'ok', settled: 0, tuples: 2, grants: 2, differences: [] });
  });

  it('Should exit 1 and say so when OpenFGA is unavailable', async () => {
    fga.available = false;

    expect(await run()).toBe(1);
    expect(err).toEqual([
      'console-admin (admin on console:sdg): OpenFGA unavailable, not compared',
      'portal-user (user on portal:sdg): OpenFGA unavailable, not compared',
    ]);
  });
});
