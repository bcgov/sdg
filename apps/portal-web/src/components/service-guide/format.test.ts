import { describe, expect, it } from 'vitest';

import { formatCost, formatDuration } from './format';

describe('formatDuration', () => {
  it.each([
    ['P1D', '1 day'],
    ['P10D', '10 days'],
    ['P7D', '1 week'],
    ['P14D', '2 weeks'],
    ['P1M', '1 month'],
    ['P2Y', '2 years'],
    ['PT1H', '1 hour'],
    ['PT30M', '30 minutes'],
  ])('Should read %s as "%s"', (duration, words) => {
    expect(formatDuration(duration)).toBe(words);
  });

  it.each([null, '', 'P1Y2M', 'soon'])('Should say nothing for %j', (duration) => {
    expect(formatDuration(duration)).toBeUndefined();
  });
});

describe('formatCost', () => {
  it.each([
    [36, '$36.00'],
    [1250.5, '$1,250.50'],
    [0, '$0.00'],
  ])('Should show %d as %s', (value, dollars) => {
    expect(formatCost(value)).toBe(dollars);
  });
});
