import { describe, expect, it } from 'vitest';

import { code, currentCode, isRetired, knownCode, toCoded } from './code-list.js';

const list = [code('open', 'Open'), { ...code('old', 'Old entry'), retired: true }];

const accepted = (schema: ReturnType<typeof knownCode>) =>
  ['open', 'old', 'missing', 'Open'].filter((value) => schema.safeParse(value).success);

describe('B.C. list helpers (R3, KTD4)', () => {
  it('Should accept only current codes where a new choice is made, and retired ones where a saved choice is kept', () => {
    expect(accepted(currentCode(list))).toEqual(['open']);
    expect(accepted(knownCode(list))).toEqual(['open', 'old']);
    expect(currentCode(list).safeParse('missing').error?.issues[0]?.message).toBe('Choose an entry from the list');
  });

  it('Should label a stored code, a retired one included, and fail on one the list never had', () => {
    expect(toCoded(list, 'old')).toEqual({ id: 'old', prefLabel: { en: 'Old entry' } });
    expect(() => toCoded(list, 'missing')).toThrow('missing');
    expect(['open', 'old'].map((id) => isRetired(list, id))).toEqual([false, true]);
  });
});
