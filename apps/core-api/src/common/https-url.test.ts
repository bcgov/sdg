import { describe, expect, it } from 'vitest';

import { httpsUrl } from './https-url.js';

const address = (length: number) => 'https://gov.bc.ca/'.padEnd(length, 'a');

describe('httpsUrl (R32)', () => {
  it('Should accept an https address, trimmed', () => {
    expect(httpsUrl.parse(' https://www2.gov.bc.ca/health?a=1#top ')).toBe('https://www2.gov.bc.ca/health?a=1#top');
  });

  it.each([
    'http://gov.bc.ca',
    'javascript:alert(1)//https://gov.bc.ca',
    'gov.bc.ca',
    'https:gov.bc.ca',
    'https://',
    'https://not a host',
    '',
  ])('Should refuse %j, saying what to enter', (value) => {
    const issues = httpsUrl.safeParse(value).error?.issues ?? [];
    expect(issues.map(({ message }) => message)).toEqual(['Enter a web address that starts with https://']);
  });

  it('Should refuse a NUL character, which Postgres cannot store', () => {
    expect(httpsUrl.safeParse('https://gov.bc.ca/a\0b').success).toBe(false);
  });

  it('Should refuse an address over 500 characters', () => {
    expect(httpsUrl.safeParse(address(500)).success).toBe(true);
    expect(httpsUrl.safeParse(address(501)).success).toBe(false);
  });
});
