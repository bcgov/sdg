import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CODE_LISTS } from '../../src/code-lists/code-lists.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import { setSelfService, signInStaff } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const ORGANIZATIONS = '/api/v1/console/organizations';
const MISSING = '00000000-0000-4000-8000-000000000000';
const HTTPS_MESSAGE = 'Enter a web address that starts with https://';

/** The seeded organizations stay throughout, so each test names its own and searches for them. */
describe('Organizations /api/v1/console/organizations (R1, R2, R4, R5, R32)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let staff: SignedIn;

  const call = (method: string, path = '', body?: object, token = admin.token) =>
    send(t, method, `${ORGANIZATIONS}${path}`, token, body);
  const create = (name: string, rest: object = {}) =>
    call('POST', '', { prefLabel: { en: name }, spatial: 'british-columbia', ...rest });
  const createId = async (name: string, rest: object = {}): Promise<string> => {
    const res = await create(name, rest);
    expect(res.status).toBe(201);
    return res.body.id;
  };
  const names = async (query: string): Promise<string[]> => {
    const res = await call('GET', `?${query}`);
    expect(res.status).toBe(200);
    return res.body.items.map((item: { prefLabel: { en: string } }) => item.prefLabel.en);
  };

  beforeAll(async () => {
    t = await createTestApp();
    await setSelfService(t, true);
    admin = await t.signInConsoleAdmin({ sub: 'org-admin' });
    staff = await signInStaff(t, 'org-staff');
  });

  afterAll(() => t.close());

  it('Should create an organization from a name and region alone and read it back with CPOV names (R1, R4)', async () => {
    const created = await create('  Ferry Office  ');
    expect([created.status, created.body]).toEqual([
      201,
      {
        id: expect.any(String),
        prefLabel: { en: 'Ferry Office' },
        spatial: { id: 'british-columbia', prefLabel: { en: 'British Columbia' } },
        altLabel: [],
        classification: null,
        subOrganizationOf: null,
        description: null,
        homepage: null,
        contactPoint: { telephone: null, email: null, contactPage: null },
        sdg: { registryId: null, retiredAt: null, createdAt: expect.any(String), updatedAt: expect.any(String) },
      },
    ]);
    const read = await call('GET', `/${created.body.id}`, undefined, staff.token);
    expect([read.status, read.body]).toEqual([200, created.body]);
  });

  it('Should keep every optional field, and change only the ones an edit sends (R4)', async () => {
    const parent = await createId('Transit Ministry');
    const full = {
      altLabel: [{ en: 'TA' }, { en: 'Transit' }],
      classification: 'crown-corporation',
      description: { en: 'Runs buses' },
      homepage: 'https://transit.example.ca',
      contactPoint: { telephone: '250-555-0100', email: 'a@example.ca', contactPage: 'https://transit.example.ca/c' },
    };
    const id = await createId('Transit Authority', { ...full, subOrganizationOf: parent });
    const saved = {
      ...full,
      prefLabel: { en: 'Transit Authority' },
      classification: { id: 'crown-corporation', prefLabel: { en: 'Crown corporation' } },
      subOrganizationOf: { id: parent, prefLabel: { en: 'Transit Ministry' } },
    };
    expect((await call('GET', `/${id}`)).body).toMatchObject(saved);

    const edited = await call('PATCH', `/${id}`, { homepage: null, contactPoint: { telephone: '250-555-0199' } });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      ...saved,
      homepage: null,
      contactPoint: { ...full.contactPoint, telephone: '250-555-0199' },
    });
    const cleared = await call('PATCH', `/${id}`, { contactPoint: null, subOrganizationOf: null, altLabel: [] });
    expect(cleared.body).toMatchObject({
      altLabel: [],
      subOrganizationOf: null,
      contactPoint: { telephone: null, email: null, contactPage: null },
    });
    expect((await call('PATCH', `/${id}`, {})).status).toBe(400);
  });

  it('Should let staff list organizations and refuse their writes with 403 platform-admin-required (R4)', async () => {
    const id = await createId('Staff Cannot Edit');
    const list = await call('GET', '?limit=5', undefined, staff.token);
    expect([list.status, list.body.items.length, list.body.limit, list.body.offset]).toEqual([200, 5, 5, 0]);
    const writes = await Promise.all([
      call('POST', '', { prefLabel: { en: 'Staff Made' }, spatial: 'canada' }, staff.token),
      call('PATCH', `/${id}`, { prefLabel: { en: 'Staff Made' } }, staff.token),
      call('POST', `/${id}/retire`, undefined, staff.token),
      call('POST', `/${id}/restore`, undefined, staff.token),
    ]);
    expect(writes.map((res) => [res.status, res.body.reason])).toEqual(
      writes.map(() => [403, 'platform-admin-required']),
    );
    expect(await names('q=Staff&retired=all')).toEqual(['Staff Cannot Edit']);
  });

  it('Should refuse a web address that is not https, naming the field (R32)', async () => {
    const id = await createId('Address Checks');
    const refused = await Promise.all([
      create('Bad Address', { homepage: 'http://example.ca' }),
      call('PATCH', `/${id}`, { homepage: 'javascript:alert(1)' }),
      call('PATCH', `/${id}`, { contactPoint: { contactPage: 'http://example.ca' } }),
    ]);
    expect(refused.map((res) => [res.status, res.body.message])).toEqual([
      [400, [`homepage: ${HTTPS_MESSAGE}`]],
      [400, [`homepage: ${HTTPS_MESSAGE}`]],
      [400, [`contactPoint.contactPage: ${HTTPS_MESSAGE}`]],
    ]);
  });

  it('Should refuse a code that is not in its list (R3)', async () => {
    const refused = await Promise.all([
      create('Bad Region', { spatial: 'atlantis' }),
      create('Bad Type', { classification: 'guild' }),
      call('GET', '?classification=guild'),
    ]);
    expect(refused.map((res) => [res.status, res.body.message])).toEqual(
      ['spatial', 'classification', 'classification'].map((field) => [
        400,
        [`${field}: Choose an entry from the list`],
      ]),
    );
  });

  it('Should keep a code retired since it was saved, and refuse to choose it anew (KTD4)', async () => {
    const id = await createId('Keeps Its Type', { classification: 'central-agency' });
    const other = await createId('Has No Type');
    const entry = CODE_LISTS.organizationTypes.find((type) => type.id === 'central-agency')!;
    Object.assign(entry, { retired: true });
    try {
      const kept = await call('PATCH', `/${id}`, { classification: 'central-agency', homepage: 'https://a.ca' });
      expect([kept.status, kept.body.classification.id]).toEqual([200, 'central-agency']);
      const chosen = await call('PATCH', `/${other}`, { classification: 'central-agency' });
      expect([chosen.status, chosen.body.fields]).toEqual([400, { classification: 'Choose an entry from the list' }]);
    } finally {
      Object.assign(entry, { retired: false });
    }
  });

  it('Should answer 409 name-taken with a field error for a name in use, ignoring case (R4)', async () => {
    const id = await createId('Harbour Board');
    const answers = [
      await create('MINISTRY OF HEALTH'),
      await call('PATCH', `/${id}`, { prefLabel: { en: 'island health' } }),
    ];
    expect(answers.map((res) => [res.status, res.body.reason, Object.keys(res.body.fields)])).toEqual(
      answers.map(() => [409, 'name-taken', ['prefLabel']]),
    );
  });

  it('Should refuse a parent that is the organization itself or sits below it (R4)', async () => {
    const top = await createId('Cycle Top');
    const middle = await createId('Cycle Middle', { subOrganizationOf: top });
    const bottom = await createId('Cycle Bottom', { subOrganizationOf: middle });
    for (const parent of [top, top.toUpperCase(), middle, bottom]) {
      // oxlint-disable-next-line no-await-in-loop -- each attempt must find the tree as the last one left it.
      const res = await call('PATCH', `/${top}`, { subOrganizationOf: parent });
      expect([res.status, res.body.reason]).toEqual([400, 'parent-cycle']);
    }
    expect((await call('PATCH', `/${bottom}`, { subOrganizationOf: top })).status).toBe(200);
  });

  it('Should refuse a retired or unknown parent, and keep one retired after it was chosen (R5)', async () => {
    const parent = await createId('Closing Ministry');
    const child = await createId('Closing Branch', { subOrganizationOf: parent });
    await call('POST', `/${parent}/retire`);
    const refused = [
      await create('New Branch', { subOrganizationOf: parent }),
      await create('Lost Branch', { subOrganizationOf: MISSING }),
    ];
    expect(refused.map((res) => [res.status, res.body.reason, Object.keys(res.body.fields)])).toEqual([
      [400, 'parent-retired', ['subOrganizationOf']],
      [400, 'parent-not-found', ['subOrganizationOf']],
    ]);
    const kept = await call('PATCH', `/${child}`, { subOrganizationOf: parent, homepage: 'https://branch.ca' });
    expect([kept.status, kept.body.subOrganizationOf.id]).toEqual([200, parent]);
  });

  it('Should hide a retired organization from the default list until it is restored (R5)', async () => {
    const id = await createId('Lighthouse Agency');
    await createId('Lighthouse Museum');
    const retired = await call('POST', `/${id}/retire`);
    expect([retired.status, retired.body.sdg.retiredAt]).toEqual([200, expect.any(String)]);
    expect((await call('POST', `/${id}/retire`)).body).toEqual(retired.body);
    expect(await names('q=lighthouse')).toEqual(['Lighthouse Museum']);
    expect(await names('q=lighthouse&retired=true')).toEqual(['Lighthouse Agency']);
    expect(await names('q=lighthouse&retired=all')).toEqual(['Lighthouse Agency', 'Lighthouse Museum']);
    expect((await call('GET', `/${id}`)).status).toBe(200);

    const restored = await call('POST', `/${id}/restore`);
    expect([restored.status, restored.body.sdg.retiredAt]).toEqual([200, null]);
    expect(await names('q=lighthouse')).toEqual(['Lighthouse Agency', 'Lighthouse Museum']);
  });

  it('Should search names and other names literally, filter by type, sort and page (R4)', async () => {
    await createId('zebra Crossing Office', { altLabel: [{ en: '100% Stripes' }], classification: 'federal' });
    await createId('Zebra Barn', { altLabel: [{ en: 'Stripes' }], classification: 'other' });
    await createId('Zebra Attic', { altLabel: [{ en: 'Stripes' }] });
    expect(await names('q=STRIPES')).toEqual(['Zebra Attic', 'Zebra Barn', 'zebra Crossing Office']);
    expect(await names('q=100%25%20s')).toEqual(['zebra Crossing Office']);
    expect(await names('q=zebra&order=desc')).toEqual(['zebra Crossing Office', 'Zebra Barn', 'Zebra Attic']);
    expect(await names('q=zebra&sort=classification')).toEqual(['zebra Crossing Office', 'Zebra Barn', 'Zebra Attic']);
    expect(await names('q=zebra&classification=other')).toEqual(['Zebra Barn']);
    const past = await call('GET', '?q=zebra&limit=2&offset=40');
    expect([past.body.total, past.body.offset, past.body.items.length]).toEqual([3, 2, 1]);
  });

  it('Should answer 404 for an organization that does not exist', async () => {
    const answers = await Promise.all([
      call('GET', `/${MISSING}`),
      call('PATCH', `/${MISSING}`, { homepage: null }),
      call('POST', `/${MISSING}/retire`),
      call('POST', `/${MISSING}/restore`),
    ]);
    expect(answers.map((res) => [res.status, res.body.message])).toEqual(
      answers.map(() => [404, 'No such organization']),
    );
  });
});
