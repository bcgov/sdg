import { describe, expect, it } from 'vitest';

import { localizedText } from './localized-text.js';

const messagesFor = (value: unknown): string[] =>
  localizedText(10)
    .safeParse(value)
    .error?.issues.map(({ path, message }) => `${path.join('.')}: ${message}`) ?? [];

describe('localizedText (R12, KTD3)', () => {
  it('Should trim the English text and accept it up to the maximum length', () => {
    expect(localizedText(10).parse({ en: '  ten chars.  ' })).toEqual({ en: 'ten chars.' });
    expect(messagesFor({ en: 'eleven char' })).toHaveLength(1);
  });

  it.each([{ en: '' }, { en: '   ' }, {}])('Should refuse %j, which has no English text', (value) => {
    expect(messagesFor(value)).toEqual(['en: Enter the text in English']);
  });

  it('Should refuse a NUL character, which Postgres cannot store', () => {
    expect(messagesFor({ en: 'a\0b' })).toEqual(['en: Remove the NUL character']);
  });

  it('Should refuse any other language for now', () => {
    expect(messagesFor({ en: 'Health', fr: 'Santé' })).toEqual([': Only English text can be saved for now']);
  });
});
