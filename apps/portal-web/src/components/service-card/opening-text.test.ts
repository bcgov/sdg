import { describe, expect, it } from 'vitest';

import { openingText } from './opening-text';

describe('openingText', () => {
  it.each([
    ['a single paragraph', 'Pay your bills in B.C. here.', 'Pay your bills in B.C. here.'],
    ['the first of several paragraphs', 'Pay bills.\nAny time.\n\nCall us.', 'Pay bills. Any time.'],
    ['what comes before a list', 'Pay bills in B.C. You can pay for:\n- care\n- fines', 'Pay bills in B.C.'],
    ['a lead-in that is all there is', 'You can pay for:\n- care', 'You can pay for:'],
  ])('Should give %s', (_case, description, opening) => {
    expect(openingText(description)).toBe(opening);
  });
});
