import { principalRoles, roleAssignmentEvents, workspaceEvents, workspaces } from '@repo/database';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../testing/database.js';
import type { TupleChanges } from './openfga.client.js';
import { runReconcile } from './reconcile.js';
import { roleTuple } from './roles.js';
import { archivedTuple, platformTuple } from './sync-workspace.js';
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
const WS = '7f000000-0000-4000-8000-000000000001';
const RESIDENTS = Array.from({ length: 15 }, (_, index) => pid(0x100 + index));

describe('authz reconcile --repair (the sync job)', () => {
  let database: TestDatabase;
  let fga: FakeAuthzClient;
  let out: string[];
  let err: string[];

  const repair = (options: { force?: boolean; maxRemovals?: number; pendingOnly?: boolean } = {}, client = fga) =>
    runReconcile(
      { db: database.db, client, out: (line) => out.push(line), err: (line) => err.push(line) },
      { force: options.force ?? false, maxRemovals: options.maxRemovals ?? 10, pendingOnly: options.pendingOnly },
    );
  const writes = () => fga.calls.filter(({ operation }) => operation === 'write').map(({ argument }) => argument);
  const summary = (): unknown => JSON.parse([...out, ...err].at(-1) ?? '{}');
  const history = () =>
    database.db
      .select({
        subject: roleAssignmentEvents.subjectPrincipalId,
        action: roleAssignmentEvents.action,
        status: roleAssignmentEvents.status,
        actor: roleAssignmentEvents.actorKind,
      })
      .from(roleAssignmentEvents)
      .orderBy(roleAssignmentEvents.id);
  const rows = () => database.db.select().from(principalRoles).orderBy(principalRoles.principalId);
  const seedWorkspace = (status: 'active' | 'archived', sync: 'synced' | 'pending') =>
    database.db
      .insert(workspaces)
      .values({ id: WS, name: 'Team', createdByPrincipalId: ADA, status, sync, updatedAt: STALE() });

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(() => database.close());

  beforeEach(async () => {
    fga = new FakeAuthzClient();
    out = [];
    err = [];
    await seedPrincipals(database.db, [ADA, BOB, CAL, ...RESIDENTS]);
  });

  afterEach(() => clearSyncTables(database.db));

  it('Should, before cutover, report a stray console admin tuple and keep it, and remove a stray workspace viewer', async () => {
    await seedWorkspace('active', 'synced');
    fga.add(roleTuple('console-admin', ADA));
    fga.add(platformTuple(WS));
    fga.add(roleTuple('workspace-viewer', BOB, WS));

    expect(await repair()).toBe(0);

    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
    expect(fga.has(roleTuple('workspace-viewer', BOB, WS))).toBe(false);
    expect(out).toContain(
      `reported\ttuple-without-grant\tconsole-admin\tconsole:sdg\t${ADA}\tOpenFGA holds the tuple; the latest applied history row is not a grant (not removed before cutover)`,
    );
    expect(out).toContain(
      `pushed\ttuple-without-row\tworkspace-viewer\tworkspace:${WS}\t${BOB}\tOpenFGA holds the tuple; no active row`,
    );
    expect(await history()).toEqual([{ subject: BOB, action: 'revoke', status: 'applied', actor: 'system' }]);
  });

  it('Should, before cutover, push a revoked pending console admin row and settle its history', async () => {
    fga.add(roleTuple('console-admin', ADA));
    fga.add(roleTuple('console-admin', BOB));
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'revoke', 'failed');
    await seedRole(database.db, { principalId: BOB, role: 'console-admin', state: 'revoked', sync: 'pending' });

    expect(await repair()).toBe(0);

    expect(fga.has(roleTuple('console-admin', BOB))).toBe(false);
    expect(fga.has(roleTuple('console-admin', ADA))).toBe(true);
    expect(await rows()).toEqual([]);
    expect((await history()).map(({ action, status }) => `${action} ${status}`)).toEqual([
      'grant applied',
      'revoke applied',
    ]);
  });

  it('Should push pending rows removals first, settle their history and mark the rows synced', async () => {
    fga.add(roleTuple('portal-user', CAL));
    await seedRole(database.db, { principalId: BOB, role: 'console-staff', sync: 'pending' });
    await seedHistory(database.db, { role: 'console-staff', principalId: BOB }, 'grant', 'failed');
    await seedRole(database.db, { principalId: CAL, role: 'portal-user', state: 'revoked', sync: 'pending' });
    await seedHistory(database.db, { role: 'portal-user', principalId: CAL }, 'revoke', 'failed');

    expect(await repair()).toBe(0);

    expect(writes()).toEqual<TupleChanges[]>([
      { deletes: [roleTuple('portal-user', CAL)] },
      { writes: [roleTuple('console-staff', BOB)] },
    ]);
    expect((await history()).map(({ status }) => status)).toEqual(['applied', 'applied']);
    expect((await rows()).map(({ principalId, sync }) => `${principalId} ${sync}`)).toEqual([`${BOB} synced`]);
    expect(summary()).toMatchObject({ level: 'info', pendingFound: 2, pushed: 2, skipped: 0, refused: 0 });
  });

  it('Should, after cutover, hold back 11 drift removals but still push pending rows and exit 1; --force applies them', async () => {
    await recordCutover(database.db);
    for (const id of RESIDENTS.slice(0, 11)) fga.add(roleTuple('portal-user', id));
    await seedRole(database.db, { principalId: BOB, role: 'console-staff', sync: 'pending' });

    expect(await repair()).toBe(1);
    expect(fga.has(roleTuple('console-staff', BOB))).toBe(true);
    expect(RESIDENTS.slice(0, 11).every((id) => fga.has(roleTuple('portal-user', id)))).toBe(true);
    expect(summary()).toMatchObject({ level: 'error', removalsRefused: 11, pushed: 1 });

    out = [];
    err = [];
    expect(await repair({ force: true })).toBe(0);
    expect(RESIDENTS.slice(0, 11).some((id) => fga.has(roleTuple('portal-user', id)))).toBe(false);
    expect(summary()).toMatchObject({ level: 'info', driftFound: 11, driftFixed: 11, removalsRefused: 0 });
  });

  it('Should, after cutover, report a role tuple whose user is no principal id and remove nothing for it', async () => {
    await recordCutover(database.db);
    const stray = { ...roleTuple('portal-user', ADA), user: 'user:alice' };
    fga.add(stray);

    expect(await repair()).toBe(0);
    expect(fga.has(stray)).toBe(true);
    expect(out.join('\n')).toContain('reported\ttuple-without-row\tportal-user\tportal:sdg\tuser:alice');
  });

  it('Should, with --pending-only, push pending rows but read no role in full and leave drift for the full run', async () => {
    await recordCutover(database.db);
    fga.add(roleTuple('portal-user', CAL));
    await seedRole(database.db, { principalId: BOB, role: 'console-staff', sync: 'pending' });

    expect(await repair({ pendingOnly: true })).toBe(0);
    expect(fga.has(roleTuple('console-staff', BOB))).toBe(true);
    expect(fga.has(roleTuple('portal-user', CAL))).toBe(true);
    const reads = fga.calls.filter(({ operation }) => operation === 'read').map(({ argument }) => argument);
    expect(reads).toEqual([roleTuple('console-staff', BOB)]);
    expect(summary()).toMatchObject({ level: 'info', pendingFound: 1, pushed: 1, driftFound: 0, driftFixed: 0 });

    out = [];
    expect(await repair()).toBe(0);
    expect(fga.has(roleTuple('portal-user', CAL))).toBe(false);
    expect(summary()).toMatchObject({ pendingFound: 0, driftFound: 1, driftFixed: 1 });
  });

  it('Should push 15 revoked pending rows without --force and exit 0', async () => {
    for (const id of RESIDENTS) {
      fga.add(roleTuple('portal-user', id));
      // oxlint-disable-next-line no-await-in-loop -- seeding.
      await seedRole(database.db, { principalId: id, role: 'portal-user', state: 'revoked', sync: 'pending' });
    }

    expect(await repair()).toBe(0);
    expect(RESIDENTS.some((id) => fga.has(roleTuple('portal-user', id)))).toBe(false);
    expect(await rows()).toEqual([]);
  });

  it('Should keep a removal committed between its read and its write, re-reading the row under the lock', async () => {
    await seedRole(database.db, { principalId: BOB, role: 'console-staff' });
    const racing = new (class extends FakeAuthzClient {
      override async read(...args: Parameters<FakeAuthzClient['read']>) {
        const answer = await super.read(...args);
        if (args[0].relation === 'staff' && args[0].user === undefined) {
          // A console revoke saved after the comparison read the rows.
          await database.db
            .update(principalRoles)
            .set({ state: 'revoked', sync: 'pending' })
            .where(and(eq(principalRoles.principalId, BOB), eq(principalRoles.role, 'console-staff')));
        }
        return answer;
      }
    })();

    expect(await repair({}, racing)).toBe(0);
    expect(racing.has(roleTuple('console-staff', BOB))).toBe(false);
    expect(racing.calls.some(({ operation }) => operation === 'write')).toBe(false);
    expect(await rows()).toEqual([]);
  });

  it('Should report and not push a console admin row with no history, or one re-inserted after a revoke', async () => {
    await recordCutover(database.db);
    await seedRole(database.db, { principalId: ADA, role: 'console-admin', sync: 'pending' });
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'grant', 'applied');
    await seedHistory(database.db, { role: 'console-admin', principalId: BOB }, 'revoke', 'applied');
    await seedRole(database.db, { principalId: BOB, role: 'console-admin' });

    expect(await repair()).toBe(0);
    expect(writes()).toEqual([]);
    expect(out).toContain(`refused\tpending\tconsole-admin\tconsole:sdg\t${ADA}\tactive row`);
    expect(out).toContain(
      `refused\trow-without-tuple\tconsole-admin\tconsole:sdg\t${BOB}\tactive row; OpenFGA has no tuple`,
    );
    expect(summary()).toMatchObject({ refused: 2 });
  });

  it('Should repair a failed archive push from workspaces.status and record a sync-repaired event', async () => {
    await seedWorkspace('archived', 'pending');
    fga.add(platformTuple(WS));

    expect(await repair()).toBe(0);
    expect(fga.has(archivedTuple(WS))).toBe(true);
    const events = await database.db.select().from(workspaceEvents);
    expect(events).toMatchObject([
      {
        workspaceId: WS,
        kind: 'sync-repaired',
        actorKind: 'system',
        before: null,
        after: `workspace:${WS}#archived@user:*`,
      },
    ]);
    expect(await database.db.select({ sync: workspaces.sync }).from(workspaces)).toEqual([{ sync: 'synced' }]);
  });

  it('Should stop and exit 1 when OpenFGA is unavailable, leaving the row pending', async () => {
    await seedRole(database.db, { principalId: BOB, role: 'console-staff', sync: 'pending' });
    fga.available = false;

    expect(await repair()).toBe(1);
    expect(summary()).toMatchObject({ level: 'error', openfgaUnavailable: true });
    expect((await rows())[0]?.sync).toBe('pending');
  });

  it('Should count a pending row or workspace OpenFGA refuses (4xx) as refused and push the rest', async () => {
    await seedWorkspace('archived', 'pending');
    fga.add(roleTuple('portal-user', CAL));
    await seedRole(database.db, { principalId: CAL, role: 'portal-user', state: 'revoked', sync: 'pending' });
    await seedRole(database.db, { principalId: BOB, role: 'console-staff', sync: 'pending' });
    fga.queueWrites('refused', 'refused');

    expect(await repair()).toBe(0);
    expect(fga.has(roleTuple('console-staff', BOB))).toBe(true);
    expect([fga.has(roleTuple('portal-user', CAL)), fga.has(archivedTuple(WS))]).toEqual([true, false]);
    expect(summary()).toMatchObject({ pendingFound: 3, pushed: 1, refused: 2, openfgaUnavailable: false });
    expect((await rows()).map(({ principalId, sync }) => [principalId, sync])).toEqual([
      [BOB, 'synced'],
      [CAL, 'pending'],
    ]);
  });
});
