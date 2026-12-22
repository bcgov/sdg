import { identities, principals, roleAssignmentEvents } from '@repo/database';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RoleAssignmentsService } from './authz/role-assignments.service.js';
import { roleTuple } from './authz/roles.js';
import { FakeAuthzClient } from './authz/testing/fake-authz.client.js';
import { runGrantAdmin, USAGE } from './commands/grant-admin.command.js';
import { createTestDatabase, type TestDatabase } from './testing/database.js';

const ADA = '0b0e6a6e-0000-4000-8000-00000000000a';
const BOB = '0b0e6a6e-0000-4000-8000-00000000000b';
const CARL = '0b0e6a6e-0000-4000-8000-00000000000c';
const RESIDENT = '0b0e6a6e-0000-4000-8000-0000000000c0';

const GRANT = ['--operator', 'jdoe', '--reason', 'first admin for TEST'];

describe('grant-admin', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let out: string[];
  let err: string[];

  const rows = () => database.db.select().from(roleAssignmentEvents);
  const run = (...argv: string[]) =>
    runGrantAdmin(argv, {
      db: database.db,
      roles: new RoleAssignmentsService(database.db, fga),
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });

  beforeAll(async () => {
    database = await createTestDatabase();
    await database.db.insert(principals).values([
      { id: ADA, displayName: 'Ada Admin' },
      { id: BOB, displayName: 'Bob Builder' },
      { id: CARL, displayName: 'Carl Clone' },
      { id: RESIDENT, displayName: 'Rita Resident' },
    ]);
    const signedIn = new Date('2026-12-01T10:00:00Z');
    await database.db.insert(identities).values([
      { principalId: ADA, issuer: 'idir', subject: 'ada', email: 'ada@gov.bc.ca', consoleSignedInAt: signedIn },
      // Bob and Carl share an email: a grant by it can't tell them apart.
      { principalId: BOB, issuer: 'idir', subject: 'bob', email: 'shared@gov.bc.ca', consoleSignedInAt: signedIn },
      { principalId: CARL, issuer: 'idir', subject: 'carl', email: 'shared@gov.bc.ca', consoleSignedInAt: signedIn },
      // A resident never signed in to the console, so their email names no console principal.
      { principalId: RESIDENT, issuer: 'bcsc', subject: 'rita', email: 'rita@example.com', portalSignedInAt: signedIn },
    ]);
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

  it.each([
    ['--email', ['--operator', 'jdoe', '--reason', 'r']],
    ['--operator', ['--email', 'ada@gov.bc.ca', '--reason', 'r']],
    ['--reason', ['--email', 'ada@gov.bc.ca', '--operator', 'jdoe', '--reason', '  ']],
  ])('Should exit 2 with usage and write nothing when %s is missing', async (flag, argv) => {
    expect(await run(...argv)).toBe(2);
    expect(err.join('\n')).toContain(flag);
    expect(err.join('\n')).toContain('Usage:');
    expect(await rows()).toEqual([]);
    expect(fga.calls).toEqual([]);
  });

  it.each([
    ['no console principal', 'rita@example.com', 'No console principal has the email'],
    ['several console principals', 'shared@gov.bc.ca', '2 console principals have the email'],
  ])('Should exit 1 and write nothing when the email matches %s', async (_case, email, message) => {
    expect(await run('--email', email, ...GRANT)).toBe(1);
    expect(err.join('\n')).toContain(message);
    expect(await rows()).toEqual([]);
    expect(fga.calls.filter(({ operation }) => operation === 'write')).toEqual([]);
  });

  it('Should grant with one applied bootstrap row naming the operator and reason, and exit 0', async () => {
    expect(await run('--email', 'ADA@gov.bc.ca', ...GRANT)).toBe(0);

    expect(await rows()).toMatchObject([
      {
        subjectPrincipalId: ADA,
        relation: 'admin',
        action: 'grant',
        status: 'applied',
        actorKind: 'bootstrap',
        actorPrincipalId: null,
        actorName: 'jdoe',
        reason: 'first admin for TEST',
      },
    ]);
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
    expect(out.join('\n')).toContain(`Granted console admin to Ada Admin <ada@gov.bc.ca> (${ADA})`);
    expect(err).toEqual([]);
  });

  it('Should warn when other admins already exist, and still grant', async () => {
    fga.add(roleTuple('console-admin', BOB));

    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT)).toBe(0);
    expect(err.join('\n')).toContain('1 other console admin already exists');
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
  });

  it('Should print no change, write no row and exit 0 when the person is already an admin', async () => {
    fga.add(roleTuple('console-admin', ADA));

    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT)).toBe(0);
    expect(out.join('\n')).toContain('No change');
    expect(await rows()).toEqual([]);
  });

  it('Should exit 1 and leave no applied row when OpenFGA is unavailable', async () => {
    fga.available = false;

    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT)).toBe(1);
    expect(err.join('\n')).toContain('OpenFGA is unavailable');
    expect((await rows()).filter(({ status }) => status === 'applied')).toEqual([]);
  });

  it('Should list console principals with their last console sign-in and whether they hold admin', async () => {
    fga.add(roleTuple('console-admin', ADA));

    expect(await run('--list')).toBe(0);
    expect(out).toEqual([
      'principal_id\temail\tname\tlast_console_sign_in\tadmin',
      `${ADA}\tada@gov.bc.ca\tAda Admin\t2026-12-01T10:00:00.000Z\tyes`,
      `${BOB}\tshared@gov.bc.ca\tBob Builder\t2026-12-01T10:00:00.000Z\tno`,
      `${CARL}\tshared@gov.bc.ca\tCarl Clone\t2026-12-01T10:00:00.000Z\tno`,
    ]);
  });

  it('Should print the usage to stdout and exit 0 for --help, touching neither the database nor OpenFGA', async () => {
    expect(await run('--help')).toBe(0);
    expect(out).toEqual([USAGE]);
    expect(err).toEqual([]);
    expect(fga.calls).toEqual([]);
  });

  it('Should exit 2 with the problem and usage on stderr for an unknown flag', async () => {
    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT, '--force')).toBe(2);
    expect(err.join('\n')).toContain("grant-admin: Unknown option '--force'");
    expect(err.join('\n')).toContain('Usage:');
    expect(out).toEqual([]);
    expect(fga.calls).toEqual([]);
  });

  it('Should list admin as unknown and exit 1 when OpenFGA is unavailable', async () => {
    fga.available = false;

    expect(await run('--list')).toBe(1);
    expect(out.slice(1).map((line) => line.split('\t').at(-1))).toEqual(['unknown', 'unknown', 'unknown']);
    expect(err).toEqual(['grant-admin: OpenFGA is unavailable, so who holds admin is unknown']);
  });

  it('Should exit 1 and write nothing more when OpenFGA refuses the write, marking the row failed', async () => {
    fga.queueWrites('refused');

    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT)).toBe(1);
    expect(err.join('\n')).toContain('OpenFGA refused the write. The history row is marked failed');
    expect(await rows()).toMatchObject([{ subjectPrincipalId: ADA, status: 'failed', actorKind: 'bootstrap' }]);
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(false);
  });

  it('Should exit 1 without writing when another console admin change stays in progress', async () => {
    await database.db.insert(roleAssignmentEvents).values({
      subjectPrincipalId: BOB,
      relation: 'admin',
      objectType: 'console',
      objectId: 'sdg',
      action: 'grant',
      status: 'pending',
      actorKind: 'system',
    });

    expect(await run('--email', 'ada@gov.bc.ca', ...GRANT)).toBe(1);
    expect(err.join('\n')).toContain('Another console admin change is still in progress');
    expect(await rows()).toMatchObject([{ subjectPrincipalId: BOB, status: 'pending' }]);
    expect(fga.calls.filter(({ operation }) => operation === 'write')).toEqual([]);
  });
});
