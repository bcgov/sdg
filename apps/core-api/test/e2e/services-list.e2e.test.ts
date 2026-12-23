import { serviceVersions } from '@repo/database';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ConsoleService, ServiceListItem } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createService,
  openVersion,
  publishDirectly,
  saveDraft,
  servicesPath,
  unpublishDirectly,
} from '../../src/testing/services.js';
import { createWorkspace } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

/** GET …/services: a workspace's services with their state (R21). */
describe('Service list (R21)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let parks: string;

  const list = async (query = ''): Promise<{ items: ServiceListItem[]; total: number; offset: number }> => {
    const res = await send(t, 'GET', servicesPath(parks, query), admin.token);
    expect(res.status).toBe(200);
    return res.body;
  };
  const names = async (query: string) => (await list(query)).items.map(({ name }) => name.en);
  const setOpen = (service: ConsoleService, values: Partial<typeof serviceVersions.$inferInsert>) =>
    t.database.db
      .update(serviceVersions)
      .set(values)
      .where(eq(serviceVersions.id, openVersion(service).versionId));
  const publish = async (name: string) => {
    const service = await createService(t, admin.token, parks, name);
    await publishDirectly(t, service);
    return service;
  };

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.signInConsoleAdmin({ sub: 'list-admin' });
    parks = await createWorkspace(t, admin.token, 'Parks', admin.principalId);
    const elsewhere = await createWorkspace(t, admin.token, 'Housing', admin.principalId);
    await createService(t, admin.token, elsewhere, 'Not in Parks');

    await createService(t, admin.token, parks, 'alpha draft');
    await setOpen(await createService(t, admin.token, parks, 'Bravo returned'), { returnComment: 'Add the cost' });
    await setOpen(await createService(t, admin.token, parks, 'Charlie review'), { state: 'in_review' });
    await publish('Delta published');
    await unpublishDirectly(t, (await publish('Echo unpublished')).id);
    const foxtrot = await publish('Foxtrot live');
    const started = await send(t, 'POST', servicesPath(parks, `/${foxtrot.id}/draft`), admin.token);
    await saveDraft(t, admin.token, started.body, { name: { en: 'Foxtrot 100% redrafted' } });
    const golf = await publish('Golf off');
    await unpublishDirectly(t, golf.id);
    await send(t, 'POST', servicesPath(parks, `/${golf.id}/draft`), admin.token);
  });

  afterAll(() => t.close());

  it("Should show each service's state, and the draft beside a published one under the draft's name", async () => {
    const { items, total } = await list();
    expect(items.map(({ name, state, status, openState }) => [name.en, state, status, openState])).toEqual([
      ['alpha draft', 'draft', 'unpublished', 'draft'],
      ['Bravo returned', 'returned', 'unpublished', 'returned'],
      ['Charlie review', 'in_review', 'unpublished', 'in_review'],
      ['Delta published', 'published', 'published', null],
      ['Echo unpublished', 'unpublished', 'unpublished', null],
      ['Foxtrot 100% redrafted', 'published', 'published', 'draft'],
      ['Golf off', 'draft', 'unpublished', 'draft'],
    ]);
    expect(total).toBe(7);
    const principal = await t.database.db.query.principals.findFirst({
      where: (p, op) => op.eq(p.id, admin.principalId),
    });
    expect(items.map(({ editedBy }) => editedBy)).toEqual(
      items.map(() => ({ id: admin.principalId, name: principal?.displayName })),
    );
  });

  it.each([
    ['draft', ['alpha draft', 'Foxtrot 100% redrafted', 'Golf off']],
    ['returned', ['Bravo returned']],
    ['in_review', ['Charlie review']],
    ['published', ['Delta published', 'Foxtrot 100% redrafted']],
    ['unpublished', ['Echo unpublished']],
  ])('Should filter by the state %s, an open draft beside a published version included', async (state, expected) => {
    expect(await names(`?state=${state}`)).toEqual(expected);
  });

  it('Should search the name shown, literally', async () => {
    expect(await names('?q=REDRAFTED')).toEqual(['Foxtrot 100% redrafted']);
    expect(await names('?q=100%25%20r')).toEqual(['Foxtrot 100% redrafted']);
    expect(await names('?q=_')).toEqual([]);
    expect(await names('?q=foxtrot%20live')).toEqual([]);
  });

  it('Should sort by name or last change, and answer the last page for an offset past the end', async () => {
    expect((await names('?order=desc')).slice(0, 2)).toEqual(['Golf off', 'Foxtrot 100% redrafted']);
    const alpha = (await list('?q=alpha')).items[0]!;
    const detail = await send(t, 'GET', servicesPath(parks, `/${alpha.id}`), admin.token);
    await saveDraft(t, admin.token, detail.body, { name: { en: 'alpha draft' } });
    expect((await names('?sort=updatedAt')).slice(0, 2)).toEqual(['alpha draft', 'Golf off']);
    const past = await list('?limit=3&offset=30');
    expect([past.items.map(({ name }) => name.en), past.total, past.offset]).toEqual([['Golf off'], 7, 6]);
    expect((await send(t, 'GET', servicesPath(parks, '?state=lost'), admin.token)).status).toBe(400);
  });
});
