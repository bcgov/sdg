import { organizations } from '@repo/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from '../testing/app.js';
import { setSelfService, signInStaff } from '../testing/workspaces.js';
import { CODE_LISTS } from './code-lists.js';

const listed = (list: readonly { id: string }[]) => new Set(list.map(({ id }) => id));

describe('B.C. lists /api/v1/console/code-lists (R3, KTD4)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  it('Should give console staff every list with its labels', async () => {
    await setSelfService(t, true);
    const staff = await signInStaff(t, 'staff-lists');
    const res = await t.http().get('/api/v1/console/code-lists').set('Authorization', `Bearer ${staff.token}`);
    expect(res.status).toBe(200);
    const sizes = Object.entries<unknown[]>(res.body).map(([name, entries]) => [name, entries.length]);
    expect(Object.fromEntries(sizes)).toEqual({
      regions: 10,
      audiences: 12,
      accessTypes: 6,
      eligibilityTypes: 11,
      documentTypes: 12,
      resultTypes: 9,
      events: 11,
      organizationTypes: 9,
    });
    expect(res.body.organizationTypes[0]).toEqual({ id: 'ministry', prefLabel: { en: 'Ministry' }, retired: false });
  });

  it.each(Object.entries(CODE_LISTS))('Should use each code of %s once, in kebab case', (_name, list) => {
    const ids = list.map(({ id }) => id);
    expect(listed(list).size).toBe(ids.length);
    expect(ids.filter((id) => !/^[a-z]+(-[a-z]+)*$/.test(id))).toEqual([]);
  });

  it('Should list every type and region the seeded organizations use', async () => {
    const seeded = await t.database.db.select().from(organizations);
    expect(seeded).toHaveLength(122);
    const [types, regions] = [listed(CODE_LISTS.organizationTypes), listed(CODE_LISTS.regions)];
    const unlisted = seeded.filter(({ type, spatial }) => (type !== null && !types.has(type)) || !regions.has(spatial));
    expect(unlisted.map(({ name }) => name.en)).toEqual([]);
  });
});
