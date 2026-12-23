import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CODE_LISTS } from '../../src/code-lists/code-lists.js';
import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import {
  createOrganization,
  createService,
  fullContent,
  openVersion,
  publishDirectly,
  saveDraft,
  servicesPath,
} from '../../src/testing/services.js';
import { createWorkspace } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';
import { largestContent } from './support/services.js';

const coded = (id: string, label: string) => ({ id, prefLabel: { en: label } });

/** What a draft holds and refuses: `PUT …/services/:serviceId/draft` (R1, R2, R7 to R12, R32). */
describe('Service content (R7)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let workspaceId: string;
  let organizationId: string;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.signInConsoleAdmin({ sub: 'content-admin' });
    workspaceId = await createWorkspace(t, admin.token, 'Parks', admin.principalId);
    organizationId = await createOrganization(t, 'Camping Office');
  });

  afterAll(() => t.close());

  const save = (service: ConsoleService, content: object) =>
    send(t, 'PUT', servicesPath(workspaceId, `/${service.id}/draft`), admin.token, {
      ...openVersion(service),
      content,
    });

  it('Should read back a draft that uses every section, under CPSV-AP names with additions under sdg (R1, R2, R7)', async () => {
    const related = await createService(t, admin.token, workspaceId, 'Fishing licence');
    await publishDirectly(t, related);
    const service = await createService(t, admin.token, workspaceId);
    const content = { ...fullContent(organizationId), relatedService: [related.id] };
    const saved = await saveDraft(t, admin.token, service, content);
    expect(saved.open).toMatchObject({ id: service.open?.id, revision: 2, state: 'draft', missing: [] });
    expect(saved.open?.content).toEqual({
      name: { en: 'Camping pass' },
      description: { en: 'Reserve a site.\n\n- Tent sites\n- Trailer sites' },
      hasCompetentAuthority: [
        {
          id: organizationId,
          prefLabel: { en: 'Camping Office' },
          homepage: 'https://org.example.ca',
          retired: false,
        },
      ],
      addressee: [coded('visitors', 'Visitors'), coded('everyone', 'Everyone')],
      spatial: [coded('british-columbia', 'British Columbia')],
      isGroupedBy: [coded('moving', 'Moving')],
      hasChannel: [
        {
          type: coded('online', 'Online'),
          description: { en: 'Book on the website' },
          openingHours: { en: 'Always open' },
          sdg: { accessURL: 'https://camping.example.ca/book' },
        },
        { type: coded('phone', 'Phone'), description: null, openingHours: null, sdg: { accessURL: null } },
      ],
      holdsRequirement: [
        { type: coded('age', 'Age'), description: { en: '19 or older' } },
        { type: { id: 'residency', prefLabel: { en: expect.any(String) } }, description: null },
      ],
      hasInputType: [
        { type: coded('passport', 'Passport'), description: { en: 'If you have one' }, sdg: { customName: null } },
        { type: null, description: null, sdg: { customName: { en: 'Boat licence' } } },
      ],
      hasCost: [
        { hasValue: 17.35, currency: 'CAD', description: { en: 'Per night' } },
        { hasValue: null, currency: 'CAD', description: { en: 'Firewood is extra' } },
      ],
      processingTime: 'P10D',
      produces: [
        {
          type: coded('permit', 'Permit'),
          name: { en: 'Camping permit' },
          description: { en: 'Sent by email' },
        },
      ],
      contactPoint: [
        {
          hasTelephone: '1-800-555-0100',
          hasEmail: 'camping@example.ca',
          contactPage: 'https://camping.example.ca/contact',
          openingHours: { en: 'Weekdays, 9 to 5' },
          sdg: { purpose: { en: 'Booking help' } },
        },
      ],
      hasLegalResource: [
        { name: { en: 'Park Act' }, url: 'https://laws.example.ca/park-act' },
        { name: { en: 'Bylaw 5' }, url: null },
      ],
      relatedService: [{ id: related.id, name: { en: 'Fishing licence' }, available: true }],
      sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
    });
    const read = await send(t, 'GET', servicesPath(workspaceId, `/${service.id}`), admin.token);
    expect([read.status, read.body]).toEqual([200, saved]);
  });

  it('Should save a draft that holds only a name, and say what it still needs (R7, R8)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Only a name');
    const saved = await saveDraft(t, admin.token, service, { name: { en: 'Still only a name' } });
    expect(saved.open).toMatchObject({
      missing: [
        'description',
        'hasCompetentAuthority',
        'addressee',
        'hasChannel',
        'holdsRequirement',
        'hasInputType',
        'hasCost',
      ],
      content: {
        name: { en: 'Still only a name' },
        description: null,
        hasChannel: [],
        processingTime: null,
        sdg: { answers: { holdsRequirement: null, hasInputType: null, hasCost: null } },
      },
    });
  });

  it('Should count an answer as missing only when nobody chose one, or it lists nothing (R9)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Answers');
    const answers = { holdsRequirement: 'none', hasInputType: 'depends', hasCost: 'listed' } as const;
    const saved = await saveDraft(t, admin.token, service, {
      ...fullContent(organizationId),
      holdsRequirement: [],
      hasInputType: [],
      hasCost: [],
      sdg: { answers },
    });
    expect([saved.open?.missing, saved.open?.content.sdg.answers]).toEqual([['hasCost'], answers]);
  });

  it('Should replace the sections a later save leaves out (KTD2)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Replaced');
    const full = await saveDraft(t, admin.token, service, fullContent(organizationId));
    const saved = await saveDraft(t, admin.token, full, { name: { en: 'Replaced' }, addressee: ['everyone'] });
    expect(saved.open?.content).toMatchObject({
      description: null,
      hasCompetentAuthority: [],
      addressee: [coded('everyone', 'Everyone')],
      spatial: [],
      hasChannel: [],
      holdsRequirement: [],
      hasInputType: [],
      hasCost: [],
      produces: [],
      contactPoint: [],
      hasLegalResource: [],
      relatedService: [],
    });
  });

  it('Should keep a custom document off the shared document list (R11, AE7)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Boats');
    const saved = await saveDraft(t, admin.token, service, fullContent(organizationId));
    expect(JSON.stringify(saved)).toContain('Boat licence');
    const lists = await send(t, 'GET', '/api/v1/console/code-lists', admin.token);
    expect(lists.status).toBe(200);
    expect(JSON.stringify(lists.body)).not.toContain('Boat licence');
  });

  it('Should keep an organization retired since it was saved, and refuse to add a retired one (R5, AE8)', async () => {
    const closing = await createOrganization(t, 'Closing Ministry');
    const content = { name: { en: 'Closing' }, hasCompetentAuthority: [closing] };
    const [service, other] = [
      await createService(t, admin.token, workspaceId, 'Closing'),
      await createService(t, admin.token, workspaceId, 'Opening'),
    ];
    const named = await saveDraft(t, admin.token, service, content);
    const retired = await send(t, 'POST', `/api/v1/console/organizations/${closing}/retire`, admin.token);
    expect(retired.status).toBe(200);
    const kept = await saveDraft(t, admin.token, named, {
      ...content,
      hasCompetentAuthority: [organizationId, closing],
    });
    expect(kept.open?.content.hasCompetentAuthority.map(({ id, retired: gone }) => [id, gone])).toEqual([
      [organizationId, false],
      [closing, true],
    ]);
    const refused = await save(other, content);
    expect([refused.status, refused.body.message]).toEqual([
      400,
      ['hasCompetentAuthority.0: This organization is retired, so it can’t be added'],
    ]);
  });

  it('Should keep a code retired since it was saved, and refuse to choose it anew (KTD4)', async () => {
    const content = { name: { en: 'Codes' }, addressee: ['seniors'], hasChannel: [{ type: 'mail' }] };
    const named = await saveDraft(t, admin.token, await createService(t, admin.token, workspaceId, 'Codes'), content);
    const other = await createService(t, admin.token, workspaceId, 'Other codes');
    const entries = [
      CODE_LISTS.audiences.find(({ id }) => id === 'seniors')!,
      CODE_LISTS.accessTypes.find(({ id }) => id === 'mail')!,
    ];
    for (const entry of entries) Object.assign(entry, { retired: true });
    try {
      expect((await save(named, content)).status).toBe(200);
      const refused = await save(other, content);
      expect([refused.status, refused.body.message]).toEqual([
        400,
        ['addressee.0: Choose an entry from the list', 'hasChannel.0.type: Choose an entry from the list'],
      ]);
    } finally {
      for (const entry of entries) Object.assign(entry, { retired: false });
    }
  });

  it('Should save the largest valid draft in English, which stays under 100 KB (KTD8)', async () => {
    const service = await createService(t, admin.token, workspaceId, 'Largest');
    const content = await largestContent(t, admin.token, workspaceId);
    const body = JSON.stringify({ ...openVersion(service), content });
    expect(Buffer.byteLength(body)).toBeLessThan(100 * 1024);
    const saved = await saveDraft(t, admin.token, service, content);
    expect(saved.open?.missing).toEqual([]);

    const over = await Promise.all([
      save(saved, { ...content, description: { en: 'x'.repeat(5001) } }),
      save(saved, { ...content, name: { en: 'x'.repeat(151) } }),
      save(saved, { ...content, hasLegalResource: Array.from({ length: 16 }, () => ({ name: { en: 'Act' } })) }),
    ]);
    expect(over.map((res) => [res.status, res.body.message.length, res.body.message[0].split(':')[0]])).toEqual([
      [400, 1, 'description.en'],
      [400, 1, 'name.en'],
      [400, 1, 'hasLegalResource'],
    ]);
  });
});
