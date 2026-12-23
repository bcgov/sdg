import { describe, expect, it } from 'vitest';

import { costRange, formatCost, formatDuration } from './format';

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
    [0, 'Free'],
  ])('Should show %d as %s', (value, dollars) => {
    expect(formatCost(value)).toBe(dollars);
  });
});

describe('costRange', () => {
  it.each([
    [[36], '$36'],
    [[5.5, 100], 'From $5.50'],
    [[0, 41.15, 180], 'Free to $180'],
    [[0, 6, null], 'Free to $6'],
    [[0, 0], 'Free'],
    [[10, null], 'Varies'],
    [[0, null], 'Varies'],
    [[null], 'Varies'],
  ])('Should put %j as %s', (amounts, words) => {
    expect(costRange(amounts)).toBe(words);
  });
});
