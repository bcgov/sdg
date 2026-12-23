const UNITS = {
  D: 'day',
  M: 'month',
  Y: 'year',
  TH: 'hour',
  TM: 'minute',
} as const;

function isUnit(key: string): key is keyof typeof UNITS {
  return key in UNITS;
}

const inWords = (value: number, unit: string) =>
  new Intl.NumberFormat('en-CA', { style: 'unit', unit, unitDisplay: 'long' }).format(value);

const DOLLARS = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

/** An ISO 8601 duration of one unit in words, e.g. "10 days"; whole weeks, stored as days, as weeks. */
export function formatDuration(duration: string | null): string | undefined {
  const match = /^P(T?)(\d+)([DHMY])$/.exec(duration ?? '');
  if (!match) return undefined;
  const [, time = '', digits = '', letter = ''] = match;
  const value = Number(digits);
  const key = `${time}${letter}`;
  if (!isUnit(key)) return undefined;
  return key === 'D' && value % 7 === 0 ? inWords(value / 7, 'week') : inWords(value, UNITS[key]);
}

/** An amount in Canadian dollars, e.g. "$1,250.50", or "Free" when it is zero. */
export const formatCost = (value: number): string => (value === 0 ? 'Free' : DOLLARS.format(value));

/** An amount without its cents when it has none, e.g. "$36". */
const inBrief = (amount: number) => formatCost(amount).replace(/\.00$/, '');

/**
 * A list of costs in a few words. `null` is a cost described without an amount, which could be anything, so unless
 * something is free the range isn't known.
 */
export function costRange(amounts: readonly (number | null)[]): string {
  const known = amounts.filter((amount) => amount !== null);
  const [lowest, highest] = [Math.min(...known), Math.max(...known)];
  if (lowest === 0 && highest > 0) return `Free to ${inBrief(highest)}`;
  if (known.length < amounts.length || known.length === 0) return 'Varies';
  if (highest === 0) return 'Free';
  return amounts.length === 1 ? inBrief(lowest) : `From ${inBrief(lowest)}`;
}
