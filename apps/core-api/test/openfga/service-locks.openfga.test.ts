import { organizations, services, workspaces } from '@repo/database';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OpenfgaClient } from '../../src/authz/openfga.client.js';
import { RoleAssignmentsService } from '../../src/authz/role-assignments.service.js';
import type { Transaction } from '../../src/authz/role-locks.js';
import { serviceContentInputSchema } from '../../src/services/service-content.schemas.js';
import { ServiceDraftsService } from '../../src/services/service-drafts.service.js';
import { ServiceLifecycleService } from '../../src/services/service-lifecycle.service.js';
import type { ConsoleService } from '../../src/services/services.schemas.js';
import { fullContent, openVersion } from '../../src/testing/services.js';
import { WorkspacesService } from '../../src/workspaces/workspaces.service.js';
import { createMigratedDatabase, type MigratedDatabase } from './support/database.js';
import { setUpAuthzClient } from './support/openfga.js';

const LOW = '10000000-0000-4000-8000-000000000000';
const HIGH = '20000000-0000-4000-8000-000000000000';
const ACTOR = { principalId: '30000000-0000-4000-8000-000000000000', name: 'Alex Admin' };

/** Two core-api pods changing services at once, on real Postgres locks (PGlite has one connection). */
describe('Service changes across connections (R25, R26, KTD10)', () => {
  let database: MigratedDatabase;
  let client: OpenfgaClient;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    client = await setUpAuthzClient(database.db);
    await database.db
      .insert(workspaces)
      .values([LOW, HIGH].map((id) => ({ id, name: `Workspace ${id}`, createdByPrincipalId: ACTOR.principalId })));
  });

  afterEach(() => database.drop());

  const lifecycle = () => new ServiceLifecycleService(database.connect());
  const create = (workspaceId: string, name: string): Promise<ConsoleService> =>
    new ServiceDraftsService(database.db).create(workspaceId, { name: { en: name } }, ACTOR);
  const waitUntilBlocked = (count: number) =>
    vi.waitFor(
      async () => {
        const { rows } = await database.db.execute<{ count: number }>(
          sql`select count(*)::int as count from pg_locks where not granted and database = (select oid from pg_database where datname = current_database())`,
        );
        expect(rows[0]?.count).toBe(count);
      },
      { timeout: 10_000 },
    );

  /** Starts both while `hold` keeps them from finishing, the second once the first is waiting; then lets them run. */
  async function race(
    hold: (tx: Transaction) => Promise<unknown>,
    first: () => Promise<unknown>,
    second: () => Promise<unknown>,
  ) {
    const { both } = await database.db.transaction(async (tx) => {
      await hold(tx);
      const started = Promise.allSettled([first()]);
      await waitUntilBlocked(1);
      const followed = Promise.allSettled([second()]);
      await waitUntilBlocked(2);
      return { both: Promise.all([started, followed]) };
    });
    return (await both).flat();
  }

  it.each([
    ['publish', 'workspace-has-published-services'],
    ['archive', 'workspace-archived'],
  ])(
    'Should refuse the other when %s starts first, so no archived workspace has a published service',
    async (first, reason) => {
      const [office] = await database.db
        .insert(organizations)
        .values({ name: { en: 'Race office' }, spatial: 'canada' })
        .returning({ id: organizations.id });
      const started = await create(LOW, 'Racing');
      const content = serviceContentInputSchema.parse(fullContent(office!.id));
      const draft = await new ServiceDraftsService(database.db).saveDraft(
        LOW,
        started.id,
        openVersion(started),
        content,
        ACTOR,
      );
      const publish = () => lifecycle().publish(LOW, draft.id, openVersion(draft), ACTOR);
      const db = database.connect();
      const archive = () =>
        new WorkspacesService(db, client, new RoleAssignmentsService(db, client)).setStatus(LOW, 'archived', ACTOR);

      // Both can read under these table locks but not write, so without the workspace's lock each would pass its check.
      const outcomes = await race(
        (tx) => tx.execute(sql`lock table ${services}, ${workspaces} in share mode`),
        first === 'publish' ? publish : archive,
        first === 'publish' ? archive : publish,
      );
      expect(outcomes).toMatchObject([
        { status: 'fulfilled' },
        { status: 'rejected', reason: { response: { reason } } },
      ]);
      const [now] = await database.db
        .select({ workspace: workspaces.status, service: services.status })
        .from(services)
        .innerJoin(workspaces, eq(workspaces.id, services.workspaceId));
      expect(now).toEqual(
        first === 'publish'
          ? { workspace: 'active', service: 'published' }
          : { workspace: 'archived', service: 'unpublished' },
      );
    },
  );

  it('Should finish two opposite moves at once instead of deadlocking', async () => {
    const [up, down] = [await create(LOW, 'Up'), await create(HIGH, 'Down')];
    // The held lock is one of the two that both moves need, so each is part way through taking them.
    const outcomes = await race(
      (tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`core-api:workspace:${HIGH}`}, 0))`),
      () => lifecycle().move(HIGH, down.id, LOW, ACTOR),
      () => lifecycle().move(LOW, up.id, HIGH, ACTOR),
    );
    expect(outcomes.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    const rows = await database.db.select({ id: services.id, workspaceId: services.workspaceId }).from(services);
    expect(new Map(rows.map(({ id, workspaceId }) => [id, workspaceId]))).toEqual(
      new Map([
        [up.id, HIGH],
        [down.id, LOW],
      ]),
    );
  });
});
