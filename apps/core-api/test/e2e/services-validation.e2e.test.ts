import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ConsoleService } from '../../src/services/services.schemas.js';
import { createTestApp, type SignedIn, type TestApp } from '../../src/testing/app.js';
import { createService, openVersion, servicesPath } from '../../src/testing/services.js';
import { createWorkspace } from '../../src/testing/workspaces.js';
import { send } from './support/callers.js';

const MISSING = '00000000-0000-4000-8000-000000000000';

/** Content a save refuses with a 400 whose messages say where the problem is, by the path inside `content`. */
describe('Service content refused on save (R3, R9, R11, R12, R32)', () => {
  let t: TestApp;
  let admin: SignedIn;
  let workspaceId: string;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.signInConsoleAdmin({ sub: 'validation-admin' });
    workspaceId = await createWorkspace(t, admin.token, 'Parks', admin.principalId);
  });

  afterAll(() => t.close());

  const save = (service: ConsoleService, content: object) =>
    send(t, 'PUT', servicesPath(workspaceId, `/${service.id}/draft`), admin.token, {
      ...openVersion(service),
      content,
    });

  it.each([
    [
      'a web address that is not https, by row',
      { hasChannel: [{ type: 'phone' }, { type: 'online', sdg: { accessURL: 'http://example.ca' } }] },
      'hasChannel.1.sdg.accessURL: Enter a web address that starts with https://',
    ],
    [
      'a script in a contact page',
      { contactPoint: [{ contactPage: 'javascript:alert(1)' }] },
      'contactPoint.0.contactPage: Enter a web address that starts with https://',
    ],
    [
      'a law with an http address',
      { hasLegalResource: [{ name: { en: 'Act' }, url: 'http://example.ca' }] },
      'hasLegalResource.0.url: Enter a web address that starts with https://',
    ],
    [
      'a document both listed and custom',
      {
        hasInputType: [{ type: 'passport', sdg: { customName: { en: 'Boat licence' } } }],
        sdg: { answers: { hasInputType: 'listed' } },
      },
      'hasInputType.0: Choose an entry from the list or add a custom name, not both',
    ],
    [
      'a document that is neither',
      { hasInputType: [{}], sdg: { answers: { hasInputType: 'listed' } } },
      'hasInputType.0: Choose an entry from the list or add a custom name, not both',
    ],
    [
      'a cost that says nothing',
      { hasCost: [{}], sdg: { answers: { hasCost: 'listed' } } },
      'hasCost.0: Enter an amount or a description',
    ],
    [
      'costs beside the answer that there are none',
      { hasCost: [{ hasValue: 5 }], sdg: { answers: { hasCost: 'none' } } },
      'hasCost: Remove the entries, or choose the answer that lists them',
    ],
    [
      'requirements with no answer',
      { holdsRequirement: [{ type: 'age' }] },
      'holdsRequirement: Remove the entries, or choose the answer that lists them',
    ],
    [
      'a contact with only opening hours',
      { contactPoint: [{ openingHours: { en: 'Weekdays' } }] },
      'contactPoint.0: Enter a telephone number, an email address or a contact page',
    ],
    [
      'several contacts, one without what it is for',
      { contactPoint: [{ hasTelephone: '1', sdg: { purpose: { en: 'Claims' } } }, { hasTelephone: '2' }] },
      'contactPoint.1.sdg.purpose: Say what this contact is for, since there is more than one',
    ],
    ['an audience not in its list', { addressee: ['pirates'] }, 'addressee.0: Choose an entry from the list'],
    ['a region chosen twice', { spatial: ['canada', 'canada'] }, 'spatial: Choose each entry only once'],
    [
      'a processing time in weeks',
      { processingTime: 'P2W' },
      'processingTime: Enter a number and one unit, such as P10D for 10 days',
    ],
    [
      'text in French',
      { description: { en: 'Pass', fr: 'Laissez-passer' } },
      'description: Only English text can be saved for now',
    ],
    [
      'an unknown organization',
      { hasCompetentAuthority: [MISSING] },
      'hasCompetentAuthority.0: There is no such organization',
    ],
  ])('Should refuse %s, naming where it is (R3, R9, R11, R12, R32)', async (_label, content, message) => {
    const service = await createService(t, admin.token, workspaceId, 'Refused');
    const res = await save(service, { name: { en: 'Refused' }, ...content });
    expect([res.status, res.body.message]).toEqual([400, [message]]);
    const read = await send(t, 'GET', servicesPath(workspaceId, `/${service.id}`), admin.token);
    expect(read.body.open).toEqual(service.open);
  });

  it.each([17.355, -1, 100_000_000])(
    'Should refuse the cost %d, which can’t be stored as dollars and cents (R7)',
    async (hasValue) => {
      const service = await createService(t, admin.token, workspaceId, 'Refused cost');
      const res = await save(service, {
        name: { en: 'Refused cost' },
        hasCost: [{ hasValue }],
        sdg: { answers: { hasCost: 'listed' } },
      });
      expect([res.status, res.body.message]).toEqual([400, [expect.stringMatching(/^hasCost\.0\.hasValue: /)]]);
    },
  );
});
