import { describe, expect, it } from 'vitest';

import { FOOTER_ATTRIBUTES, FOOTER_SLOTS, FOOTER_TAG } from './contract.js';

// These names are the public contract external sites code against: renaming one is a breaking change (a new major).
describe('footer contract', () => {
  it('keeps the documented tag, attribute and slot names', () => {
    expect(FOOTER_TAG).toBe('sdg-footer');
    expect(FOOTER_ATTRIBUTES).toEqual({ fluid: 'fluid' });
    expect(FOOTER_SLOTS).toEqual({ links: 'links' });
  });
});
