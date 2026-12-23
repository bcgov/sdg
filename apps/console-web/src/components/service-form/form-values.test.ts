import { describe, expect, it } from 'vitest';

import { emptyContent } from '../../test-support/service-fixtures';
import { amountOf, blankRow, CUSTOM_DOCUMENT, fingerprint, processingTimeOf, toContent, valuesOf } from './form-values';

const coded = (id: string) => ({ id, prefLabel: { en: id } });
const text = (en: string) => ({ en });

const EVERYTHING = {
  ...emptyContent('Permit'),
  description: text('What it is.\n\n- One'),
  hasCompetentAuthority: [{ ...coded('org-1'), homepage: null, retired: false }],
  addressee: [coded('everyone')],
  hasChannel: [
    { type: coded('online'), description: null, openingHours: text('9 to 5'), sdg: { accessURL: 'https://a.example' } },
  ],
  holdsRequirement: [{ type: coded('age'), description: text('19 or older') }],
  hasInputType: [
    { type: coded('passport'), description: null, sdg: { customName: null } },
    { type: null, description: null, sdg: { customName: text('Site plan') } },
  ],
  hasCost: [{ hasValue: 12.5, description: null }],
  processingTime: 'P28D',
  produces: [{ type: coded('permit'), name: text('Permit'), description: null }],
  contactPoint: [
    { hasTelephone: '250-555-0100', hasEmail: null, contactPage: null, openingHours: null, sdg: { purpose: null } },
  ],
  spatial: [coded('kootenay')],
  hasLegalResource: [{ name: text('Act'), url: null }],
  isGroupedBy: [coded('moving')],
  relatedService: [{ id: 'svc-9', name: text('Other'), available: true }],
  sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
} as const;

describe('what the form sends (R7)', () => {
  it('Should send a draft that uses every section back as it was read, with codes and ids for its choices', () => {
    expect(toContent(valuesOf(EVERYTHING))).toEqual({
      name: { en: 'Permit' },
      description: { en: 'What it is.\n\n- One' },
      hasCompetentAuthority: ['org-1'],
      addressee: ['everyone'],
      hasChannel: [
        { type: 'online', description: null, openingHours: { en: '9 to 5' }, sdg: { accessURL: 'https://a.example' } },
      ],
      holdsRequirement: [{ type: 'age', description: { en: '19 or older' } }],
      hasInputType: [
        { type: 'passport', description: null, sdg: { customName: null } },
        { type: null, description: null, sdg: { customName: { en: 'Site plan' } } },
      ],
      hasCost: [{ hasValue: 12.5, description: null }],
      processingTime: 'P28D',
      produces: [{ type: 'permit', name: { en: 'Permit' }, description: null }],
      contactPoint: [
        { hasTelephone: '250-555-0100', hasEmail: null, contactPage: null, openingHours: null, sdg: { purpose: null } },
      ],
      spatial: ['kootenay'],
      hasLegalResource: [{ name: { en: 'Act' }, url: null }],
      isGroupedBy: ['moving'],
      relatedService: ['svc-9'],
      sdg: { answers: { holdsRequirement: 'listed', hasInputType: 'listed', hasCost: 'listed' } },
    });
  });

  it('Should drop a custom name once a document from the list is chosen instead (R11)', () => {
    const values = valuesOf(emptyContent('Permit'));
    const document = { key: 'a', type: 'passport', customName: 'Site plan', description: '' };
    const answers = { ...values.answers, hasInputType: 'listed' as const };
    expect(toContent({ ...values, answers, hasInputType: [document] }).hasInputType[0]?.sdg.customName).toBeNull();
    const custom = { ...document, type: CUSTOM_DOCUMENT };
    expect(toContent({ ...values, answers, hasInputType: [custom] }).hasInputType).toEqual([
      { type: null, description: null, sdg: { customName: { en: 'Site plan' } } },
    ]);
  });

  it.each([
    ['3', 'week', 'P21D'],
    ['10', 'day', 'P10D'],
    ['5', 'minute', 'PT5M'],
    ['5', 'month', 'P5M'],
    ['2', 'hour', 'PT2H'],
    ['1', 'year', 'P1Y'],
    ['  ', 'day', null],
  ] as const)('Should send %s %s as %s', (processingCount, processingUnit, duration) => {
    expect(processingTimeOf({ processingCount, processingUnit })).toBe(duration);
  });

  it.each([
    ['P21D', '3', 'week'],
    ['P10D', '10', 'day'],
    ['PT5M', '5', 'minute'],
    ['P5M', '5', 'month'],
  ])('Should show %s as %s %s', (processingTime, processingCount, processingUnit) => {
    expect(valuesOf({ ...emptyContent('Permit'), processingTime })).toMatchObject({ processingCount, processingUnit });
  });

  it.each([
    ['30', 30],
    ['12.50', 12.5],
    ['$1,250.00', 1250],
    ['0', 0],
    [' ', null],
    ['12,50', Number.NaN],
    ['free', Number.NaN],
    ['-5', Number.NaN],
  ])('Should read the amount %j as %s', (typed, amount) => {
    expect(amountOf(typed)).toBe(amount);
  });
});

describe('what counts as a change (R35)', () => {
  const saved = valuesOf(EVERYTHING);

  it('Should not count a row left blank, or spaces around the text', () => {
    const produces = [...saved.produces, { key: 'b', type: '', name: ' ', description: '' }];
    expect(fingerprint({ ...saved, name: ' Permit ', produces })).toBe(fingerprint(saved));
    expect(blankRow('hasChannel')).toMatchObject({ type: '', accessURL: '', description: '', openingHours: '' });
  });

  it('Should count an amount that can’t be sent yet', () => {
    const [first] = saved.hasCost;
    const typed = (amount: string) => fingerprint({ ...saved, hasCost: [{ ...first!, amount, description: 'x' }] });
    expect(typed('lots')).not.toBe(typed(''));
  });
});
