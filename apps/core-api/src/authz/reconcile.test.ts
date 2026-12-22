import { workspaceMembers, workspaces } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import { OpenfgaClient } from './openfga.client.js';
import { runReconcile } from './reconcile.js';
import { roleTuple } from './roles.js';
import { platformTuple } from './sync-workspace.js';
import { FakeAuthzClient } from './testing/fake-authz.client.js';
import {
  clearSyncTables,
  pid,
  recordCutover,
  seedHistory,
  seedPrincipals,
  seedRole,
  STALE,
} from './testing/sync-fixtures.js';

const ADA = pid(0xa);
const BOB = pid(0xb);
const CAL = pid(0xc);
const RESIDENT = pid(0xc0);
const WS = '7f000000-0000-4000-8000-000000000001';

/** One page of `admin` tuples on `console:sdg` as OpenFGA answers a read. */
const page = (users: string[], token: string) =>
  Response.json({
    tuples: users.map((user) => ({ key: { user: `user:${user}`, relation: 'admin', object: 'console:sdg' } })),
    continuation_token: token,
  });

describe('authz reconcile (read-only)', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let out: string[];
  let err: string[];

  const run = (client: FakeAuthzClient | OpenfgaClient = fga) =>
    runReconcile({ db: database.db, client, out: (line) => out.push(line), err: (line) => err.push(line) });

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    fga = new FakeAuthzClient();
    out = [];
    err = [];
    await seedPrincipals(database.db, [ADA, BOB, CAL, RESIDENT]);
  });

  afterEach(() => clearSyncTables(database.db));

  it('Should exit 0 with no differences, reading only, when OpenFGA matches the tables and history', async () => {
    // Before cutover: console admin and portal user are compared with the history, as before the tables.
    await seedHistory(database.db, { role: 'console-admin', principalId: ADA }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'portal-user', principalId: RESIDENT }, 'grant', 'applied');
    await seedRole(database.db, { principalId: BOB, role: 'console-staff' });
    await database.db
      .insert(workspaces)
      .values({ id: WS, name: 'Team', createdByPrincipalId: ADA, sync: 'synced', updatedAt: STALE() });
    await database.db
      .insert(workspaceMembers)
      .values({ workspaceId: WS, principalId: BOB, role: 'editor', sync: 'synced' });
    for (const tuple of [
      roleTuple('console-admin', ADA),
      roleTuple('portal-user', RESIDENT),
      roleTuple('console-staff', BOB),
      roleTuple('workspace-editor', BOB, WS),
      platformTuple(WS),
    ]) {
      fga.add(tuple);
    }

    expect(await run()).toBe(0);
    expect(out).toEqual([
      'console-admin (admin on console:sdg): 1 tuple(s) in OpenFGA, 0 row(s) (before cutover: OpenFGA decides); no differences',
      'console-staff (staff on console:sdg): 1 tuple(s) in OpenFGA, 1 row(s) (the tables decide); no differences',
      'portal-user (user on portal:sdg): 1 tuple(s) in OpenFGA, 0 row(s) (before cutover: OpenFGA decides); no differences',
      'workspaces (1 workspace(s)): 2 tuple(s) in OpenFGA, 1 row(s) (the tables decide); no differences',
    ]);
    expect(err).toEqual([]);
    expect(fga.calls.every(({ operation }) => operation === 'read')).toBe(true);
  });

  it('Should list each difference against the tables after cutover, exit 1, and never write OpenFGA', async () => {
    await recordCutover(database.db);
    await seedRole(database.db, { principalId: BOB, role: 'console-admin' });
    await seedRole(database.db, { principalId: CAL, role: 'portal-user', sync: 'pending' });
    await database.db.insert(workspaces).values({
      id: WS,
      name: 'Team',
      createdByPrincipalId: ADA,
      status: 'archived',
      sync: 'synced',
      updatedAt: STALE(),
    });
    fga.add(roleTuple('console-admin', ADA));
    fga.add(platformTuple(WS));

    expect(await run()).toBe(1);
    expect(out.slice(0, 5)).toEqual([
      'kind\trole\tobject\tprincipal\tdetail',
      `tuple-without-row\tconsole-admin\tconsole:sdg\t${ADA}\tOpenFGA holds the tuple; no active row`,
      `row-without-tuple\tconsole-admin\tconsole:sdg\t${BOB}\tactive row; OpenFGA has no tuple`,
      `pending\tportal-user\tportal:sdg\t${CAL}\tactive row waiting for OpenFGA`,
      `workspace-tuple\t\tworkspace:${WS}\t\tarchived workspace; OpenFGA lacks its archived tuple`,
    ]);
    expect(fga.calls.every(({ operation }) => operation === 'read')).toBe(true);
  });

  it('Should, before cutover, report a tuple with no grant and a grant with no tuple from the history', async () => {
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'portal-user', principalId: RESIDENT }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'portal-user', principalId: RESIDENT }, 'revoke', 'applied');
    fga.add(roleTuple('console-admin', ADA));

    expect(await run()).toBe(1);
    expect(out.slice(0, 3)).toEqual([
      'kind\trole\tobject\tprincipal\tdetail',
      `tuple-without-grant\tconsole-admin\tconsole:sdg\t${ADA}\tOpenFGA holds the tuple; the latest applied history row is not a grant (not removed before cutover)`,
      `grant-without-tuple\tconsole-admin\tconsole:sdg\t${BOB}\tthe latest applied history row is a grant; OpenFGA has no tuple (not added before cutover)`,
    ]);
  });

  it('Should read every page of tuples', async () => {
    const pages = [page([ADA], 'next'), page([BOB], '')];
    const client = new OpenfgaClient({
      apiUrl: 'http://openfga.test',
      presharedKey: 'test-key',
      store: { storeId: 'store', modelId: 'model' },
      fetch: (_url, init) =>
        Promise.resolve(
          typeof init.body === 'string' && init.body.includes('console:sdg') && init.body.includes('"admin"')
            ? (pages.shift() ?? page([], ''))
            : page([], ''),
        ),
    });
    await seedHistory(database.db, { role: 'console-admin', principalId: ADA }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'grant', 'applied');

    expect(await run(client)).toBe(0);
    expect(out[0]).toBe(
      'console-admin (admin on console:sdg): 2 tuple(s) in OpenFGA, 0 row(s) (before cutover: OpenFGA decides); no differences',
    );
  });

  it('Should exit 1 and say so when OpenFGA is unavailable', async () => {
    fga.available = false;

    expect(await run()).toBe(1);
    expect(err).toEqual(['authz-reconcile: OpenFGA unavailable, nothing compared']);
  });
});
