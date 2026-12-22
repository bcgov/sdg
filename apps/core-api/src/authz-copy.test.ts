import { authzCutover, principalRoles } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { runReconcile } from './authz/reconcile.js';
import { accessTuple, roleTuple } from './authz/roles.js';
import { FakeAuthzClient } from './authz/testing/fake-authz.client.js';
import { clearSyncTables, pid, seedPrincipals } from './authz/testing/sync-fixtures.js';
import { answerCopyArgs, parseCopyArgs, runAuthzCopy, USAGE } from './commands/authz-copy.command.js';
import { createTestDatabase, type TestDatabase } from './testing/database.js';

const ADMINS = [pid(0xa), pid(0xb)];
const RESIDENTS = Array.from({ length: 40 }, (_, index) => pid(0x100 + index));
const LATE = pid(0xfff);
/** `user:` ids with no principal behind them. */
const ORPHANS = Array.from({ length: 11 }, (_, index) => pid(0xd00 + index));
const [ADMIN_ORPHAN, RESIDENT_ORPHAN] = [pid(0xd00), pid(0xd01)];

describe('authz-copy (the cutover, KTD9)', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let out: string[];
  let err: string[];

  const run = (client = fga) =>
    runAuthzCopy({ db: database.db, client, out: (line) => out.push(line), err: (line) => err.push(line) });
  const checks = () =>
    Promise.all(
      [...ADMINS, ...RESIDENTS].flatMap((id) => [
        fga.check(accessTuple('console-admin', id)),
        fga.check(accessTuple('portal-user', id)),
      ]),
    );

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    fga = new FakeAuthzClient();
    out = [];
    err = [];
    await seedPrincipals(database.db, [...ADMINS, ...RESIDENTS, LATE]);
    for (const id of ADMINS) fga.add(roleTuple('console-admin', id));
    for (const id of RESIDENTS) fga.add(roleTuple('portal-user', id));
  });

  afterEach(() => clearSyncTables(database.db));

  it('Should fill both tables from OpenFGA, record the cutover and change no check (AE7)', async () => {
    const before = await checks();

    expect(await run()).toBe(0);

    const rows = await database.db.select().from(principalRoles);
    expect(
      rows
        .filter(({ role }) => role === 'console-admin')
        .map(({ principalId }) => principalId)
        .toSorted(),
    ).toEqual(ADMINS);
    expect(rows.filter(({ role }) => role === 'portal-user')).toHaveLength(40);
    expect(rows.every(({ state, sync }) => state === 'active' && sync === 'synced')).toBe(true);
    expect(
      await database.db.select({ role: authzCutover.role, holderCount: authzCutover.holderCount }).from(authzCutover),
    ).toEqual([
      { role: 'console-admin', holderCount: 2 },
      { role: 'portal-user', holderCount: 40 },
    ]);
    expect(out).toEqual([
      'console-admin: copied 2 row(s); 2 holder(s) match; cutover recorded',
      'portal-user: copied 40 row(s); 40 holder(s) match; cutover recorded',
    ]);
    expect(await checks()).toEqual(before);
    expect(fga.calls.some(({ operation }) => operation === 'write')).toBe(false);
  });

  it('Should change nothing when re-run', async () => {
    expect(await run()).toBe(0);
    const rows = await database.db.select().from(principalRoles);
    out = [];

    expect(await run()).toBe(0);
    expect(await database.db.select().from(principalRoles)).toEqual(rows);
    expect(out).toEqual([
      'console-admin: cutover already recorded; nothing copied',
      'portal-user: cutover already recorded; nothing copied',
    ]);
  });

  it('Should leave the cutover unrecorded and exit 1 when a holder is added between the copy and the compare', async () => {
    let reads = 0;
    const racing = new (class extends FakeAuthzClient {
      override read(...args: Parameters<FakeAuthzClient['read']>) {
        // The first portal user read is the copy's; a sign-in grants one more before the compare reads again.
        if (args[0].relation === 'user' && ++reads === 2) this.add(roleTuple('portal-user', LATE));
        return super.read(...args);
      }
    })();
    for (const id of ADMINS) racing.add(roleTuple('console-admin', id));
    for (const id of RESIDENTS) racing.add(roleTuple('portal-user', id));

    expect(await run(racing)).toBe(1);

    expect(await database.db.select({ role: authzCutover.role }).from(authzCutover)).toEqual([
      { role: 'console-admin' },
    ]);
    expect(out).toContain(`only-in-openfga\tportal-user\t${LATE}`);
    expect(err).toEqual(['authz-copy: not every role matched; run it again once the differences are resolved']);

    out = [];
    expect(await run(racing)).toBe(0);
    expect(out).toContain('portal-user: copied 1 row(s); 41 holder(s) match; cutover recorded');
  });

  it('Should report a holder with no principal, record the cutover anyway and leave its tuple to the sync job', async () => {
    fga.add(roleTuple('console-admin', ADMIN_ORPHAN));
    fga.add(roleTuple('portal-user', RESIDENT_ORPHAN));

    expect(await run()).toBe(0);

    expect(
      await database.db.select({ role: authzCutover.role, holderCount: authzCutover.holderCount }).from(authzCutover),
    ).toEqual([
      { role: 'console-admin', holderCount: 2 },
      { role: 'portal-user', holderCount: 40 },
    ]);
    expect(out).toEqual([
      `not-a-principal\tconsole-admin\tuser:${ADMIN_ORPHAN}`,
      'console-admin: copied 2 row(s); 2 holder(s) match; 1 not a principal, left to the sync job; cutover recorded',
      `not-a-principal\tportal-user\tuser:${RESIDENT_ORPHAN}`,
      'portal-user: copied 40 row(s); 40 holder(s) match; 1 not a principal, left to the sync job; cutover recorded',
    ]);
    expect(err).toEqual([]);

    const repair = () =>
      runReconcile(
        { db: database.db, client: fga, out: (line) => out.push(line), err: (line) => err.push(line) },
        { force: false, maxRemovals: 10 },
      );
    expect(await repair()).toBe(0);
    expect(fga.has(roleTuple('console-admin', ADMIN_ORPHAN))).toBe(false);
    expect(fga.has(roleTuple('portal-user', RESIDENT_ORPHAN))).toBe(false);
    expect(ADMINS.every((id) => fga.has(roleTuple('console-admin', id)))).toBe(true);
    expect(RESIDENTS.every((id) => fga.has(roleTuple('portal-user', id)))).toBe(true);
  });

  it('Should leave more orphan tuples than the removal threshold for a person to check after the cutover', async () => {
    for (const id of ORPHANS) fga.add(roleTuple('portal-user', id));

    expect(await run()).toBe(0);
    expect(out.filter((line) => line.startsWith('not-a-principal\t'))).toHaveLength(11);

    const repair = runReconcile(
      { db: database.db, client: fga, out: (line) => out.push(line), err: (line) => err.push(line) },
      { force: false, maxRemovals: 10 },
    );
    expect(await repair).toBe(1);
    expect(ORPHANS.every((id) => fga.has(roleTuple('portal-user', id)))).toBe(true);
  });

  it('Should keep the cutover unrecorded for a holder that is no user:<uuid>, which core-api never writes', async () => {
    const stray = { ...roleTuple('portal-user', LATE), user: 'user:alice' };
    fga.add(stray);

    expect(await run()).toBe(1);

    expect(await database.db.select({ role: authzCutover.role }).from(authzCutover)).toEqual([
      { role: 'console-admin' },
    ]);
    expect(out).toContain('not-a-principal-id\tportal-user\tuser:alice');
    expect(out).toContain('portal-user: copied 40 row(s); 1 difference(s), cutover not recorded');
  });

  it('Should answer --help with the usage (exit 0) and a bad argument with the usage on stderr (exit 2)', () => {
    const help = parseCopyArgs(['--help']);
    const bad = parseCopyArgs(['--force']);
    if (help.mode !== 'help' || bad.mode !== 'invalid') throw new Error('expected help and invalid parses');

    expect(parseCopyArgs([])).toEqual({ mode: 'run' });
    expect(answerCopyArgs(help, { out: (line) => out.push(line), err: (line) => err.push(line) })).toBe(0);
    expect(answerCopyArgs(bad, { out: (line) => out.push(line), err: (line) => err.push(line) })).toBe(2);
    expect(out).toEqual([USAGE]);
    expect(err).toEqual([`authz-copy: ${bad.problem}\n\n${USAGE}`]);
  });
});
