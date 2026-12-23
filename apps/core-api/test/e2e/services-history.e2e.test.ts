import { serviceEvents } from '@repo/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createOrganization,
  createService,
  fullContent,
  saveDraft,
  servicesPath,
  takeStep,
} from '../../src/testing/services.js';
import { createWorkspace, grantMember, setSelfService, signInStaff } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

/** GET …/services/:serviceId/history: every step on a service, for all its workspace's members (R22, R24). */
describe('Service history (R22)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let viewer: SignedIn;
  let workspaceId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await setSelfService(t, true);
    const platform = await t.signInConsoleAdmin({ sub: 'history-platform' });
    admin = await signInStaff(t, 'history-admin', 'Alex Admin');
    viewer = await signInStaff(t, 'history-viewer', 'Vic Viewer');
    workspaceId = await createWorkspace(t, platform.token, 'Parks', admin.principalId);
    await grantMember(t, workspaceId, viewer.principalId, 'workspace-viewer');
  });

  afterAll(() => t.close());

  const history = (service: ConsoleService, query = '') =>
    send(t, 'GET', servicesPath(workspaceId, `/${service.id}/history${query}`), viewer.token);

  it('Should give a viewer each step, newest first, with who took it, who wrote it and why (R22, R24)', async () => {
    const content = fullContent(await createOrganization(t, 'Parks office'));
    const service = await saveDraft(
      t,
      admin.token,
      await createService(t, admin.token, workspaceId, 'Camping pass'),
      content,
    );
    const submitted = await takeStep(t, admin.token, service, 'submit');
    const returned = await takeStep(t, admin.token, submitted, 'return', { comment: 'Add hours' });
    await takeStep(t, admin.token, returned, 'publish');

    const res = await history(service);
    expect(res.status).toBe(200);
    const person = { id: admin.principalId, name: 'Alex Admin' };
    const step = {
      id: expect.any(Number),
      at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      actor: { kind: 'principal', ...person },
      author: null,
      reason: null,
      before: null,
      after: null,
      versionId: service.open?.id,
    };
    expect(res.body).toEqual({
      items: [
        { ...step, kind: 'published', author: person },
        { ...step, kind: 'returned', reason: 'Add hours' },
        { ...step, kind: 'submitted' },
        { ...step, kind: 'created' },
      ],
      older: null,
      newer: null,
    });
  });

  it('Should show an imported service as brought in by its operator (R31)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Imported');
    await t.database.db.insert(serviceEvents).values({
      serviceId: service.id,
      kind: 'imported',
      serviceName: 'Imported',
      actorKind: 'bootstrap',
      actorName: 'Operator',
      reason: 'First import',
    });
    expect((await history(service)).body.items[0]).toMatchObject({
      kind: 'imported',
      actor: { kind: 'bootstrap', id: null, name: 'Operator' },
      reason: 'First import',
      versionId: null,
    });
  });

  it('Should page both ways through this service alone', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Paged');
    const rows = await t.database.db
      .insert(serviceEvents)
      .values(
        [1, 2, 3].map((n) => ({
          serviceId: service.id,
          kind: 'unpublished' as const,
          serviceName: `Paged ${n}`,
          actorKind: 'bootstrap' as const,
        })),
      )
      .returning({ id: serviceEvents.id });
    await createService(t, admin.token, workspaceId, 'Unrelated');
    const ids = rows.map(({ id }) => id);
    const page = async (query: string) => {
      const { items, older, newer } = (await history(service, query)).body;
      return { ids: items.map(({ id }: { id: number }) => id), older, newer };
    };

    expect(await page('?limit=2')).toEqual({ ids: [ids[2], ids[1]], older: ids[1], newer: null });
    const last = await page(`?limit=2&before=${ids[1]}`);
    expect(last).toEqual({ ids: [ids[0], expect.any(Number)], older: null, newer: ids[0] });
    expect(await page(`?limit=1&after=${ids[0]}`)).toEqual({ ids: [ids[1]], older: ids[1], newer: ids[1] });
    expect(await page(`?limit=2&after=${ids[0]}`)).toEqual({ ids: [ids[2], ids[1]], older: ids[1], newer: null });
    const refused = await Promise.all(['?limit=0', '?before=1&after=2'].map((query) => history(service, query)));
    expect(refused.map((res) => res.status)).toEqual([400, 400]);
  });
});
