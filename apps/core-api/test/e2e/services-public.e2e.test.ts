import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ServiceContentInput } from '../../src/services/service-content.schemas.js';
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
import { createWorkspace } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const PUBLIC = '/api/v1/shared/services';
const MISSING = '00000000-0000-4000-8000-000000000000';

/** Every property name in the value by its path, with `[]` for the entries of a list. */
function keyPaths(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return [...new Set(value.flatMap((entry) => keyPaths(entry, `${path}[]`)))];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, entry]) => {
    const own = path === '' ? key : `${path}.${key}`;
    return [own].concat(keyPaths(entry, own));
  });
}

const text = (path: string) => [path, `${path}.en`];
const coded = (path: string) => [path, `${path}.id`, ...text(`${path}.prefLabel`)];
const choices = (path: string) => [path, `${path}[].id`, ...text(`${path}[].prefLabel`)];

/** Everything residents may be sent about one service. Adding to it is a decision about what is public (R30). */
const GUIDE_KEYS = [
  'id',
  ...text('name'),
  ...text('description'),
  ...choices('hasCompetentAuthority'),
  'hasCompetentAuthority[].homepage',
  ...choices('addressee'),
  ...choices('spatial'),
  ...choices('isGroupedBy'),
  'hasChannel',
  ...coded('hasChannel[].type'),
  ...text('hasChannel[].description'),
  ...text('hasChannel[].openingHours'),
  'hasChannel[].sdg',
  'hasChannel[].sdg.accessURL',
  'holdsRequirement',
  ...coded('holdsRequirement[].type'),
  ...text('holdsRequirement[].description'),
  'hasInputType',
  ...coded('hasInputType[].type'),
  ...text('hasInputType[].description'),
  'hasInputType[].sdg',
  ...text('hasInputType[].sdg.customName'),
  'hasCost',
  'hasCost[].hasValue',
  'hasCost[].currency',
  ...text('hasCost[].description'),
  'processingTime',
  'produces',
  ...coded('produces[].type'),
  ...text('produces[].name'),
  ...text('produces[].description'),
  'contactPoint',
  'contactPoint[].hasTelephone',
  'contactPoint[].hasEmail',
  'contactPoint[].contactPage',
  ...text('contactPoint[].openingHours'),
  'contactPoint[].sdg',
  ...text('contactPoint[].sdg.purpose'),
  'hasLegalResource',
  ...text('hasLegalResource[].name'),
  'hasLegalResource[].url',
  'relatedService',
  'relatedService[].id',
  ...text('relatedService[].name'),
  'sdg',
  'sdg.answers',
  'sdg.answers.holdsRequirement',
  'sdg.answers.hasInputType',
  'sdg.answers.hasCost',
];
const LIST_KEYS = [
  'items',
  'items[].id',
  ...text('items[].name'),
  ...text('items[].description'),
  'items[].sdg',
  'items[].sdg.accessURL',
  'total',
  'limit',
  'offset',
];

const way = (type: string, accessURL: string | null) => ({
  type,
  description: null,
  openingHours: null,
  sdg: { accessURL },
});

/** GET shared/services and shared/services/:serviceId: published services, for anyone (R19, R27, R29, R30). */
describe('Public services', () => {
  let t: TestApp;
  let admin: SignedIn;
  let workspaceId: string;
  let office: string;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.signInConsoleAdmin({ sub: 'public-admin' });
    workspaceId = await createWorkspace(t, admin.token, 'Parks', admin.principalId);
    office = await createOrganization(t, 'Parks office');
  });

  afterAll(() => t.close());

  const path = ({ id }: ConsoleService, rest = '') => servicesPath(workspaceId, `/${id}${rest}`);
  const post = async (service: ConsoleService, step: string): Promise<ConsoleService> => {
    const res = await send(t, 'POST', path(service, `/${step}`), admin.token);
    expect([200, 201]).toContain(res.status);
    return res.body;
  };
  const draft = async (name: string, content: Partial<ServiceContentInput> = {}) =>
    saveDraft(t, admin.token, await createService(t, admin.token, workspaceId, name), {
      ...fullContent(office),
      name: { en: name },
      ...content,
    });
  const publish = async (name: string, content: Partial<ServiceContentInput> = {}) =>
    takeStep(t, admin.token, await draft(name, content), 'publish');
  const guide = (id: string) => send(t, 'GET', `${PUBLIC}/${id}`, undefined);
  const list = (query: string) => send(t, 'GET', `${PUBLIC}${query}`, undefined);
  const names = async (query: string): Promise<string[]> => {
    const res = await list(query);
    expect(res.status).toBe(200);
    return res.body.items.map(({ name }: { name: { en: string } }) => name.en);
  };

  it('Should send residents exactly the listed properties and nothing else (R30)', async () => {
    const related = await publish('Allowlist firewood');
    const returned = await takeStep(
      t,
      admin.token,
      await takeStep(t, admin.token, await draft('Allowlist pass', { relatedService: [related.id] }), 'submit'),
      'return',
      { comment: 'Secret comment' },
    );
    const service = await takeStep(t, admin.token, returned, 'publish');
    await post(service, 'draft');

    const one = await guide(service.id);
    expect(one.status).toBe(200);
    expect(keyPaths(one.body).toSorted()).toEqual(GUIDE_KEYS.toSorted());
    expect(one.body).toMatchObject({
      id: service.id,
      name: { en: 'Allowlist pass' },
      hasCompetentAuthority: [{ id: office, prefLabel: { en: 'Parks office' }, homepage: 'https://org.example.ca' }],
      hasCost: [
        { hasValue: 17.35, currency: 'CAD' },
        { hasValue: null, currency: 'CAD' },
      ],
      relatedService: [{ id: related.id, name: { en: 'Allowlist firewood' } }],
    });

    const page = await list('?q=allowlist');
    expect(keyPaths(page.body).toSorted()).toEqual(LIST_KEYS.toSorted());
    const person = await t.database.db.query.principals.findFirst({
      where: (p, { eq }) => eq(p.id, admin.principalId),
    });
    for (const sent of [one.text, page.text]) {
      expect(sent).not.toContain('Secret comment');
      expect(sent).not.toContain(person?.displayName);
      expect(sent).not.toContain(admin.principalId);
    }
  });

  it('Should answer the same 404 for a draft, a submitted, an unpublished and an unknown service (R30, AE9)', async () => {
    const written = await draft('Hidden draft');
    const submitted = await takeStep(t, admin.token, await draft('Hidden review'), 'submit');
    const unpublished = await publish('Hidden again');
    expect((await guide(unpublished.id)).status).toBe(200);
    await post(unpublished, 'unpublish');

    const answers = await Promise.all([written.id, submitted.id, unpublished.id, MISSING].map(guide));
    expect(answers.map((res) => [res.status, res.body])).toEqual(
      answers.map(() => [404, { statusCode: 404, error: 'Not Found', message: 'No such service' }]),
    );
    expect(await names('?q=hidden')).toEqual([]);
    expect((await names('?limit=100')).filter((name) => name.startsWith('Hidden'))).toEqual([]);
  });

  it("Should find a draft's new name only once it is published (R19, AE3)", async () => {
    const service = await publish('Moorage permit');
    const started = await post(service, 'draft');
    const renamed = await saveDraft(t, admin.token, started, { ...fullContent(office), name: { en: 'Dock permit' } });
    expect([await names('?q=dock%20permit'), await names('?q=moorage')]).toEqual([[], ['Moorage permit']]);
    expect((await guide(service.id)).body.name).toEqual({ en: 'Moorage permit' });

    await takeStep(t, admin.token, renamed, 'publish');
    expect([await names('?q=dock%20permit'), await names('?q=moorage')]).toEqual([['Dock permit'], []]);
    expect((await guide(service.id)).body.name).toEqual({ en: 'Dock permit' });
  });

  it('Should leave out a related service while it is not published (R30)', async () => {
    const related = await publish('Boat ramp');
    const service = await publish('Boating', { relatedService: [related.id] });
    const relatedNow = async () => (await guide(service.id)).body.relatedService;
    const named = [{ id: related.id, name: { en: 'Boat ramp' } }];
    expect(await relatedNow()).toEqual(named);
    await post(related, 'unpublish');
    expect(await relatedNow()).toEqual([]);
    await post(related, 'republish');
    expect(await relatedNow()).toEqual(named);
  });

  it('Should search names and descriptions, by name in pages (R29)', async () => {
    await publish('zebra Quokka walk', { description: { en: 'Plain' } });
    await publish('Quokka tour', { description: { en: 'Plain' } });
    await publish('Animal visit', { description: { en: 'Meet a QUOKKA 100% of the time' } });
    expect(await names('?q=quokka')).toEqual(['Animal visit', 'Quokka tour', 'zebra Quokka walk']);
    expect(await names('?q=100%25%20of')).toEqual(['Animal visit']);

    const second = await list('?q=quokka&limit=2&offset=2');
    expect(second.body).toMatchObject({
      total: 3,
      limit: 2,
      offset: 2,
      items: [{ name: { en: 'zebra Quokka walk' } }],
    });
    const past = await list('?q=quokka&limit=2&offset=50');
    expect(past.body).toEqual(second.body);
  });

  it('Should list the first online web address, else the first of any kind, else none', async () => {
    const [phone, blank] = [way('phone', 'https://phone.example/'), way('online', null)];
    const online = [way('online', 'https://one.example/'), way('online', 'https://two.example/')];
    await publish('Ferret A', { hasChannel: [phone, blank, ...online] });
    await publish('Ferret B', { hasChannel: [blank, phone] });
    await publish('Ferret C', { hasChannel: [blank] });
    expect((await list('?q=ferret')).body.items).toMatchObject(
      ['https://one.example/', 'https://phone.example/', null].map((accessURL) => ({ sdg: { accessURL } })),
    );
  });

  it('Should answer signed-out visitors while OpenFGA is unavailable (KTD12)', async () => {
    const service = await publish('Always there');
    t.authz.available = false;
    try {
      expect([(await guide(service.id)).status, (await list('')).status]).toEqual([200, 200]);
    } finally {
      t.authz.available = true;
    }
  });

  it('Should refuse a malformed id and a search with a NUL character as bad requests', async () => {
    const answers = await Promise.all([guide('not-an-id'), list('?q=%00')]);
    expect(answers.map((res) => res.status)).toEqual([400, 400]);
  });
});
